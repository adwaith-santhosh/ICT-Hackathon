const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

function parseCsvRow(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  cells.push(cell.trim());
  return cells;
}

async function main() {
  const inputPath = process.argv[2]
    ? path.resolve(process.cwd(), process.argv[2])
    : path.resolve(__dirname, "../../../infra/legacy/sample-mandi-rates.csv");
  const lines = fs
    .readFileSync(inputPath, "utf8")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length < 2) throw new Error(`CSV has no rate rows: ${inputPath}`);

  const headers = parseCsvRow(lines[0]);
  const required = ["market_name", "crop", "price_per_kg", "distance_km"];
  const columns = required.map((name) => headers.indexOf(name));
  if (columns.some((index) => index < 0))
    throw new Error(`CSV must include columns: ${required.join(", ")}`);

  const seen = new Set();
  const rows = lines.slice(1).map((line, index) => {
    const values = parseCsvRow(line);
    if (values.length !== headers.length)
      throw Error("Column count on line " + (index + 2));
    let [marketName, crop, price, distance] = columns.map(
      (column) => values[column],
    );
    marketName = marketName?.replace(/\s+/g, " ");
    marketName =
      [
        "Chalai Wholesale Market",
        "Nedumangad Mandi",
        "Attingal Agro Market",
      ].find((m) => m.toLowerCase() === marketName?.toLowerCase()) ||
      marketName;
    crop = crop?.slice(0, 1).toUpperCase() + crop?.slice(1).toLowerCase();
    const key = marketName + "|" + crop;
    if (
      seen.has(key) ||
      !distance ||
      !/^\d+(\.\d{1,2})?$/.test(price) ||
      !/^\d+$/.test(distance)
    )
      throw Error("Duplicate or malformed line " + (index + 2));
    seen.add(key);
    const pricePerKg = Number(price);
    const distanceKm = Number(distance);
    if (
      !marketName ||
      marketName.length > 100 ||
      !crop ||
      crop.length > 50 ||
      !Number.isFinite(pricePerKg) ||
      pricePerKg <= 0 ||
      !Number.isSafeInteger(distanceKm) ||
      distanceKm < 0 ||
      distanceKm > 2147483647
    ) {
      throw new Error(`Invalid market rate on CSV line ${index + 2}.`);
    }
    return [marketName, crop, pricePerKg, distanceKm];
  });

  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      "postgresql://mandi_user:mandi_password@localhost:5432/mandi_db",
  });
  const connection = await pool.connect();
  try {
    await connection.query("BEGIN");
    let count = 0;
    for (const [marketName, crop, pricePerKg, distanceKm] of rows) {
      const change = await connection.query(
        `INSERT INTO mandi_prices (market_name, crop, price_per_kg, distance_km,source)
         VALUES ($1, $2, $3, $4,'Legacy CSV · unverified')
         ON CONFLICT (market_name, crop) DO UPDATE
         SET price_per_kg = EXCLUDED.price_per_kg,
             distance_km = EXCLUDED.distance_km,
             source=excluded.source,low=null,high=null,arrival=null,updated_at = NOW()
        WHERE mandi_prices.source IN ('Demo','Legacy CSV · unverified') AND (mandi_prices.price_per_kg,mandi_prices.distance_km,mandi_prices.source) IS DISTINCT FROM (excluded.price_per_kg,excluded.distance_km,excluded.source)`,
        [marketName, crop, pricePerKg, distanceKm],
      );
      count += change.rowCount;
    }
    await connection.query(
      "insert into outbox(kind,message) values('LEGACY_IMPORT',$1)",
      [count + " changed of " + rows.length],
    );
    await connection.query("COMMIT");
    console.log(`Imported ${count} mandi rate(s) from ${inputPath}.`);
  } catch (error) {
    await connection.query("ROLLBACK");
    throw error;
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Legacy CSV import failed:", error.message);
  process.exitCode = 1;
});

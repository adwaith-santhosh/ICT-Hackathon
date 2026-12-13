import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "csv-parse/sync";
import { Pool } from "pg";
import Redis from "ioredis";

const schema = [
  "auction_date",
  "market_name",
  "crop",
  "min_per_quintal",
  "price_per_quintal",
  "max_per_quintal",
  "distance_km",
];
const aliases = new Map<string, string>();
for (const [canonical, ...names] of [
  ["Chalai Wholesale Market", "Chalai", "Chalai Wholesale Mkt"],
  ["Nedumangad Mandi", "Nedumangad", "Nedumangad APMC"],
  ["Attingal Agro Market", "Attingal", "Attingal Agro Mkt"],
])
  for (const name of [canonical, ...names])
    aliases.set(name.toLowerCase(), canonical);

const ist = 19800000;
export function parseBoard(
  text: string,
  today = new Date(Date.now() + ist).toISOString().slice(0, 10),
) {
  const [header, ...rows]: string[][] = parse(text, {
    bom: true,
    trim: true,
    skip_empty_lines: true,
    max_record_size: 4096,
  });
  if (
    !rows.length ||
    header.length !== schema.length ||
    !schema.every((k) => header.includes(k))
  )
    throw Error("Invalid board schema or empty batch");
  const seen = new Set<string>();
  let batchDate = "";
  return rows
    .map((row, i) => {
      const [raw, name, commodity, ...values] = schema.map((k) =>
        row[header.indexOf(k)].trim(),
      );
      const reject = (): never => {
        throw Error("Invalid or duplicate auction record " + (i + 2));
      };
      const date = raw.split("/").reverse().join("-");
      if (
        !/^\d{2}\/\d{2}\/\d{4}$/.test(raw) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date ||
        date > today ||
        (batchDate && date !== batchDate)
      )
        reject();
      batchDate = date;
      const market =
        aliases.get(name.toLowerCase().replace(/\s+/g, " ")) ?? reject();
      const crop =
        commodity.slice(0, 1).toUpperCase() + commodity.slice(1).toLowerCase();
      const key = market + "|" + crop;
      if (!/^[A-Za-z][A-Za-z -]{0,49}$/.test(commodity) || seen.has(key))
        reject();
      seen.add(key);
      const distance = values.pop()!;
      if (!/^\d{1,4}$/.test(distance)) reject();
      // One rupee per quintal equals one paise per kg. Round half up to table precision.
      const [low, modal, high] = values.map((v) => {
        if (!/^\d{1,8}(\.\d{1,2})?$/.test(v) || Number(v) < 1) reject();
        return Number(v);
      });
      if (low > modal || modal > high) reject();
      const kg = (v: number) => Math.round(v) / 100;
      return {
        date,
        market,
        crop,
        low: kg(low),
        modal: kg(modal),
        high: kg(high),
        distance: Number(distance),
      };
    })
    .sort(
      (a, b) =>
        a.market.localeCompare(b.market) || a.crop.localeCompare(b.crop),
    );
}

async function invalidate() {
  const redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
    lazyConnect: true,
    connectTimeout: 1500,
    commandTimeout: 2000,
    retryStrategy: () => null,
  });
  redis.on("error", () => {});
  try {
    await redis.connect();
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(
        cursor,
        "MATCH",
        "bff:cache:*",
        "COUNT",
        100,
      );
      if (keys.length) await redis.unlink(...keys);
      cursor = next;
    } while (cursor !== "0");
    return "invalidated";
  } catch {
    return "unavailable; CDC and TTL remain active";
  } finally {
    redis.disconnect();
  }
}

export async function ingest(pool: Pool, text: string) {
  const rows = parseBoard(text);
  const client = await pool.connect();
  let changed = 0;
  try {
    await client.query("BEGIN");
    for (const r of rows) {
      const result = await client.query(
        `INSERT INTO mandi_prices AS p
 (market_name,crop,low,price_per_kg,high,distance_km,arrival,source)
 VALUES($1,$2,$3,$4,$5,$6,$7,'Demo · board CSV')
 ON CONFLICT(market_name,crop) DO UPDATE SET
 low=excluded.low,price_per_kg=excluded.price_per_kg,high=excluded.high,
 distance_km=excluded.distance_km,arrival=excluded.arrival,source=excluded.source,updated_at=now()
 WHERE p.source IN ('Demo','Legacy CSV · unverified','Demo · board CSV','Demo · price jump')
 AND (p.arrival IS NULL OR p.arrival<=excluded.arrival)
 AND (p.low,p.price_per_kg,p.high,p.distance_km,p.arrival,p.source)
 IS DISTINCT FROM (excluded.low,excluded.price_per_kg,excluded.high,excluded.distance_km,excluded.arrival,excluded.source)`,
        [r.market, r.crop, r.low, r.modal, r.high, r.distance, r.date],
      );
      changed += result.rowCount || 0;
    }
    if (changed)
      await client.query(
        "insert into outbox(kind,message) values('LEGACY_IMPORT',$1)",
        [
          "Board CSV " +
            rows[0].date +
            " · " +
            changed +
            " of " +
            rows.length +
            " changed",
        ],
      );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  return {
    date: rows[0].date,
    rows: rows.length,
    changed,
    cache: changed ? await invalidate() : "unchanged",
  };
}

export function untilNextBatch(now = Date.now()) {
  const day = 86400000;
  return day - ((now + ist - 6 * 3600000) % day);
}
async function main() {
  const daily = process.argv[2] === "--daily";
  const file =
    (!daily && process.argv[2]) ||
    process.env.BOARD_CSV ||
    resolve(process.cwd(), "../../infra/legacy-exports/daily_mandi_rates.csv");
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      "postgresql://mandi_user:mandi_password@127.0.0.1:5432/mandi_db",
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 1000,
  });
  async function run() {
    let retry = false;
    try {
      console.log(
        JSON.stringify(await ingest(pool, await readFile(file, "utf8"))),
      );
    } catch (error: any) {
      retry = true;
      console.error(
        JSON.stringify({
          event: "board_import_failed",
          reason:
            error.code ||
            (error.message?.startsWith("Invalid") && error.message) ||
            "Check board file or database",
        }),
      );
      if (!daily) process.exitCode = 1;
    }
    if (daily) setTimeout(run, retry ? 300000 : untilNextBatch());
    else await pool.end();
  }
  await run();
}
if (require.main === module) void main();

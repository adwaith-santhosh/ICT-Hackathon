const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseBoard,
  untilNextBatch,
} = require("../legacy-csv-ingestor/dist/ingest");
const { readFileSync } = require("node:fs");
const csv = readFileSync(
  __dirname + "/../../infra/legacy-exports/daily_mandi_rates.csv",
  "utf8",
);
const parse = (text) => parseBoard(text, "2026-12-12");
test("board aliases, BOM and quintal prices", () => {
  const rows = parse("\ufeff" + csv.replaceAll("\n", "\r\n"));
  assert.equal(rows.length, 6);
  assert.deepEqual(
    rows.find((r) => r.modal === 46.5),
    {
      date: "2026-12-12",
      market: "Chalai Wholesale Market",
      crop: "Tomato",
      modal: 46.5,
      low: 41,
      high: 49.5,
      distance: 18,
    },
  );
  assert.equal(rows.find((r) => r.modal === 40.25).market, "Nedumangad Mandi");
  assert.equal(
    rows.find((r) => r.modal === 37.75).market,
    "Attingal Agro Market",
  );
});
test("bad headers, duplicate normalized rows, impossible dates and invalid ranges fail the batch", () => {
  for (const [from, to] of [
    ["auction_date", "date"],
    ["4650", "5000"],
    ["4650", "-10"],
    ["12/12/2026", "31/02/2026"],
    ["12/12/2026", "13/12/2026"],
    ["12/12/2026", "11/12/2026"],
    ["Nedumangad APMC", "Unknown"],
    ["Nedumangad APMC", "Chalai"],
  ])
    assert.throws(() => parse(csv.replace(from, to)));
});
test("daily scheduler targets 06:00 IST", () => {
  const at = Date.parse("2026-12-13T00:30:00Z");
  assert.equal(untilNextBatch(at - 1000), 1000);
  assert.equal(untilNextBatch(at), 86400000);
});
test("dashboard reads survive Agmarknet failure", async (t) => {
  const {
    boardMarketRates,
  } = require("../bff/dist/adapters/marketRateAdapter");
  const { redis } = require("../bff/dist/cache");
  redis.disconnect();
  const previous = process.env.DATA_GOV_API_KEY;
  process.env.DATA_GOV_API_KEY = "test-only";
  try {
    t.mock.method(globalThis, "fetch", async () => {
      throw Error("offline");
    });
    const adapter = boardMarketRates({
      query: async () => ({ rows: [{ crop: "Tomato" }], rowCount: 0 }),
    });
    const run = adapter.refreshSecondary();
    assert.equal(adapter.refreshSecondary(), run);
    await assert.rejects(run, /offline/);
    assert.deepEqual(await adapter.read("Tomato"), [{ crop: "Tomato" }]);
  } finally {
    if (previous === undefined) delete process.env.DATA_GOV_API_KEY;
    else process.env.DATA_GOV_API_KEY = previous;
  }
});

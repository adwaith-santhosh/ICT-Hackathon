// Local demo only. Exercise the bundled sample with the default Compose ports.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const WebSocket = require("ws");
const { MongoClient } = require("mongodb");
const base = "http://127.0.0.1:4000";
const batch = () =>
  JSON.parse(
    execFileSync("npm", ["run", "--silent", "ingest:csv"], {
      cwd: __dirname + "/../..",
      encoding: "utf8",
    }),
  );
async function run() {
  const login = await fetch(base + "/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "demo@mandi.test",
      password: "HarvestDemo26!",
    }),
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const headers = { Authorization: "Bearer " + token };
  const mongo = new MongoClient("mongodb://127.0.0.1:27017/mandi_nosql");
  const socket = new WebSocket("ws://127.0.0.1:4000");
  let frames = 0;
  socket.on("message", (raw) => {
    if (JSON.parse(raw).type === "LIVE_ALERT") frames++;
  });
  const prices = async () => {
    const r = await fetch(base + "/api/bff/dashboard?crop=Tomato", { headers });
    const row = (await r.json()).prices.find(
      (p) => p.market_name === "Chalai Wholesale Market",
    );
    return {
      price: Number(row.price_per_kg),
      source: row.source,
      cache: r.headers.get("x-cache"),
    };
  };
  try {
    await once(socket, "open");
    await mongo.connect();
    const feed = mongo.db().collection("cdc_audit_feed");
    const since = new Date();
    batch();
    const jump = await fetch(base + "/api/bff/simulate-event", {
      headers,
      method: "POST",
    });
    assert.equal(jump.status, 200);
    assert.equal((await prices()).price, 53.48);
    await delay(2200);
    await prices();
    assert.equal((await prices()).cache, "HIT");
    frames = 0;
    const result = batch();
    assert.equal(result.changed, 1);
    assert.equal(result.cache, "invalidated");
    const after = await prices();
    assert.equal(after.price, 46.5);
    assert.equal(after.source, "Demo · board CSV");
    assert.equal(after.cache, "MISS");
    let event;
    for (let i = 0; i < 40; i++) {
      event = await feed.findOne({
        processedAt: { $gte: since },
        sourceTopic: "mandi.public.outbox",
        pending: false,
        "data.kind": "MARKET_PRICE_UPDATED",
        "data.message":
          /^Chalai Wholesale Market · Tomato ₹46\.50\/kg · Demo · board CSV/,
      });
      if (event && frames) break;
      await delay(500);
    }
    assert(event?.attemptedAt && frames > 0);
    assert(
      await feed.findOne({
        processedAt: { $gte: since },
        "data.kind": "MARKET_PRICE_SPIKE_DETECTED",
      }),
    );
    assert.equal(batch().changed, 0);
    await prices();
    assert.equal((await prices()).cache, "HIT");
    console.log({
      event: event.eventId,
      frames,
      restored: after.price,
      repeatChanges: 0,
    });
  } finally {
    socket.close();
    await mongo.close();
    await fetch(base + "/logout", { method: "POST", headers });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

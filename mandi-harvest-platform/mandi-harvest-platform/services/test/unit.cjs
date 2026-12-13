const test = require("node:test");
const assert = require("node:assert/strict");
const { classify, normalize } = require("../bff/dist/providers");
const { redis } = require("../bff/dist/cache");
redis.disconnect();
test("forecast thresholds", () => {
  assert.match(classify(5, 8, 0, 12), /^Potentially/);
  assert.match(classify(30, 8, 0, 12), /^Caution/);
  assert.match(classify(95, 25, 12, 40), /heavy rain, high wind/);
});
test("quintal to kg and invalid range", () => {
  const row = {
    market: " Test ",
    commodity: "Tomato",
    district: "TVM",
    min_price: "3500",
    modal_price: "4200",
    max_price: "4600",
    arrival_date: "12/12/2026",
  };
  assert.equal(normalize({ ...row, arrival_date: "31/02/2026" }), undefined);
  assert.deepEqual(normalize(row).prices, [35, 42, 46]);
  assert.equal(normalize({ ...row, max_price: "3800" }), undefined);
});
test("weather outage retains a snapshot or returns no forecast and bypasses Redis", async (t) => {
  const { forecast } = require("../bff/dist/providers");
  t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  let old = { warning: "expired", at: new Date(0) };
  const db = {
    collection: () => ({ findOne: async () => old, insertOne: async () => {} }),
  };
  const lookup = () =>
    forecast(
      db,
      8.57,
      76.87,
      () => {},
      (s) => assert.equal(s, "BYPASS"),
    );
  const stale = await lookup();
  assert.match(stale.source, /^Stale/);
  assert.equal(stale.warning, null);
  old = null;
  assert.equal(await lookup(), null);
});
test("dashboard bypasses disconnected Redis", async () => {
  const { cacheMiddleware } = require("../bff/dist/cache");
  let next = false;
  const headers = {};
  await cacheMiddleware(30, { warn() {} })(
    { originalUrl: "/test" },
    { setHeader: (k, v) => (headers[k] = v) },
    () => {
      next = true;
    },
  );
  assert.equal(headers["X-Cache"], "BYPASS");
  assert(next);
});

const { risk, sprayForecast } = require("../bff/dist/sprayWeather");
const start = Date.parse("2026-12-13T00:00:00+05:30");
const forecastFixture = {
  source: "Open-Meteo",
  location: "8.57,76.87",
  at: new Date(start),
  hours: Array.from({ length: 120 }, (_, i) => ({
    time: new Date(start + 19800000 + i * 3600000)
      .toISOString()
      .slice(0, 16)
      .replace("T", " "),
    daylight: i % 24 >= 6 && i % 24 < 18,
    temp: 27,
    wind: 9,
    gust: 12,
    rain: 10,
    mm: 0,
  })),
};
test("rain and wind boundaries and low-risk daylight", () => {
  assert.equal(risk(40, 15, 0, 19), "amber");
  assert.equal(risk(41, 9, 0, 12), "red");
  assert.equal(risk(10, 15.1, 0, 12), "red");
  const w = sprayForecast(forecastFixture, false, start);
  assert.equal(w.decision.risk, "green");
  assert.deepEqual(
    w.hourly24h.map((h) => h.label),
    ["Night", "Morning", "Afternoon", "Evening"],
  );
  assert.equal(w.daily3Day[0].bestWindow, "6:00 AM – 6:00 PM");
  assert.equal(w.hourly24h[0].bestWindow, null);
});
test("storm changes tomorrow in IST without mutating the forecast or suggesting spray during a stop", () => {
  const now = start + 17 * 3600000;
  const raw = { ...forecastFixture, at: new Date(now) };
  const w = sprayForecast(raw, true, now);
  assert.equal(w.daily3Day.length, 3);
  const d = w.daily3Day[1];
  assert.deepEqual(
    [d.date, d.rainMm, d.rainProb, d.windKmh, d.bestWindow],
    ["2026-12-14", 30, 85, 22, null],
  );
  assert.equal(w.decision.risk, "red");
  assert.equal(w.hourly24h.length, 4);
  assert(w.hourly24h.some((b) => b.rainProb === 85));
  assert(w.hourly24h.every((b) => b.bestWindow === null));
  assert.equal(sprayForecast(raw, false, now).daily3Day[1].rainProb, 10);
  const alert = sprayForecast(raw, false, now, true);
  assert.equal(alert.decision.risk, "red");
  assert.equal(alert.daily3Day[1].rainProb, 10);
});
test("outdated or missing data cannot recommend farm work", () => {
  const stale = sprayForecast(forecastFixture, false, start + 3 * 3600000);
  assert(!stale.current);
  assert(stale.daily3Day.every((d) => !d.bestWindow && !d.harvestWindow));
  assert.equal(
    sprayForecast(forecastFixture, false, start + 120 * 3600000),
    null,
  );
});
test("a windy afternoon does not hide a calm morning or override a rain warning", () => {
  const raw = {
    ...forecastFixture,
    hours: forecastFixture.hours.map((h, i) =>
      i >= 12 && i < 18 ? { ...h, wind: 18 } : h,
    ),
  };
  const w = sprayForecast(raw, false, start);
  assert.equal(w.decision.risk, "red");
  assert.equal(w.daily3Day[0].bestWindow, "6:00 AM – 12:00 PM");
  assert.equal(w.hourly24h[1].risk, "green");
  assert.equal(w.hourly24h[2].risk, "red");
  const rainy = {
    ...raw,
    hours: raw.hours.map((h, i) => (i === 11 ? { ...h, rain: 60 } : h)),
  };
  assert.equal(
    sprayForecast(rainy, false, start).daily3Day[0].bestWindow,
    null,
  );
});

test("local daylight, rain totals and gusts drive daily and six-hour cards", () => {
  const raw=structuredClone(forecastFixture);
  raw.hours[6].daylight=false;
  raw.hours[9].gust=38;
  raw.hours[25].mm=2.5;
  raw.hours[26].mm=1.6;
  raw.hours[26].rain=82;
  const w=sprayForecast(raw,false,start);
  assert.equal(w.hourly24h[1].bestWindow,"7:00 AM – 9:00 AM");
  assert.equal(w.daily3Day[0].gustKmh,38);
  assert.equal(w.daily3Day[1].rainMm,4.1);
  assert.equal(w.daily3Day[1].rainProb,82);
  assert.equal(w.daily3Day[1].bestWindow,null);
});
test("live rain is preserved in daily and six-hour forecasts", () => {
  const raw=structuredClone(forecastFixture);
  raw.hours[25].rain=90;
  raw.hours[25].mm=12;
  const now=start+10*3600000;
  raw.at=new Date(now);
  const live=sprayForecast(raw,false,now);
  assert.equal(live.daily3Day[1].rainMm,12);
  assert.equal(live.hourly24h[2].rainMm,12);
  assert.equal(raw.hours[25].mm,12);
});

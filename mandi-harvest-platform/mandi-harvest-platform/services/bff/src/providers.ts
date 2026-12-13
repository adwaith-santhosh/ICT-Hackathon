import { Db } from "mongodb";
import { redis } from "./cache";
import { RAIN_LIMIT, WIND_LIMIT } from "./sprayWeather";

export function classify(rain: number, wind: number, mm: number, gust: number) {
  const reasons = [];
  if (mm >= 10) reasons.push("heavy rain");
  if (wind > WIND_LIMIT || gust >= 35) reasons.push("high wind");
  if (rain > RAIN_LIMIT || mm >= 1) reasons.push("rain likely");
  return reasons.length
    ? "Unsuitable · " + reasons.join(", ")
    : rain >= 30 || wind >= 12 || mm > 0
      ? "Caution · possible rain or breeze"
      : "Potentially suitable · light wind, low rain risk";
}
export async function forecast(
  db: Db,
  lat: number,
  lon: number,
  failed: () => void,
  cache: (status: string) => void = () => {},
) {
  const location = lat.toFixed(2) + "," + lon.toFixed(2);
  const key = "forecast:interval:" + location;
  const cached = await redis.get(key).catch(() => null);
  cache(cached ? "HIT" : redis.status === "ready" ? "MISS" : "BYPASS");
  if (cached) return JSON.parse(cached);
  const snapshots = db.collection("forecasts");
  const names = [
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation_probability",
    "precipitation",
    "wind_speed_10m",
    "wind_gusts_10m",
  ];
  const now = Math.floor((Date.now() + 19800000) / 3600000) * 3600000;
  const source = "Open-Meteo";
  let daylight: boolean[] = [],
    rows: number[][] = [];
  try {
    const response = await fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=" +
        lat +
        "&longitude=" +
        lon +
        "&timezone=Asia%2FKolkata&forecast_days=7&daily=sunrise,sunset&hourly=" +
        names.join(","),
      { signal: AbortSignal.timeout(8500) },
    );
    if (!response.ok) throw Error("Forecast unavailable");
    const { hourly, daily } = (await response.json()) as any;
    const start = hourly.time.indexOf(new Date(now).toISOString().slice(0, 16));
    if (start < 0) throw Error();
    // Rain and gusts describe the hour ending at the timestamp.
    const preceding = new Set([
      "precipitation_probability",
      "precipitation",
      "wind_gusts_10m",
    ]);
    rows = Array.from({ length: 120 }, (_, i) => {
      const index = start + i;
      const time = hourly.time[index];
      const end = hourly.time[index + 1];
      const day = daily.time.indexOf(time.slice(0, 10));
      if (!daily.sunrise[day] || !daily.sunset[day] || !end)
        throw Error("Missing forecast interval");
      daylight.push(time >= daily.sunrise[day] && end <= daily.sunset[day]);
      return names.map((n) => hourly[n][index + (preceding.has(n) ? 1 : 0)]);
    });
    if (!rows.flat().every(Number.isFinite)) throw Error();
  } catch {
    failed();
    const old = await snapshots.findOne(
      { location, source, intervalVersion: 2 },
      { sort: { at: -1 } },
    );
    if (old)
      return {
        ...old,
        source: "Stale Open-Meteo · check current forecast",
        warning: null,
      };
    return null;
  }
  const hours = rows.map(([temp, humidity, rain, mm, wind, gust], i) => ({
    time: new Date(now + i * 3600000)
      .toISOString()
      .slice(0, 16)
      .replace("T", " "),
    daylight: daylight[i],
    temp,
    humidity,
    rain,
    mm,
    wind,
    gust,
    status: classify(rain, wind, mm, gust),
  }));
  const risk = hours
    .slice(0, 48)
    .find((h) => h.status.startsWith("Unsuitable"));
  const result = {
    intervalVersion: 2,
    source,
    location,
    at: new Date(),
    hours,
    warning: risk
      ? source +
        " · " +
        risk.time +
        " IST · " +
        risk.status +
        " for spraying. Harvest may be disrupted."
      : null,
  };
  await snapshots.insertOne(result);
  await redis
    .setex(key, Number(process.env.WEATHER_TTL || 900), JSON.stringify(result))
    .catch(() => {});
  return result;
}
export function normalize(r: any) {
  const [day, month, year] = String(r.arrival_date).split("/");
  const date = year + "-" + month + "-" + day;
  const prices = [r.min_price, r.modal_price, r.max_price].map(
    (p) => Number(p) / 100,
  );
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    !prices.every((p) => p > 0 && p < 100000) ||
    prices[0] > prices[1] ||
    prices[1] > prices[2]
  )
    return;
  if (
    ![r.market, r.district, r.commodity].every(
      (s) => typeof s === "string" && s.trim(),
    )
  )
    return;
  return {
    date,
    market: (r.market.trim() + " · " + r.district.trim()).slice(0, 100),
    crop: r.commodity.trim(),
    prices,
  };
}

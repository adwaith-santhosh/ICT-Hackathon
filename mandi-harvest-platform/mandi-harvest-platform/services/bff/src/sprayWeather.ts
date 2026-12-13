const HOUR = 3600000;
const IST = 5.5 * HOUR;
export const RAIN_LIMIT = 40;
export const WIND_LIMIT = 15;

type Hour = {
  time: string;
  temp: number;
  humidity?: number;
  daylight: boolean;
  rain: number;
  mm: number;
  wind: number;
  gust: number;
};
export type Forecast = {
  source: string;
  at: string | Date;
  location: string;
  hours: Hour[];
};
type Risk = "green" | "amber" | "red";
export function risk(
  rain: number,
  wind: number,
  mm: number,
  gust: number,
): Risk {
  if (rain > RAIN_LIMIT || wind > WIND_LIMIT || mm >= 1 || gust >= 35)
    return "red";
  if (rain >= 30 || wind >= 12 || mm > 0 || gust > 20) return "amber";
  return "green";
}

const local = (ms: number) =>
  new Date(ms + IST).toISOString().slice(0, 16).replace("T", " ");
const hour = (h: Hour) => Number(h.time.slice(11, 13));
const clock = (n: number) =>
  (n % 12 || 12) + ":00 " + (n % 24 < 12 ? "AM" : "PM");
const span = (h: Hour, len: number) =>
  clock(hour(h)) + " – " + clock(hour(h) + len);
const date = (h: Hour) => h.time.slice(0, 10);

function bestWindow(hours: Hour[], harvest = false) {
  let longest = 0,
    run = 0,
    window: string | null = null;
  for (const [i, h] of hours.entries()) {
    const dry =
      h.mm === 0 && h.rain <= RAIN_LIMIT && h.wind <= WIND_LIMIT && h.gust < 35;
    const lowerRisk =
      risk(h.rain, h.wind, h.mm, h.gust) === "green" && h.wind >= 4;
    run = h.daylight && (harvest ? dry : lowerRisk) ? run + 1 : 0;
    if (run > longest) {
      longest = run;
      window = span(hours[i + 1 - run], run);
    }
  }
  return window;
}

function summary(hours: Hour[], usable: boolean) {
  const peak = (key: "rain" | "wind" | "temp" | "gust") =>
    Math.max(...hours.map((h) => h[key]));
  const rainProb = peak("rain"),
    windKmh = peak("wind"),
    gust = peak("gust");
  const rainMm = Number(hours.reduce((n, h) => n + h.mm, 0).toFixed(1));
  const level = risk(rainProb, windKmh, rainMm, gust);
  const windy: string[] = [];
  let run = 0;
  const strong = (h: Hour) => h.wind > WIND_LIMIT || h.gust >= 35;
  for (const [i, h] of hours.entries()) {
    if (!strong(h)) continue;
    run++;
    if (i === hours.length - 1 || !strong(hours[i + 1])) {
      windy.push(span(hours[i - run + 1], run));
      run = 0;
    }
  }

  const windDanger = windKmh > WIND_LIMIT || gust >= 35;
  const rainDanger = rainProb > RAIN_LIMIT || rainMm >= 1;
  // Do not infer a product's rain-free interval. Suppress windows on wet days.
  const best = usable && !rainDanger && rainMm === 0 ? bestWindow(hours) : null;
  const sprayAdvice =
    rainDanger && windDanger
      ? "Rain can wash spray off. Wind can carry it away."
      : rainDanger
        ? "Rain may wash spray off."
        : windDanger
          ? "High winds or gusts · " + windy.join(", ") + "."
          : !usable
            ? "Check a current forecast."
            : !best
              ? "No daylight hour meets all wind and rain criteria."
              : level === "amber"
                ? "Use caution. Check wind and rain again."
                : "Dry weather likely. Check the wind before spraying.";
  return {
    date: date(hours[0]),
    rainMm,
    rainProb,
    windKmh,
    gustKmh: gust,
    tempC: Math.round(peak("temp")),
    bestWindow: best,
    harvestWindow: usable ? bestWindow(hours, true) : null,
    sprayAdvice,
    risk: level === "green" && !best ? ("amber" as const) : level,
  };
}

// Provider timestamps are IST wall times, independent of the server timezone.
export function sprayForecast(
  raw: Forecast,
  storm: boolean,
  now = Date.now(),
  regionalStorm = false,
) {
  const start = Math.floor((now + IST) / HOUR) * HOUR - IST;
  const days = [0, 1, 2].map((i) => local(start + i * 24 * HOUR).slice(0, 10));
  const sourceHours = new Map(raw.hours.map((h) => [h.time, h]));
  const count = 72 - Number(local(start).slice(11, 13));
  const hours: Hour[] = [];
  for (let i = 0; i < count; i++) {
    const time = local(start + i * HOUR);
    const h = sourceHours.get(time);
    if (!h) return null;
    // Change only the derived view. Never modify cached provider observations.
    if (storm && date(h) === days[1]) {
      const heavy = hour(h) < 6;
      hours.push({
        ...h,
        temp: heavy ? 24 : 28,
        mm: heavy ? 5 : 0,
        rain: heavy ? 85 : 55,
        wind: heavy ? 22 : 17,
        gust: heavy ? 38 : 26,
      });
    } else hours.push(h);
  }
  const current =
    raw.source === "Open-Meteo" && now - new Date(raw.at).getTime() < 2 * HOUR;
  const daily3Day = days.map((d, i) => ({
    label: ["Today", "Tomorrow", "Day 3"][i],
    ...summary(
      hours.filter((h) => date(h) === d),
      current,
    ),
  }));
  // A dry block must never override a day-wide stop instruction.
  if (storm || regionalStorm) {
    Object.assign(daily3Day[0], {
      risk: "red",
      bestWindow: null,
      sprayAdvice: storm
        ? "Hold spraying. Prepare for tomorrow’s storm."
        : "Hold spraying. Check the storm alert.",
    });
  }
  const hourly24h = [0, 6, 12, 18].map((i) => {
    const block = hours.slice(i, i + 6);
    const period = Math.floor(hour(block[0]) / 6);
    const details = summary(block, current);
    const stop = block.some((h) =>
      daily3Day.some(
        (d) => d.date === date(h) && !d.bestWindow && d.risk === "red",
      ),
    );
    if (
      block.some((h) =>
        daily3Day.some((d) => d.date === date(h) && !d.bestWindow),
      )
    ) {
      details.bestWindow = null;
      if (details.risk === "green") details.risk = "amber";
    }
    if (stop) {
      details.bestWindow = null;
      details.risk = "red";
      details.sprayAdvice = "Hold spraying. Check the daily warning.";
    }

    return {
      label: ["Night", "Morning", "Afternoon", "Evening"][period],
      day: date(block[0]) === days[0] ? "Today" : "Tomorrow",
      time: span(block[0], 6),
      ...details,
    };
  });
  const [today, tomorrow] = daily3Day;
  const level: Risk =
    storm || today.risk === "red"
      ? "red"
      : !current || tomorrow.risk === "red" || today.risk === "amber"
        ? "amber"
        : "green";
  const decision = {
    risk: level,
    title: storm
      ? "Do not spray today"
      : today.risk === "red"
        ? today.bestWindow
          ? "Strong winds today"
          : "Do not spray today"
        : !current
          ? "Check local conditions"
          : tomorrow.risk === "red"
            ? "Plan harvest first"
            : level === "amber"
              ? "Check the weather before spraying"
              : "Light winds today",
    reason: storm
      ? "A storm is expected tomorrow. Keep picked crops under cover."
      : tomorrow.risk === "red" && today.risk !== "red"
        ? "Tomorrow · " + tomorrow.sprayAdvice
        : today.sprayAdvice,
  };
  return {
    conditions: hours[0],
    source: raw.source,
    at: raw.at,
    location: raw.location,
    current,
    storm,
    rainLimit: RAIN_LIMIT,
    windLimit: WIND_LIMIT,
    decision,
    daily3Day,
    hourly24h,
  };
}

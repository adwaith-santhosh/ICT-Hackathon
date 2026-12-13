import React from "react";
import { StyleSheet, Text, View } from "react-native";

type Risk = "green" | "amber" | "red";
type Period = {
  label: string;
  date: string;
  rainMm: number;
  rainProb: number;
  windKmh: number;
  gustKmh: number;
  tempC: number;
  bestWindow: string | null;
  harvestWindow: string | null;
  sprayAdvice: string;
  risk: Risk;
};
export type RegionalAlert = {
  message: string;
  createdAt: string;
  type?: string;
  severity?: string;
  scenario?: boolean;
};
export interface WeatherData {
  place: string;
  conditions: {
    temp: number;
    humidity: number;
    wind: number;
    rain: number;
    time: string;
  };
  source: string;
  at: string;
  location: string;
  current: boolean;
  storm: boolean;
  rainLimit: number;
  windLimit: number;
  decision: { risk: Risk; title: string; reason: string };
  daily3Day: Period[];
  hourly24h: (Period & { day: string; time: string })[];
}
const tones = {
  green: { ink: "#075234", fill: "#167349", wash: "#e5f6eb", icon: "✓" },
  amber: { ink: "#673900", fill: "#aa5900", wash: "#fff1cf", icon: "!" },
  red: { ink: "#8b1c18", fill: "#ac2721", wash: "#ffebe6", icon: "×" },
};
const icon = (p: Period) =>
  p.rainMm >= 10
    ? "⛈️"
    : p.rainProb > 40 || p.rainMm > 0
      ? "🌧️"
      : p.rainProb >= 25
        ? "⛅"
        : "☀️";
const stamp = (time: string) =>
  new Date(time).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

function RainChart({ days, limit }: { days: Period[]; limit: number }) {
  return (
    <View style={s.panel}>
      <Text style={s.title}>☔ Rain & wash-off risk</Text>
      <Text style={s.body}>
        Peak rain chance and total rain for each day. Today covers the hours
        left.
      </Text>
      <View style={s.row}>
        {days.map((d) => (
          <View key={d.date} style={s.column}>
            <Text style={s.label}>{d.label}</Text>
            <Text style={s.number}>{d.rainProb}%</Text>
          </View>
        ))}
      </View>
      <View style={s.plot}>
        {days.map((d) => (
          <View
            key={d.date}
            style={s.track}
            accessible
            accessibilityLabel={
              d.label +
              ", " +
              d.rainProb +
              " percent chance of rain, " +
              d.rainMm +
              " millimetres"
            }
          >
            <View
              style={{
                width: "62%",
                height: `${d.rainProb}%`,
                backgroundColor:
                  d.rainProb > limit
                    ? tones.red.fill
                    : d.rainProb >= 30
                      ? tones.amber.fill
                      : "#126998",
                borderTopLeftRadius: 7,
                borderTopRightRadius: 7,
              }}
            />
          </View>
        ))}
        <View style={[s.line, { bottom: `${limit}%` }]} />
      </View>
      <View style={s.row}>
        {days.map((d) => (
          <View key={d.date} style={s.column}>
            <Text style={s.label}>{d.rainMm} mm</Text>
          </View>
        ))}
      </View>
      <View style={s.legend}>
        <View style={s.key} />
        <Text style={s.red}>Rain alert threshold ({limit}%)</Text>
      </View>
      <Text style={s.body}>
        Work windows are estimates based on forecast rain, wind, gusts and local
        daylight. Check field conditions and the product label.
      </Text>
    </View>
  );
}

function WindStrip({
  days,
  limit,
  usable,
}: {
  days: Period[];
  limit: number;
  usable: boolean;
}) {
  const peak = Math.max(limit * 2, ...days.map((d) => d.windKmh));
  return (
    <View style={s.panel}>
      <Text style={s.title}>Wind, heat & spray times</Text>
      <Text style={s.body}>
        Forecast highs and peak winds. The app flags winds above {limit} km/h or
        gusts of at least 35 km/h.
      </Text>
      {days.map((d) => {
        const strong = d.windKmh > limit || d.gustKmh >= 35;
        const tone = tones[d.risk];
        return (
          <View key={d.date} style={s.daily}>
            <View style={s.split}>
              <Text style={s.subtitle}>
                {icon(d)} {d.label}
              </Text>
              <Text style={s.number}>{d.tempC}°C</Text>
            </View>
            <Text style={[s.label, strong && s.red]}>
              Peak wind · {d.windKmh} km/h · Gusts {d.gustKmh} km/h
              {strong ? " · Spray may drift" : ""}
            </Text>
            <View style={s.windTrack}>
              <View
                style={{
                  width: `${(100 * d.windKmh) / peak}%`,
                  height: 13,
                  borderRadius: 6,
                  backgroundColor: strong ? tones.red.fill : "#176980",
                }}
              />
              <View
                style={[s.windLimit, { left: `${(100 * limit) / peak}%` }]}
              />
            </View>
            {usable && d.bestWindow && (
              <Text style={s.window}>✓ Lower-risk hours · {d.bestWindow}</Text>
            )}
            {usable && (
              <View style={[s.pill, { backgroundColor: tone.wash }]}>
                {!d.bestWindow && (
                  <Text style={[s.label, { color: tone.ink }]}>
                    No spray window
                  </Text>
                )}
                <Text style={[s.body, { color: tone.ink }]}>
                  {d.sprayAdvice}
                </Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Timeline({ blocks }: { blocks: WeatherData["hourly24h"] }) {
  return (
    <View style={s.panel}>
      <Text style={s.title}>Next 24 hours</Text>
      <Text style={s.body}>Six-hour blocks from the current hour · IST</Text>
      <View style={s.grid}>
        {blocks.map((b) => {
          const tone = tones[b.risk];
          return (
            <View
              key={b.label}
              style={[
                s.block,
                { backgroundColor: tone.wash, borderColor: tone.fill },
              ]}
            >
              <Text style={[s.label, { color: tone.ink }]}>
                {tone.icon} {b.label} · {b.day}
              </Text>
              <Text style={s.subtitle}>{b.time}</Text>
              <Text style={s.body}>
                Rain {b.rainProb}% · Wind {b.windKmh} km/h
              </Text>
              {b.bestWindow ? (
                <Text style={s.window}>✓ Lower risk · {b.bestWindow}</Text>
              ) : (
                <Text style={[s.label, { color: tone.ink }]}>
                  Hold spraying
                </Text>
              )}
              <Text style={s.body}>
                {b.harvestWindow
                  ? "Dry harvest hours · " + b.harvestWindow
                  : "Wait for dry daylight"}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

type Props = {
  weather: WeatherData | null;
  checkedAt?: number;
  alerts: RegionalAlert[];
  online: boolean;
};
function forecastAge(at: string, now: number) {
  const minutes = Math.floor((now - Date.parse(at)) / 60000);
  if (!Number.isFinite(minutes) || minutes < -1)
    return "Update time unavailable";
  if (minutes < 1) return "Forecast updated just now";
  const [value, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 1440
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / 1440), "day"];
  return (
    "Forecast updated " + value + " " + unit + (value === 1 ? "" : "s") + " ago"
  );
}

export function WeatherMFE({ weather: w, alerts, online, checkedAt }: Props) {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  const usable = online && w?.current === true;
  const tone = tones[usable ? w.decision.risk : "amber"];
  const harvest = w?.daily3Day[0].harvestWindow;
  const shortTime = (text: string) =>
    text.replace(/:00 (AM|PM)/g, " $1").replace(/ – /g, " to ");
  return (
    <View style={s.stack}>
      {w && (
        <View style={s.panel}>
          <Text style={s.label}>
            {usable ? "This hour’s forecast" : "Saved forecast"} · {w.location}
          </Text>
          <Text style={s.number}>{w.conditions.temp}°C</Text>
          <Text style={s.body}>
            Humidity {w.conditions.humidity}% · Wind {w.conditions.wind} km/h ·
            Rain chance {w.conditions.rain}%
          </Text>
          <Text style={s.body}>
            {forecastAge(w.at, Math.max(now, checkedAt ?? 0))}
            {online &&
              checkedAt &&
              " · Checked at " +
                new Date(checkedAt).toLocaleTimeString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  hour: "numeric",
                  minute: "2-digit",
                }) +
                " IST"}
          </Text>
        </View>
      )}
      {w && (
        <View
          accessibilityLiveRegion="polite"
          style={[s.banner, { backgroundColor: tone.fill }]}
        >
          <Text style={s.kicker}>Today’s farm work</Text>
          <Text style={s.headline}>
            {usable ? w.decision.title : "Weather update unavailable"}
          </Text>
          <Text style={s.white}>
            {usable
              ? shortTime(w.decision.reason)
              : "Check the weather before you spray or harvest."}
          </Text>
          {usable && w.daily3Day[0].bestWindow && (
            <Text style={s.window}>
              Better time to spray{"\n"}
              {shortTime(w.daily3Day[0].bestWindow)}
            </Text>
          )}
          {usable && (
            <Text style={[s.white, s.harvest]}>
              {harvest
                ? "Dry weather for harvest\n" + shortTime(harvest)
                : "No more dry hours expected before dark."}
            </Text>
          )}
        </View>
      )}
      {alerts.map((a, i) => (
        <View key={a.createdAt + i} accessibilityRole="alert" style={s.alert}>
          <Text style={s.red}>
            ⚠{" "}
            {a.scenario
              ? "Storm preview"
              : online
                ? "Regional alert"
                : "Saved alert"}{" "}
            · {stamp(a.createdAt)} IST
          </Text>
          <Text style={s.body}>{a.message}</Text>
        </View>
      ))}
      {!w ? (
        <View style={s.panel}>
          <Text style={s.subtitle}>
            Forecast unavailable. Refresh to retry or save your farm GPS in
            Profile for a more precise location.
          </Text>
        </View>
      ) : (
        <>
          <RainChart days={w.daily3Day} limit={w.rainLimit} />
          <WindStrip days={w.daily3Day} limit={w.windLimit} usable={usable} />
          {usable && <Timeline blocks={w.hourly24h} />}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 14 },
  window: {
    fontSize: 16,
    lineHeight: 23,
    fontWeight: "800",
    color: tones.green.ink,
    backgroundColor: tones.green.wash,
    padding: 10,
    borderRadius: 10,
  },
  panel: {
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#ceddd5",
    gap: 10,
  },
  banner: { borderRadius: 18, padding: 19, gap: 9 },
  kicker: { color: "#fff", fontSize: 14, fontWeight: "800", letterSpacing: 1 },
  headline: { color: "#fff", fontWeight: "900", fontSize: 27, lineHeight: 33 },
  white: { color: "#fff", fontSize: 18, lineHeight: 25, fontWeight: "600" },
  harvest: { paddingTop: 10, borderTopWidth: 1, borderColor: "#ffffff88" },
  alert: {
    borderLeftWidth: 6,
    borderColor: tones.red.fill,
    padding: 15,
    gap: 6,
    backgroundColor: tones.red.wash,
    borderRadius: 12,
  },
  title: { color: "#122f25", fontWeight: "900", fontSize: 22, lineHeight: 29 },
  subtitle: { color: "#142f26", fontSize: 19, fontWeight: "800" },
  label: { color: "#173a31", fontSize: 16, fontWeight: "800", lineHeight: 22 },
  body: { color: "#243f36", fontSize: 16, lineHeight: 23 },
  red: { fontSize: 16, fontWeight: "800", color: tones.red.ink, flexShrink: 1 },
  number: { fontSize: 23, fontWeight: "900", color: "#153631" },
  row: { flexDirection: "row" },
  column: { flex: 1, alignItems: "center", gap: 4 },
  plot: {
    height: 138,
    backgroundColor: "#eff5f7",
    flexDirection: "row",
    borderBottomWidth: 2,
    borderBottomColor: "#456272",
  },
  track: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
  line: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: "#810f0a",
    borderTopWidth: 1,
    borderColor: "white",
  },
  legend: { flexDirection: "row", alignItems: "center", gap: 8 },
  key: { height: 3, width: 24, backgroundColor: "#810f0a" },
  daily: {
    borderTopWidth: 1,
    borderColor: "#cddbd5",
    gap: 9,
    paddingVertical: 10,
  },
  split: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 6,
  },
  windTrack: { backgroundColor: "#dce7ea", height: 13, borderRadius: 6 },
  windLimit: {
    position: "absolute",
    top: -3,
    bottom: -3,
    width: 2,
    backgroundColor: "#192921",
  },
  pill: { padding: 12, borderRadius: 10, gap: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  block: {
    flexGrow: 1,
    flexBasis: 248,
    padding: 14,
    borderLeftWidth: 5,
    borderRadius: 12,
    gap: 6,
  },
});

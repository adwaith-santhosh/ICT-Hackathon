import { redis } from "./cache";

type Farm = { village?: string; profile: Record<string, string> };
type Place = {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  admin2?: string;
  country_code: string;
};
const normalize = (s = "") =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ district$/, "")
    .replace(/[^a-z0-9]/g, "");

export async function weatherLocation({ village, profile }: Farm) {
  const { lat, lon, state, district } = profile;
  if (lat && lon)
    return { lat: Number(lat), lon: Number(lon), label: "Farm GPS" };
  if (!state || !district) return null;
  const key = "weather-place:" + JSON.stringify([state, district, village]);
  const hit = await redis.get(key).catch(() => null);
  if (hit)
    return JSON.parse(hit) as {
      lat: number;
      lon: number;
      label: string;
    } | null;
  const signal = AbortSignal.timeout(4000);
  async function lookup(name: string, districtOnly: boolean) {
    const query = new URLSearchParams({ name, countryCode: "IN", count: "50" });
    const response = await fetch(
      "https://geocoding-api.open-meteo.com/v1/search?" + query,
      { signal },
    );
    if (!response.ok) throw Error("Location lookup failed");
    const { results = [] } = (await response.json()) as { results?: Place[] };
    const matches = results.filter(
      (p) =>
        p.country_code === "IN" &&
        normalize(p.admin1) === normalize(state) &&
        normalize(p.name) === normalize(name) &&
        Number.isFinite(p.latitude) &&
        Number.isFinite(p.longitude),
    );
    const place =
      matches.find((p) => normalize(p.admin2) === normalize(district)) ??
      (districtOnly ? matches[0] : undefined);
    return place
      ? {
          lat: place.latitude,
          lon: place.longitude,
          label: districtOnly
            ? "District estimate · " + district + ", " + state
            : place.name + ", " + state,
        }
      : null;
  }
  try {
    const local = village?.trim() ? await lookup(village.trim(), false) : null;
    const result = local ?? (await lookup(district, true));
    await redis
      .setex(key, result ? 86400 : 600, JSON.stringify(result))
      .catch(() => {});
    return result;
  } catch {
    return null;
  }
}

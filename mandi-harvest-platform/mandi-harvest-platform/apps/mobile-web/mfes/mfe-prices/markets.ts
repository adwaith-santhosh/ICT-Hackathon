import type { MandiPrice } from "./PricesMFE";

export const groups = {
  Popular: [
    "Tomato",
    "Banana",
    "Pepper",
    "Onion",
    "Rice",
    "Mango",
    "Potato",
    "Ginger",
  ],
  Vegetables: [
    "Tomato",
    "Onion",
    "Potato",
    "Carrot",
    "Cabbage",
    "Cauliflower",
    "Brinjal",
    "Okra",
    "Cucumber",
    "Pumpkin",
    "Beans",
    "Spinach",
    "Green Chilli",
    "Bitter Gourd",
    "Beetroot",
    "Tapioca",
  ],
  Fruits: [
    "Banana",
    "Mango",
    "Apple",
    "Orange",
    "Grapes",
    "Pineapple",
    "Papaya",
    "Watermelon",
    "Guava",
    "Lemon",
    "Jackfruit",
    "Coconut",
    "Pomegranate",
  ],
  Spices: [
    "Pepper",
    "Ginger",
    "Turmeric",
    "Cardamom",
    "Clove",
    "Cinnamon",
    "Cumin",
    "Coriander",
    "Garlic",
    "Dry Chilli",
    "Mustard",
  ],
  "Grains & pulses": [
    "Rice",
    "Paddy",
    "Wheat",
    "Maize",
    "Ragi",
    "Bajra",
    "Jowar",
    "Barley",
    "Chickpea",
    "Green Gram",
    "Black Gram",
    "Toor Dal",
    "Lentil",
  ],
};
export const crops = [...new Set(Object.values(groups).flat())];
const base: Record<string, number> = {
  Tomato: 42,
  Banana: 48,
  Pepper: 630,
  Onion: 26,
  Rice: 43,
  Mango: 75,
  Potato: 24,
  Ginger: 82,
  Cardamom: 2100,
  Clove: 880,
  Cinnamon: 320,
  Turmeric: 145,
  Cumin: 260,
  Apple: 110,
  Garlic: 135,
  Wheat: 28,
  Paddy: 23,
  Maize: 25,
  Ragi: 38,
  Bajra: 29,
  Jowar: 34,
  Barley: 25,
  Coconut: 45,
  "Black Gram": 100,
  "Toor Dal": 125,
  "Green Gram": 95,
  "Dry Chilli": 175,
  Pomegranate: 115,
};

// Approximate centres for illustrative market listings.
const sites: Record<string, number[]> = {
  "Chalai Wholesale Market": [8.482, 76.95],
  "Nedumangad Mandi": [8.603, 77.002],
  "Attingal Agro Market": [8.696, 76.815],
  "Kazhakkoottam Market": [8.57, 76.87],
  "Kollam Market": [8.89, 76.59],
  "Alappuzha Market": [9.49, 76.34],
  "Kottayam Market": [9.59, 76.52],
  "Kochi Wholesale Market": [9.98, 76.28],
  "Thrissur Market": [10.52, 76.21],
  "Palakkad Market": [10.78, 76.65],
  "Kozhikode Market": [11.26, 75.78],
  "Kannur Market": [11.87, 75.37],
  "Bengaluru Market": [12.96, 77.58],
  "Chennai Market": [13.07, 80.19],
  "Coimbatore Market": [11, 76.96],
  "Hyderabad Market": [17.38, 78.48],
  "Mumbai Market": [19.07, 72.88],
  "Delhi Market": [28.7, 77.17],
};
const towns = new Map(
  Object.entries(sites).map(([name, point]) => [
    name.split(" ")[0].toLowerCase(),
    point,
  ]),
);
towns.set("thiruvananthapuram", [8.524, 76.937]);
towns.set("ernakulam", [9.98, 76.28]);

export function townOrigin(village: string, district: string) {
  for (const name of [village, district]) {
    const point = towns.get(name.trim().toLowerCase());
    if (point) return { name, point };
  }
  return { name: "Kazhakkoottam", point: sites["Kazhakkoottam Market"] };
}

export function distance(a: number[], b: number[]) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b[0] - a[0]) * r) / 2) ** 2 +
    Math.cos(a[0] * r) *
      Math.cos(b[0] * r) *
      Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function marketRows(
  prices: MandiPrice[],
  crop: string,
  position: number[],
  timestamp: string,
) {
  const locations = { ...sites };
  // Outside the mapped area use fictional locations; never store device coordinates.
  if (
    position.length &&
    !Object.values(sites).some((site) => distance(position, site) < 20)
  ) {
    const [lat, lon] = position;
    locations["Local growers market"] = [lat + 0.025, lon + 0.01];
    locations["Regional mandi"] = [lat - 0.06, lon + 0.04];
    locations["Wholesale yard"] = [lat + 0.11, lon - 0.06];
  }
  const date = new Date(timestamp).toISOString().slice(0, 10);
  const seed = Array.from(crop.toLowerCase() + date).reduce(
    (n, c) => (31 * n + c.charCodeAt(0)) >>> 0,
    0,
  );
  const rows = [...prices];
  for (const [i, name] of Object.keys(locations).entries()) {
    if (prices.some((p) => p.market_name === name)) continue;
    // Keep actual reports separate from illustrative listings.
    if (prices.some((p) => !p.source?.startsWith("Demo"))) continue;
    const price = Number(
      (
        (base[crop] ?? 20 + (seed % 61)) *
        (0.89 + ((seed + i * 13) % 23) / 100)
      ).toFixed(2),
    );
    rows.push({
      id: -1 - i,
      market_name: name,
      crop,
      source: "Synthetic sample",
      price_per_kg: price,
      low: price * 0.92,
      high: price * 1.08,
      distance_km: 0,
      updated_at: timestamp,
    });
  }
  return rows.map((m) => {
    const site =
      locations[m.market_name] ??
      m.market_name
        .split(" · ")
        .map((name) => towns.get(name.trim().toLowerCase()))
        .find(Boolean);
    const km = site
      ? distance(position, site)
      : m.distance_km > 0
        ? m.distance_km
        : null;
    return { ...m, km };
  });
}

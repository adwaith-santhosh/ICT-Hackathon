import React from "react";
import { groups, marketRows, townOrigin } from "./markets";
import {
  Text,
  TextInput,
  TouchableOpacity,
  View,
  StyleSheet,
} from "react-native";

export interface MandiPrice {
  id: number;
  market_name: string;
  crop: string;
  price_per_kg: string | number;
  distance_km: number;
  updated_at: string;
  source: string;
  arrival?: string;
  low?: number;
  high?: number;
  trend?: { rate: number; recorded: string; source: string }[];
}

const MAX_DISTANCE = 300;

export function PricesMFE({
  prices,
  crop,
  onCropChange,
  position,
  timestamp,
  village,
  district,
}: {
  prices: MandiPrice[];
  position: number[];
  timestamp: string;
  village: string;
  district: string;
  crop: string;
  onCropChange: (crop: string) => void;
}) {
  const [unit, setUnit] = React.useState(1);
  const [radius, setRadius] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [category, setCategory] =
    React.useState<keyof typeof groups>("Popular");
  const [nearest, setNearest] = React.useState(true);
  const limit = radius ? Math.min(Number(radius), MAX_DISTANCE) : MAX_DISTANCE;
  const origin = townOrigin(village, district);
  const rankedPrices = marketRows(
    prices,
    crop,
    position.length ? position : origin.point,
    timestamp,
  )
    .filter(
      (m) =>
        m.km !== null &&
        m.km <= limit &&
        m.market_name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (nearest && a.km !== b.km)
        return (a.km ?? Infinity) - (b.km ?? Infinity);
      return Number(b.price_per_kg) - Number(a.price_per_kg);
    });
  const money = (price: number | string) =>
    "₹" + (Number(price) * unit).toFixed(2);
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.headingIcon}>
          <Text style={styles.iconText}>₹</Text>
        </View>
        <View style={styles.headingCopy}>
          <Text style={styles.header}>Nearby market prices</Text>
          <Text style={styles.caption}>
            {position.length
              ? "Approximate straight-line distances"
              : "Approximate distances from " + origin.name}
          </Text>
        </View>
      </View>

      <View style={styles.cropTabs}>
        {(Object.keys(groups) as (keyof typeof groups)[]).map((name) => (
          <TouchableOpacity
            key={name}
            accessibilityRole="button"
            accessibilityState={{ selected: category === name }}
            onPress={() => setCategory(name)}
            style={[
              styles.cropTab,
              category === name && { backgroundColor: "#176747" },
            ]}
          >
            <Text
              style={[
                styles.cropTabText,
                category === name && { color: "white" },
              ]}
            >
              {name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.cropTabs}>
        {groups[category].map((option) => (
          <TouchableOpacity
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: option === crop }}
            onPress={() => onCropChange(option)}
            style={[styles.cropTab, option === crop && styles.cropTabSelected]}
          >
            <Text
              style={[
                styles.cropTabText,
                option === crop && styles.cropTabTextSelected,
              ]}
            >
              {option}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.header, { marginVertical: 8 }]}>
        {crop} · {rankedPrices.length} markets
      </Text>
      <View style={styles.cropTabs}>
        {["Nearest first", "Highest price"].map((name, i) => (
          <TouchableOpacity
            key={name}
            accessibilityRole="button"
            onPress={() => setNearest(i === 0)}
            style={[
              styles.cropTab,
              nearest === (i === 0) && styles.cropTabSelected,
            ]}
          >
            <Text style={styles.market}>{name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.market}>Search market</Text>
      <TextInput
        accessibilityLabel="Search market"
        placeholder="Enter market name"
        value={search}
        onChangeText={setSearch}
        style={styles.filterInput}
      />
      <Text style={styles.market}>Maximum distance (km)</Text>
      <TextInput
        accessibilityLabel="Maximum distance (km)"
        keyboardType="decimal-pad"
        value={radius}
        onChangeText={(value) => {
          if (/^(?:\d+(?:\.\d{0,2})?)?$/.test(value)) setRadius(value);
        }}
        style={styles.filterInput}
      />
      {Number(radius) > MAX_DISTANCE && (
        <Text style={styles.sub}>
          Showing markets within {MAX_DISTANCE} km only.
        </Text>
      )}
      <TouchableOpacity
        style={{ padding: 14 }}
        onPress={() => setUnit(unit === 1 ? 100 : 1)}
      >
        <Text style={styles.price}>
          Show per {unit === 1 ? "quintal" : "kg"}
        </Text>
      </TouchableOpacity>
      {rankedPrices.length === 0 && (
        <Text style={styles.empty}>No matching markets within {limit} km.</Text>
      )}
      {rankedPrices.map((market, idx) => (
        <View
          key={market.id}
          style={[styles.marketRow, idx === 0 && styles.bestRow]}
        >
          <View style={styles.marketDetails}>
            <View style={styles.marketNameLine}>
              <Text style={styles.market}>{market.market_name}</Text>
              {idx === 0 && (
                <Text style={styles.bestTag}>
                  {nearest ? "NEAREST" : "TOP RATE"}
                </Text>
              )}
            </View>
            <Text style={styles.price}>
              {money(market.price_per_kg)} / {unit === 1 ? "kg" : "quintal"}
            </Text>
            <Text style={styles.sub}>
              Min – max{" "}
              {market.low
                ? money(market.low) + " – " + money(market.high!)
                : "unavailable"}
            </Text>
            {market.source === "AGMARKNET" && (
              <Text style={styles.sub}>
                {market.source} ·{" "}
                {new Date(
                  market.arrival || market.updated_at,
                ).toLocaleDateString()}
              </Text>
            )}
            {market.km !== null && (
              <Text style={styles.sub}>{market.km.toFixed(1)} km</Text>
            )}
            {market.trend?.length ? (
              <View
                accessibilityLabel="Price history, oldest first"
                style={{
                  flexDirection: "row",
                  alignItems: "flex-end",
                  gap: 5,
                  height: 48,
                }}
              >
                {[
                  ...market.trend.map((t) => Number(t.rate)).reverse(),
                  Number(market.price_per_kg),
                ].map((v, i, all) => (
                  <View
                    key={i}
                    style={{
                      height: (44 * v) / Math.max(...all),
                      width: 18,
                      borderRadius: 3,
                      backgroundColor:
                        i === all.length - 1 ? "#176747" : "#92bea1",
                    }}
                  />
                ))}
              </View>
            ) : null}
            {market.trend?.length ? (
              <Text style={styles.sub}>
                Earlier rates ·{" "}
                {market.trend
                  .map(
                    (t) =>
                      new Date(t.recorded).toLocaleDateString() +
                      " " +
                      money(t.rate),
                  )
                  .join(" / ")}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  filterInput: {
    padding: 10,
    backgroundColor: "#f3f7f4",
    borderRadius: 9,
    marginVertical: 6,
  },
  card: {
    backgroundColor: "#fff",
    padding: 17,
    borderRadius: 16,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: "#e7ebe4",
  },
  heading: { flexDirection: "row", alignItems: "center", marginBottom: 13 },
  headingIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: "#e8f4eb",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  iconText: { color: "#177b52", fontWeight: "900", fontSize: 17 },
  headingCopy: { flex: 1 },
  header: { fontSize: 15, fontWeight: "800", color: "#1d3328" },
  caption: { color: "#46594c", fontSize: 14, marginTop: 2 },
  count: {
    color: "#516658",
    fontWeight: "800",
    fontSize: 14,
    letterSpacing: 0.6,
  },
  cropTabs: { flexWrap: "wrap", flexDirection: "row", gap: 5, marginBottom: 8 },
  cropTab: {
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 10,
    backgroundColor: "#f5f7f3",
  },
  cropTabSelected: { backgroundColor: "#e8f4eb" },
  cropTabText: { color: "#46594c", fontSize: 14, fontWeight: "700" },
  cropTabTextSelected: { color: "#177b52" },
  marketRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    borderTopWidth: 1,
    borderColor: "#f0f2ed",
    gap: 10,
  },
  bestRow: {
    backgroundColor: "#f6fbf5",
    marginHorizontal: -8,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  marketDetails: { flex: 1 },
  marketNameLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    flexWrap: "wrap",
  },
  market: { flexShrink: 1, fontWeight: "700", fontSize: 14, color: "#24362b" },
  bestTag: {
    overflow: "hidden",
    backgroundColor: "#dcefe0",
    color: "#24744a",
    fontSize: 14,
    fontWeight: "900",
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  sub: { fontSize: 14, color: "#46594c", marginTop: 4 },
  priceBlock: { alignItems: "flex-end", minWidth: 94 },
  price: { fontWeight: "800", fontSize: 16, color: "#18764e" },
  unit: { fontSize: 14, color: "#46594c", marginTop: 2 },
  empty: {
    paddingVertical: 16,
    color: "#46594c",
    fontSize: 14,
    textAlign: "center",
  },
  note: { color: "#46594c", fontSize: 14, lineHeight: 20, marginTop: 7 },
});

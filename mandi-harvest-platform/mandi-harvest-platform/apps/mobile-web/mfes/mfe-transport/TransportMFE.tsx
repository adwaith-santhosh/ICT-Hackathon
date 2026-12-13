import React, { useState } from "react";
import { Text, TouchableOpacity, View, StyleSheet } from "react-native";

export interface TruckSlot {
  id: number;
  leaves?: string;
  destination_market: string;
  pickup: string;
  departure_time: string;
  total_crates: number;
  available_crates: number;
  cost_per_crate: string | number;
}

export function TransportMFE({
  trucks,
  onBook,
  disabled = false,
}: {
  trucks: TruckSlot[];
  onBook: (truck: TruckSlot, crates: number) => void;
  disabled?: boolean;
}) {
  const [quantities, setQuantities] = useState<Record<number, number>>({});

  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.headingIcon}>
          <Text style={styles.truckIcon}>↗</Text>
        </View>
        <View style={styles.headingCopy}>
          <Text style={styles.header}>Pool a harvest truck</Text>
          <Text style={styles.caption}>
            Share the journey, lower your transport cost
          </Text>
        </View>
      </View>
      {trucks.length === 0 && (
        <Text style={styles.empty}>
          No shared trucks are available right now.
        </Text>
      )}
      {trucks.map((truck) => {
        const quantity = Math.min(
          quantities[truck.id] ?? Math.min(5, truck.available_crates),
          truck.available_crates,
        );
        const filledPercent = Math.max(
          0,
          Math.min(
            100,
            ((truck.total_crates - truck.available_crates) /
              truck.total_crates) *
              100,
          ),
        );
        const totalCost = Number(truck.cost_per_crate) * quantity;
        return (
          <View key={truck.id} style={styles.slot}>
            <View style={styles.slotHeading}>
              <View style={styles.destinationCopy}>
                <Text style={styles.destination}>
                  {truck.destination_market}
                </Text>
                <Text style={styles.departure}>
                  Pickup · {truck.pickup} ·{" "}
                  {truck.departure_time}
                </Text>
              </View>
              <View style={styles.capacityLabel}>
                <Text style={styles.capacityStrong}>
                  {truck.available_crates}
                </Text>
                <Text style={styles.capacityLight}>
                  /{truck.total_crates} crates free
                </Text>
              </View>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[styles.progressFill, { width: `${filledPercent}%` }]}
              />
            </View>
            <View style={styles.bookingRow}>
              <View>
                <Text style={styles.cost}>
                  ₹{Number(truck.cost_per_crate).toFixed(2)}{" "}
                  <Text style={styles.costUnit}>per crate</Text>
                </Text>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    accessibilityLabel="Remove one crate"
                    disabled={disabled || quantity <= 1}
                    style={styles.stepButton}
                    onPress={() =>
                      setQuantities((current) => ({
                        ...current,
                        [truck.id]: quantity - 1,
                      }))
                    }
                  >
                    <Text style={styles.stepText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.quantity}>{quantity} crates</Text>
                  <TouchableOpacity
                    accessibilityLabel="Add one crate"
                    disabled={disabled || quantity >= truck.available_crates}
                    style={styles.stepButton}
                    onPress={() =>
                      setQuantities((current) => ({
                        ...current,
                        [truck.id]: quantity + 1,
                      }))
                    }
                  >
                    <Text style={styles.stepText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={disabled || quantity < 1}
                style={[
                  styles.bookButton,
                  (disabled || quantity < 1) && styles.disabled,
                ]}
                onPress={() => onBook(truck, quantity)}
              >
                <Text style={styles.bookButtonTitle}>Review booking</Text>
                <Text style={styles.bookButtonCost}>
                  ₹{totalCost.toFixed(2)} total
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
      <Text style={styles.receiptNote}>
        Wait for a booking number before travelling. Prices are estimates only.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: "#eaf2f8",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  truckIcon: { color: "#38719a", fontWeight: "900", fontSize: 17 },
  headingCopy: { flex: 1 },
  header: { fontSize: 15, fontWeight: "800", color: "#1d3328" },
  caption: { color: "#46594c", fontSize: 14, marginTop: 2 },
  slot: {
    paddingTop: 12,
    paddingBottom: 13,
    borderTopWidth: 1,
    borderColor: "#eff1ec",
  },
  slotHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  destinationCopy: { flex: 1 },
  destination: { fontWeight: "800", fontSize: 14, color: "#263c30" },
  departure: { fontSize: 14, color: "#46594c", marginTop: 3 },
  capacityLabel: { flexDirection: "row", alignItems: "baseline", gap: 2 },
  capacityStrong: { fontSize: 14, fontWeight: "900", color: "#177b52" },
  capacityLight: { fontSize: 14, color: "#46594c" },
  progressTrack: {
    height: 5,
    borderRadius: 4,
    backgroundColor: "#eff2ed",
    overflow: "hidden",
    marginTop: 10,
  },
  progressFill: { height: "100%", backgroundColor: "#7fb68a", borderRadius: 4 },
  bookingRow: {
    flexWrap: "wrap",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
    gap: 8,
  },
  cost: { fontWeight: "800", color: "#2b4235", fontSize: 12 },
  costUnit: { fontWeight: "500", fontSize: 14, color: "#46594c" },
  stepper: { flexDirection: "row", alignItems: "center", marginTop: 5, gap: 8 },
  stepButton: {
    width: 42,
    height: 42,
    borderRadius: 7,
    backgroundColor: "#f0f4ee",
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: {
    color: "#486451",
    fontWeight: "800",
    fontSize: 16,
    lineHeight: 19,
  },
  quantity: { color: "#59685e", fontSize: 14, fontWeight: "700" },
  bookButton: {
    minWidth: 120,
    borderRadius: 9,
    backgroundColor: "#177b52",
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  bookButtonTitle: { color: "white", fontWeight: "800", fontSize: 14 },
  bookButtonCost: { color: "#d4ebd8", fontSize: 14, marginTop: 2 },
  disabled: { opacity: 0.5 },
  empty: {
    paddingVertical: 16,
    color: "#46594c",
    fontSize: 14,
    textAlign: "center",
  },
  receiptNote: { color: "#46594c", fontSize: 14, marginTop: 2 },
});

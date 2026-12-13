import React, { useState } from "react";
import {
  Platform,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import type { TruckSlot } from "./TransportMFE";

const fleet = [
  ["Tata Ace Gold", "Arun Menon", "+91 00000 01421"],
  ["Mahindra Bolero Pickup", "Meera Nair", "+91 00000 02632"],
  ["Ashok Leyland Dost", "Ravi Kumar", "+91 00000 03743"],
];

export function TruckDetails({ id }: { id: number }) {
  const [truck, owner, phone] = fleet[id % fleet.length];
  return (
    <View style={s.details}>
      <Text style={s.bold}>{truck}</Text>
      <Text style={s.text}>Owner · {owner}</Text>
      <Text selectable style={s.text}>
        Phone · {phone}
      </Text>
    </View>
  );
}

type Method = "Cash on hand" | "UPI";
type Receipt = { id: number; total_cost: string | number };
export type Selection = { truck: TruckSlot; count: number; crop: string };

function UpiApps() {
  const [hint, setHint] = useState("");
  async function open(url: string) {
    setHint("If no app opens, launch your UPI app manually on your phone.");
    try {
      if (Platform.OS === "web") window.location.assign(url);
      else await Linking.openURL(url);
    } catch {
      setHint("Couldn’t open that app. Try another installed UPI app.");
    }
  }
  return (
    <View style={s.details}>
      <Text style={s.bold}>Open a UPI app</Text>
      <Text style={s.text}>
        Choose an installed app on your phone. No money will be sent from this
        page.
      </Text>
      <View style={s.row}>
        {Object.entries({
          "Google Pay": "gpay://",
          PhonePe: "phonepe://",
          Paytm: "paytmmp://",
          "Other UPI apps": "upi://pay",
        }).map(([name, url]) => (
          <TouchableOpacity
            key={name}
            accessibilityRole="button"
            style={s.app}
            onPress={() => void open(url)}
          >
            <Text style={s.bold}>{name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {!!hint && (
        <Text accessibilityLiveRegion="polite" style={s.text}>
          {hint}
        </Text>
      )}
    </View>
  );
}

export function TruckCheckout({
  selection,
  onConfirm,
  onClose,
  onDone,
  disabled,
  busy,
  error,
}: {
  selection: Selection;
  onConfirm: () => Promise<Receipt | undefined>;
  onClose: () => void;
  onDone: () => void;
  disabled: boolean;
  busy: boolean;
  error: string;
}) {
  const { truck, count, crop } = selection;
  const [method, setMethod] = useState<Method>();
  const [receipt, setReceipt] = useState<Receipt>();
  const total = Number(
    receipt?.total_cost ?? count * Number(truck.cost_per_crate),
  ).toFixed(2);
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        if (!busy && !receipt) onClose();
      }}
    >
      <ScrollView
        style={{ backgroundColor: "#f3f7f2" }}
        contentContainerStyle={s.page}
      >
        {!receipt && (
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={onClose}
            style={{ paddingVertical: 12 }}
          >
            <Text style={s.bold}>← Back to trucks</Text>
          </TouchableOpacity>
        )}
        <Text accessibilityRole="header" style={s.title}>
          {receipt ? "✓ Truck booked" : "Confirm booking"}
        </Text>
        {receipt && (
          <Text style={s.bold}>
            Booking #{receipt.id} · {method}
          </Text>
        )}
        <View style={s.card}>
          <Text style={s.bold}>
            {truck.pickup} → {truck.destination_market}
          </Text>
          <Text style={s.text}>{truck.departure_time}</Text>
          <Text style={s.text}>
            {crop} · {count} {count === 1 ? "crate" : "crates"} × ₹
            {Number(truck.cost_per_crate).toFixed(2)}
          </Text>
          <Text style={s.title}>₹{total}</Text>
          {receipt && <TruckDetails id={truck.id} />}
        </View>
        {receipt ? (
          method === "UPI" ? (
            <>
              <Text style={s.bold}>UPI payment pending · ₹{total}</Text>
              <UpiApps />
            </>
          ) : (
            <Text style={s.bold}>Pay ₹{total} in cash at pickup.</Text>
          )
        ) : (
          <>
            <Text style={s.bold}>How would you like to pay?</Text>
            {(["Cash on hand", "UPI"] as const).map((option) => (
              <TouchableOpacity
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked: method === option }}
                disabled={busy}
                onPress={() => setMethod(option)}
                style={[s.card, method === option && s.selected]}
              >
                <Text style={s.bold}>
                  {method === option ? "◉" : "○"} <Text>{option}</Text>
                </Text>
                <Text style={s.text}>
                  {option === "UPI"
                    ? "Choose a UPI app after booking."
                    : "Pay the truck owner at pickup."}
                </Text>
              </TouchableOpacity>
            ))}
            {!!error && (
              <Text
                accessibilityLiveRegion="polite"
                style={{ color: "#922e22" }}
              >
                {error}
              </Text>
            )}
            <TouchableOpacity
              accessibilityRole="button"
              disabled={!method || disabled}
              style={[s.confirm, (!method || disabled) && { opacity: 0.5 }]}
              onPress={async () => setReceipt(await onConfirm())}
            >
              <Text style={{ color: "white", fontWeight: "800" }}>
                {busy
                  ? "Booking…"
                  : method === "UPI"
                    ? "Book and continue to UPI"
                    : "Confirm booking"}
              </Text>
            </TouchableOpacity>
          </>
        )}
        {receipt && (
          <TouchableOpacity
            accessibilityRole="button"
            style={s.confirm}
            onPress={onDone}
          >
            <Text style={{ color: "white", fontWeight: "800" }}>
              Go back to home
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: {
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    padding: 20,
    paddingVertical: 42,
    gap: 14,
  },
  title: { fontSize: 25, fontWeight: "800", color: "#163e2f" },
  text: { fontSize: 15, lineHeight: 22, color: "#46594c" },
  bold: { fontSize: 16, fontWeight: "700", color: "#155138" },
  card: {
    backgroundColor: "white",
    padding: 18,
    borderWidth: 1,
    borderColor: "#dce5dc",
    borderRadius: 16,
    gap: 7,
  },
  details: {
    gap: 6,
    paddingTop: 12,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#dce5dc",
  },
  selected: { borderColor: "#177b52", backgroundColor: "#e4f4e9" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  app: { padding: 12, borderRadius: 10, backgroundColor: "white" },
  confirm: {
    backgroundColor: "#177b52",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
  },
});

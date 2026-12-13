import { TruckCheckout, TruckDetails, type Selection } from "../mfes/mfe-transport/TruckCheckout";
import Constants from "expo-constants";
import React, { useCallback, useEffect, useState } from "react";
import {
  Platform,
  Switch,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { crops } from "../mfes/mfe-prices/markets";
import { PricesMFE, type MandiPrice } from "../mfes/mfe-prices/PricesMFE";
import {
  WeatherMFE,
  type WeatherData,
  type RegionalAlert,
} from "../mfes/mfe-weather/WeatherMFE";
import {
  TransportMFE,
  type TruckSlot,
} from "../mfes/mfe-transport/TransportMFE";

import { Picker } from "@react-native-picker/picker";
import districts from "./districts.json";

// Official entries adapted from india-regions 0.1.2 (Kerala spelling retained).
// TheMapsDaily https://themapsdaily.com • https://creativecommons.org/licenses/by/4.0/
const byState = new Map(Object.entries(districts));
const states = Array.from(byState.keys());

function getBffUrl() {
  const configured = process.env.EXPO_PUBLIC_BFF_URL;
  if (configured && Platform.OS === "web" && configured.startsWith("/"))
    return window.location.origin + configured;
  if (configured) return configured;
  if (__DEV__ && process.env.EXPO_PUBLIC_DEMO_PROXY === "1") {
    if (Platform.OS === "web") return window.location.origin + "/demo-api";
    const host = Constants.expoConfig?.hostUri;
    if (host) {
      const scheme = host.split(":")[0].endsWith(".exp.direct") ? "https" : "http";
      return scheme + "://" + host + "/demo-api";
    }
  }
  if (
    typeof window !== "undefined" &&
    window.location?.hostname?.endsWith(".app.github.dev")
  ) {
    const bffHost = window.location.hostname.replace(
      /-\d+\.app\.github\.dev$/,
      "-4000.app.github.dev",
    );
    return `${window.location.protocol}//${bffHost}`;
  }
  return "http://localhost:4000";
}

const BFF_URL = getBffUrl();
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Secure from "expo-secure-store";
import * as Location from "expo-location";
const storage =
  Platform.OS === "web"
    ? {
        get: async () => localStorage.getItem("session"),
        save: async (t: string) =>
          t
            ? localStorage.setItem("session", t)
            : localStorage.removeItem("session"),
      }
    : {
        get: () => Secure.getItemAsync("session"),
        save: (t: string) =>
          t
            ? Secure.setItemAsync("session", t)
            : Secure.deleteItemAsync("session"),
      };
const tabs = ["Markets", "Weather", "Trucks", "Alerts", "Profile"];
type Fields = Record<string, string>;
type Dashboard = {
  prices: MandiPrice[];
  trucks: TruckSlot[];
  generatedAt: string;
  crop: string;
  weather: WeatherData | null;
  regional_alerts: RegionalAlert[];
};
function Button({
  label,
  run,
  light = false,
  disabled = false,
}: {
  label: string;
  run: () => void;
  light?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={run}
      style={[
        s.button,
        light && { backgroundColor: "#e3f1e8" },
        disabled && { opacity: 0.5 },
      ]}
    >
      <Text
        style={{
          fontWeight: "700",
          color: light ? "#155138" : "white",
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}
function Form({
  fields,
  save,
  label,
  initial = {},
  placeholders = {},
  requireLocation = false,
  extra,
  busy,
}: {
  fields: Fields;
  save: (v: Fields) => void;
  label: string;
  initial?: Fields;
  placeholders?: Fields;
  requireLocation?: boolean;
  extra?: (v: Fields, set: React.Dispatch<React.SetStateAction<Fields>>) => React.ReactNode;
  busy: boolean;
}) {
  const [v, set] = useState(initial);
  const choices = byState.get(v.state) ?? [];
  const incompleteLocation =
    fields.state &&
    (requireLocation || v.state || v.district) &&
    !choices.includes(v.district);
  return (
    <View style={s.card}>
      {Object.entries(fields).map(([key, name]) => (
        <View key={key}>
          <Text style={s.label}>{name}</Text>
          {key === "state" || key === "district" ? (
            <Picker<string>
              accessibilityLabel={name}
              style={s.input}
              enabled={!busy && (key === "state" || choices.length > 0)}
              selectedValue={v[key] || ""}
              onValueChange={(value) => {
                if (value !== v[key]) {
                  set(
                    key === "state"
                      ? { ...v, state: value, district: "" }
                      : { ...v, district: value },
                  );
                }
              }}
            >
              <Picker.Item
                label={
                  key === "state"
                    ? "Select state or union territory"
                    : "Select district"
                }
                value=""
              />
              {(key === "state" ? states : choices).map((item) => (
                <Picker.Item key={item} label={item} value={item} />
              ))}
            </Picker>
          ) : (
            <TextInput
              style={s.input}
              accessibilityLabel={name}
              placeholder={placeholders[key]}
              placeholderTextColor="#68786F"
              autoCapitalize="none"
              keyboardType={
                key === "phone"
                  ? "phone-pad"
                  : key === "code"
                    ? "number-pad"
                    : "default"
              }
              autoComplete={
                key === "phone"
                  ? "tel-national"
                  : key === "code"
                    ? "one-time-code"
                    : undefined
              }
              editable={!busy}
              value={v[key] || ""}
              onChangeText={(value) => set({ ...v, [key]: value })}
            />
          )}
        </View>
      ))}
      {extra?.(v, set)}
      <Button
        disabled={busy || !!incompleteLocation}
        label={busy ? "Working…" : label}
        run={() => save(v)}
      />
    </View>
  );
}
async function api(path: string, token: string, body?: unknown, key?: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(BFF_URL + path, {
      signal: controller.signal,
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(Error(data.error || "Try again"), {
        status: response.status,
      });
    return { ...data, cache: response.headers.get("X-Cache") };
  } finally {
    clearTimeout(timer);
  }
}
export default function FarmerDashboardShell() {
  const [token, setToken] = useState(""),
    [tab, setTab] = useState(0),
    [crop, setCrop] = useState("Tomato");
  const [busy, setBusy] = useState(false),
    [msg, message] = useState(""),
    [online, setOnline] = useState(false),
    [live, setLive] = useState(false);
  const [me, setMe] = useState<any>(),
    [data, setData] = useState<Dashboard>(),
    [cache, setCache] = useState("");
  const [requesting, requestSlot] = useState(false);
  const [query, setQuery] = useState(""),
    [show, setShow] = useState(false);
  const [locationStatus, setLocationStatus] = useState<
    "ask" | "loading" | "ready" | "skip" | "error"
  >("ask");
  const [gpsNote, setGpsNote] = useState("");
  const [locating, setLocating] = useState(false);
  const [device, setDevice] = useState<number[]>([]);
  const gpsRequest = React.useRef(0);
  async function locate() {
    const request = ++gpsRequest.current;
    setLocationStatus("loading");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw Error();
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      if (request !== gpsRequest.current) return;
      setDevice([coords.latitude, coords.longitude]);
      setLocationStatus("ready");
    } catch {
      if (request === gpsRequest.current) setLocationStatus("error");
    }
  }
  function chooseCrop(value: string) {
    const name = value.trim();
    if (!name || name.length > 50)
      return message("Enter a crop name of up to 50 characters.");
    const matches = crops.filter((c) =>
      c.toLowerCase().includes(name.toLowerCase()),
    );
    const selected =
      matches.find((c) => c.toLowerCase() === name.toLowerCase()) ??
      (matches.length === 1 ? matches[0] : name);
    message("");
    setQuery("");
    setCrop(selected);
  }
  const acks = React.useRef(new Set<string>());
  const version = React.useRef(0),
    pending = React.useRef<Fields>({});
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [checkout, setCheckout] = useState<Selection>();
  const [showBookings, setShowBookings] = useState(false);
  const finishCheckout = useCallback(() => {
    setCheckout(undefined);
    setShowBookings(false);
    setTab(0);
    message("");
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const reset = () => {
    setShowBookings(false);
    setCheckout(undefined);
    version.current++;
    gpsRequest.current++;
    setDevice([]);
    setLocationStatus("ask");
    setMe(undefined);
    setData(undefined);
    setCache("");
    setLive(false);
    setToken("");
    setReturning(true);
    setTab(0);
    setOnline(false);
    setShow(false);
    setQuery("");
    setCrop("Tomato");
    requestSlot(false);
    pending.current = {};
    void storage.save("");
  };
  useEffect(() => {
    const syncSession = (event: StorageEvent) => {
      if (event.key === "session" || event.key === null)
        window.location.reload();
    };
    if (Platform.OS === "web") window.addEventListener("storage", syncSession);
    void storage
      .get()
      .then((t) => setToken(t || ""))
      .catch(() => message("Could not restore your session."))
      .finally(() => setRestoring(false));
    return () => {
      if (Platform.OS === "web")
        window.removeEventListener("storage", syncSession);
    };
  }, []);
  const [checkedAt, setCheckedAt] = useState<number>();
  const refresh = useCallback(async () => {
    if (!token) return;
    const n = ++version.current;
    const key = "rates-v5-" + token.slice(0, 16) + "-" + crop;
    try {
      const [user, rates] = await Promise.all([
        api("/me", token),
        api("/api/bff/dashboard?crop=" + encodeURIComponent(crop), token),
      ]);
      if (version.current !== n) return;
      const snapshot = rates;
      setMe(user);
      setData(snapshot);
      setCheckedAt(Date.now());
      setCache(rates.cache);
      setOnline(true);
      const fresh = user.notices.filter((a: any) => !acks.current.has(a.id));
      if (fresh.length)
        void api("/ack", token, { ids: fresh.map((a: any) => a.id) })
          .then(() => fresh.forEach((a: any) => acks.current.add(a.id)))
          .catch(() => {});
      await AsyncStorage.setItem(
        key,
        JSON.stringify({ ...snapshot, trucks: [] }),
      ).catch(() => {});
    } catch (e: any) {
      if (n !== version.current) return;
      if (e.status === 401) {
        reset();
        message("Please sign in again");
        return;
      }
      setOnline(false);
      const saved = await AsyncStorage.getItem(key).catch(() => null);
      if (n === version.current) {
        setCache("Offline copy");
        setData(saved ? JSON.parse(saved) : undefined);
      }
    }
  }, [token, crop]);
  useEffect(() => {
    if (!token) return;
    void refresh();
    const timer = setInterval(refresh, 30000);
    let closed = false,
      ws: WebSocket | undefined,
      timeout: ReturnType<typeof setTimeout>;
    function connect() {
      ws = new WebSocket(BFF_URL.replace(/^http/, "ws"));
      ws.onopen = () => {
        if (!closed) {
          setLive(true);
          void refresh();
        }
      };
      ws.onmessage = () => {
        if (!closed) void refresh();
      };
      ws.onclose = () => {
        if (!closed) {
          setLive(false);
          timeout = setTimeout(connect, 4000);
        }
      };
    }
    if (!BFF_URL.endsWith("/demo-api")) connect();
    return () => {
      closed = true;
      version.current++;
      clearInterval(timer);
      clearTimeout(timeout);
      ws?.close();
    };
  }, [refresh]);
  async function act(path: string, v: Fields = {}, key?: string) {
    if (busy) return;
    setBusy(true);
    message("");
    try {
      const r = await api(path, token, v, key);
      if (r.token) {
        await storage.save(r.token);
        setToken(r.token);
        setReturning(true);
        setDraft({});
        setDetails(undefined);
        setSeconds(0);
      } else if (path === "/logout") {
        reset();
      } else {
        if (key) delete pending.current[JSON.stringify(v)];
        if (path === "/profile") setGpsNote("");
        message(
          r.receipt
            ? "Booking confirmed · #" + r.receipt.id
            : path === "/cancel"
              ? "Booking cancelled"
              : path === "/api/bff/simulate-event"
                ? ""
                : "Saved",
        );
        requestSlot(false);
        setShow(false);
        await refresh();
        return r.receipt;
      }
    } catch (e: any) {
      message(
        e.status
          ? e.message
          : "Connection lost. Check history before retrying.",
      );
      if (path === "/logout" && e.status === 401) reset();
      if (!e.status) {
        setOnline(false);
        if (path === "/logout") {
          reset();
          message(
            "Signed out on this device. Could not revoke the server session.",
          );
        }
      }
    } finally {
      setBusy(false);
      scroll.current?.scrollTo({ y: 0 });
    }
  }
  const user = me?.user,
    p = user?.profile || {};
  const position = device.length
    ? device
    : p.lat && p.lon
      ? [+p.lat, +p.lon]
      : [];
  const identity = {
    name: "Name",
    state: "State",
    district: "District",
    village: "Village / City",
  };
  const feedback = msg ? (
    <Text accessibilityLiveRegion="polite" style={s.notice}>
      {msg}
    </Text>
  ) : null;
  const [returning, setReturning] = useState(false);
  const [smsSent, setSmsSent] = useState(false);
  const [details, setDetails] = useState<Fields>();
  const [draft, setDraft] = useState<Fields>({});
  const [seconds, setSeconds] = useState(0);
  const [restoring, setRestoring] = useState(true);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function sendCode(values: Fields) {
    if (busy) return;
    const phone =
      values.phone?.replace(/[ ()-]/g, "").replace(/^\+91/, "") || "";
    if (!/^[6-9]\d{9}$/.test(phone)) {
      message("Enter a 10-digit Indian mobile number.");
      return;
    }
    if (!returning && (!values.name?.trim() || !values.village?.trim())) {
      message("Enter your name and village or city.");
      return;
    }
    setBusy(true);
    message("");
    try {
      const result = await api("/otp/send", "", { phone });
      setSmsSent(!!result.sent);
      setDetails({ ...values, phone });
      setSeconds(result.sent ? 60 : 0);
    } catch (e: any) {
      message(e.status ? e.message : "Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }
  if (restoring)
    return (
      <View style={s.page}>
        <Text style={s.notice}>Opening CropCircle…</Text>
      </View>
    );
  if (!token)
    return (
      <ScrollView
        style={s.page}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.content, { maxWidth: 480, paddingTop: 48 }]}
      >
        <Text style={s.title}>🌿 CropCircle</Text>
        {!details && (
          <Text style={s.muted}>
            {returning
              ? "Sign in with your registered mobile number."
              : "Enter your details to get started."}
          </Text>
        )}
        {feedback}
        {details ? (
          <>
            <Form
              key="verify"
              busy={busy}
              fields={{ code: "OTP" }}
              label="Verify OTP"
              save={({ code }) =>
                code?.trim()
                  ? act("/otp/verify", { ...details, code })
                  : message("Enter your OTP.")
              }
            />
            <Button
              light
              disabled={busy || seconds > 0}
              label={
                !smsSent
                  ? "Get new OTP"
                  : seconds
                    ? "Resend OTP in " + seconds + "s"
                    : "Resend OTP"
              }
              run={() => sendCode(details)}
            />
            <Button
              light
              disabled={busy}
              label="Edit details"
              run={() => {
                setDraft(details);
                setDetails(undefined);
                message("");
              }}
            />
          </>
        ) : (
          <>
            <Form
              key={String(returning)}
              requireLocation={!returning}
              busy={busy}
              initial={draft}
              fields={{
                ...(returning ? {} : identity),
                phone: "Mobile number (+91)",
              }}
              label="Get OTP"
              save={sendCode}
            />
            <Button
              light
              disabled={busy}
              label={returning ? "New farmer" : "Already registered? Sign in"}
              run={() => {
                setReturning(!returning);
                setDraft({});
                message("");
              }}
            />
          </>
        )}
      </ScrollView>
    );
  const disabled = busy || !online;
  const scheduleProps = {
    placeholders: { date: "YYYY-MM-DD", time: "HH:mm" },
    initial: { period: "AM" },
    extra: (values: Fields, setValues: (values: Fields) => void) => (
      <Picker<string>
        accessibilityLabel="AM or PM"
        style={s.input}
        enabled={!disabled}
        selectedValue={values.period}
        onValueChange={(period) => setValues({ ...values, period })}
      >
        <Picker.Item label="AM" value="AM" />
        <Picker.Item label="PM" value="PM" />
      </Picker>
    ),
  };
  function saveSchedule(
    path: "/requests" | "/slots",
    { date, time, period, ...fields }: Fields,
  ) {
    if (path === "/requests" && !fields.crop?.trim())
      return message("Enter the harvest crop.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      return message("Enter the date as YYYY-MM-DD.");
    const match = /^(0?[1-9]|1[0-2]):([0-5]\d)$/.exec(time);
    if (!match)
      return message("Enter a time from 01:00 to 12:59 and choose AM or PM.");
    const hour = (Number(match[1]) % 12) + (period === "PM" ? 12 : 0);
    act(path, {
      ...fields,
      time: `${date} ${String(hour).padStart(2, "0")}:${match[2]}`,
    });
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      ref={scroll}
      style={s.page}
      contentContainerStyle={s.content}
    >
      <View style={s.row}>
        <Text style={s.title}>🌿 CropCircle</Text>
        <Button light label="Refresh" run={refresh} />
      </View>
      <Text style={s.muted}>
        {user?.village || "Farm dashboard"} ·{" "}
        {online
          ? live
            ? "Connected"
            : "Polling"
          : cache
            ? "Offline · retrying"
            : "Connecting…"}{" "}
        {tab !== 1 && (
          <>
            {" "}
            · {cache} {data && new Date(data.generatedAt).toLocaleString()}
          </>
        )}
      </Text>
      <View style={s.row}>
        {tabs.map((name, i) => (
          <Button
            key={i}
            light={i !== tab}
            label={
              name +
              (name === "Alerts" && me?.notices.some((x: any) => !x.seen) ? " ●" : "")
            }
            run={() => {
              if (i !== tab) setGpsNote("");
              if (i === 1 && tab !== 1) void refresh();
              setShowBookings(false);
              setTab(i);
              message("");
              setShow(false);
            }}
          />
        ))}
      </View>
      {feedback}
      {!data && (
        <Text style={s.notice}>
          {cache
            ? "No saved data. Check your connection."
            : "Loading your dashboard…"}
        </Text>
      )}
      {tab === 0 && (
        <>
          {locationStatus === "ask" ? (
            <View style={s.card}>
              <Text style={s.heading}>Find markets near you?</Text>
              <Text style={s.muted}>
                Allow location access to sort markets by distance and filter by
                radius. Your current location stays on this device.
              </Text>
              <View style={s.row}>
                <Button label="Use my location" run={locate} />
                <Button
                  light
                  label="Not now"
                  run={() => setLocationStatus("skip")}
                />
              </View>
            </View>
          ) : (
            <View style={s.row}>
              <Text style={[s.muted, { flex: 1 }]}>
                {locationStatus === "loading"
                  ? "Finding your location…"
                  : (locationStatus === "error"
                      ? "Location unavailable. Check permissions. "
                      : "") +
                    (device.length
                      ? "Distances from your current location"
                      : position.length
                        ? "Distances from your saved farm"
                        : "Use GPS for distances from your current location")}
              </Text>
              <Button
                light
                disabled={locationStatus === "loading"}
                label={device.length ? "Update location" : "Use my location"}
                run={locate}
              />
            </View>
          )}
          <View style={s.row}>
            <TextInput
              accessibilityLabel="Search crop"
              style={[s.input, { flex: 1 }]}
              placeholder="Search crop"
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              onSubmitEditing={() => chooseCrop(query)}
            />
            <Button label="Find" run={() => chooseCrop(query)} />
          </View>
          {!!query.trim() && (
            <View style={s.row}>
              {crops
                .filter((c) =>
                  c.toLowerCase().includes(query.trim().toLowerCase()),
                )
                .slice(0, 6)
                .map((c) => (
                  <Button key={c} light label={c} run={() => chooseCrop(c)} />
                ))}
            </View>
          )}
          {data && data.crop !== crop && (
            <Text style={s.muted}>Getting prices for {crop}…</Text>
          )}
          {data && (
            <View style={data.crop !== crop && { display: "none" }}>
              <PricesMFE
                prices={data.prices}
                crop={data.crop}
                onCropChange={chooseCrop}
                timestamp={data.generatedAt}
                village={user?.village || ""}
                district={p.district || ""}
                position={position}
              />
            </View>
          )}
        </>
      )}
      {tab === 1 && data && (
        <>
          <Text style={s.muted}>
            {data.weather?.place || [user?.village, p.district, p.state].filter(Boolean).join(", ")}
          </Text>
          <WeatherMFE
            weather={data.weather}
            checkedAt={checkedAt}
            alerts={data.regional_alerts}
            online={online}
          />
        </>
      )}
      {tab === 2 && (
        <>
          <Text style={s.heading}>Harvest load · {crop}</Text>
          <Text>
            Choose the crop in Markets. One crate holds 20 kg. Review the fare and choose cash or UPI before booking.
          </Text>
          <Button
            light
            label={requesting ? "Close request" : "Request a pickup"}
            run={() => requestSlot(!requesting)}
          />
          {requesting && (
            <Form
              busy={disabled}
              fields={{
                crop: "Harvest crop",
                crates: "Crates (20 kg each)",
                pickup: "Pickup village (visible to all farmers)",
                market: "Destination market",
                date: "Harvest pickup date",
                time: "Harvest pickup time (IST)",
              }}
              {...scheduleProps}
              label="Post request"
              save={(values) => saveSchedule("/requests", values)}
            />
          )}
          {me?.requests?.map((r: any) => (
            <View style={s.card} key={r.id}>
              <Text style={s.label}>
                Pickup wanted · {r.crop} × {r.crates}
              </Text>
              <Text>
                {r.pickup} → {r.market} · {r.departure} IST
              </Text>
              {r.mine ? (
                <Button
                  light
                  disabled={disabled}
                  label="Close request"
                  run={() => act("/requests/close", { id: r.id })}
                />
              ) : (
                <Text>
                  Offer a matching truck below. Farmers confirm their own
                  crates.
                </Text>
              )}
            </View>
          ))}
          <Button
            light
            label={show ? "Close form" : "Offer a truck"}
            run={() => setShow(!show)}
          />
          {show && (
            <Form
              busy={disabled}
              fields={{
                vehicle: "Vehicle name",
                capacity: "Capacity in crates",
                pickup: "Pickup point",
                market: "Destination market",
                cost: "₹ per crate",
                date: "Departure date",
                time: "Departure time (IST)",
              }}
              {...scheduleProps}
              label="Publish slot"
              save={(values) => saveSchedule("/slots", values)}
            />
          )}
          {data && (
            <TransportMFE
              trucks={data.trucks}
              disabled={disabled}
              onBook={(truck, count) => {
                message("");
                setCheckout({ truck, count, crop });
              }}
            />
          )}
          {checkout && (
            <TruckCheckout
              selection={checkout}
              onDone={finishCheckout}
              disabled={disabled}
              busy={busy}
              error={msg}
              onClose={() => {
                setCheckout(undefined);
                message("");
              }}
              onConfirm={() => {
                const v = {
                  truckSlotId: String(checkout.truck.id),
                  crates: String(checkout.count),
                  crop: checkout.crop,
                };
                const key = (pending.current[JSON.stringify(v)] ??=
                  Date.now() + "-" + Math.random());
                return act("/api/bff/bookings", v, key);
              }}
            />
          )}
          <Button
            light
            label={showBookings ? "Hide bookings" : "Your bookings"}
            run={() => setShowBookings(open => !open)}
          />
          {showBookings && !me?.bookings.length && <Text>No bookings yet</Text>}
          {showBookings && me?.bookings.map((b: any) => (
            <View style={s.card} key={b.id}>
              <Text style={s.label}>
                #{b.id} · {b.crop} · {b.crates_booked} crates · ₹{b.total_cost}
              </Text>
              <Text>
                {b.pickup} → {b.destination_market} · {b.departure_time}
              </Text>
              {!b.cancelled && <TruckDetails id={b.truck_slot_id} />}
              {b.cancelled ? (
                <Text>Cancelled</Text>
              ) : b.leaves && Date.parse(b.leaves) <= Date.now() ? (
                <Text>Departed</Text>
              ) : (
                <Button
                  light
                  disabled={disabled}
                  label="Cancel booking"
                  run={() => act("/cancel", { id: b.id })}
                />
              )}
            </View>
          ))}
          {!!me?.manifest.length && (
            <Text style={s.heading}>Loads on your trucks</Text>
          )}
          {me?.manifest.map((b: any) => (
            <Text key={b.id}>
              {b.vehicle} · {b.departure_time} · {b.crop} × {b.crates_booked}
            </Text>
          ))}
        </>
      )}
      {tab === 3 && (
        <>
          <Text style={s.heading}>In-app notifications</Text>
          {!me?.notices.length && <Text>No alerts yet</Text>}
          {me?.notices.map((a: any) => (
            <View key={a.id} style={s.card}>
              <Text style={s.label}>{a.message}</Text>
              <Text>{new Date(a.created_at).toLocaleString()}</Text>
              {!a.seen && (
                <Button
                  disabled={disabled}
                  light
                  label="Mark read"
                  run={() => act("/read", { id: a.id })}
                />
              )}
            </View>
          ))}
        </>
      )}
      {tab === 4 && (
        <>
          <Text style={s.muted}>Weather data and location search by Open-Meteo</Text>
          <Button label="Sign out" run={() => act("/logout")} disabled={busy} />
          {user && (
            <Form
              busy={disabled || locating}
              fields={{
                ...identity,
                crop: "Primary crop",
                pin: "PIN code",
                farm: "Farm details",
                markets: "Preferred markets",
              }}
              initial={{
                ...p,
                name: user.name,
                village: user.village,
                crop: user.primary_crop,
              }}
              save={(v) => act("/profile", v)}
              label="Save profile"
              extra={(v, set) => (
                <>
                  <Text style={s.heading}>Farm location</Text>
                  <Text style={s.muted} accessibilityLiveRegion="polite">
                    {gpsNote || (v.lat && v.lon
                      ? "Location saved. Use GPS at your farm to update it."
                      : "Use GPS at your farm, then save your profile for local forecasts.")}
                  </Text>
                  <Button
                    light
                    disabled={disabled || locating}
                    label={locating ? "Finding location…" : "Use GPS"}
                    run={async () => {
                      setLocating(true);
                      setGpsNote("");
                      try {
                        const permission = await Location.requestForegroundPermissionsAsync();
                        if (!permission.granted) {
                          setGpsNote("Allow location access in your browser or device settings, then try again.");
                          return;
                        }
                        const { coords } = await Location.getCurrentPositionAsync({
                          accuracy: Location.Accuracy.High,
                        });
                        set((current) => ({
                          ...current,
                          lat: String(coords.latitude),
                          lon: String(coords.longitude),
                        }));
                        setGpsNote("Location found. Select Save profile to store it.");
                      } catch {
                        setGpsNote("Location unavailable. Check location services and try again.");
                      } finally {
                        setLocating(false);
                      }
                    }}
                  />
                  <Text style={s.heading}>Notifications</Text>
                  {Object.entries({
                    weather: "Weather",
                    prices: "Price of crop",
                    transport: "Transport",
                  }).map(([key, label]) => (
                    <View key={key} style={s.row}>
                      <Text style={s.label}>{label}</Text>
                      <Switch
                        accessibilityLabel={label + " notifications"}
                        disabled={disabled}
                        trackColor={{ false: "#9ca9a0", true: "#166140" }}
                        value={v[key] !== "off"}
                        onValueChange={(enabled) =>
                          set((current) => ({ ...current, [key]: enabled ? "on" : "off" }))
                        }
                      />
                    </View>
                  ))}
                </>
              )}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f1f8e9" },
  content: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 760,
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 100,
    gap: 14,
  },
  title: { fontWeight: "900", fontSize: 26, color: "#194c31" },
  heading: { fontWeight: "800", fontSize: 20, color: "#214932" },
  label: { fontWeight: "700", fontSize: 15, color: "#234630", marginBottom: 6 },
  muted: { color: "#455d50", lineHeight: 22 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 7,
    justifyContent: "space-between",
  },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#a7c4ae",
    padding: 12,
    backgroundColor: "white",
    fontSize: 16,
  },
  button: {
    minHeight: 46,
    justifyContent: "center",
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#166140",
  },
  card: { gap: 14, backgroundColor: "white", padding: 18, borderRadius: 16 },
  notice: {
    backgroundColor: "#fff3d2",
    color: "#704119",
    padding: 14,
    borderRadius: 12,
  },
});

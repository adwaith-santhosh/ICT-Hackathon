import { weatherLocation } from "./weatherLocation";
import { sprayForecast } from "./sprayWeather";
import { mobile, verifySms, smsConfig } from "./phone";
import { boardMarketRates } from "./adapters/marketRateAdapter";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { Pool } from "pg";
import { MongoClient } from "mongodb";
import pino from "pino";
import client from "prom-client";
import { cacheMiddleware, invalidateCache } from "./cache";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  maxPayload: 1024,
  verifyClient: ({ origin }: { origin: string }) =>
    !origin || origins.includes(origin),
});
const pgPool = new Pool({ connectionString: process.env.DATABASE_URL });
const marketRates = boardMarketRates(pgPool);
const mongoClient = new MongoClient(
  process.env.MONGO_URL || "mongodb://localhost:27017/mandi_nosql",
);

const register = new client.Registry();
client.collectDefaultMetrics({ register });
const httpRequestCounter = new client.Counter({
  name: "bff_http_requests_total",
  help: "Total HTTP requests handled by BFF",
  labelNames: ["method", "route", "status"],
  registers: [register],
});
const websocketSendCounter = new client.Counter({
  name: "bff_websocket_send_attempts_total",
  help: "WebSocket message write outcomes for connected farmers or broadcasts with no clients",
  labelNames: ["event_type", "outcome"],
  registers: [register],
});

app.use((req, res, next) => {
  res.on("finish", () => {
    httpRequestCounter.inc({
      method: req.method,
      route: req.route?.path || "other",
      status: res.statusCode,
    });
  });
  next();
});

app.get("/metrics", async (_req, res) => {
  res.set("Content-Type", register.contentType);
  res.end(await register.metrics());
});

const asyncRoute =
  (
    handler: (
      req: Request,
      res: Response,
      next: NextFunction,
    ) => Promise<unknown>,
  ) =>
  (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };

function broadcastToClients(payload: {
  type?: string;
  [key: string]: unknown;
}) {
  const message = JSON.stringify(payload);
  const eventType = payload.type || "UNKNOWN";
  let openConnections = 0;
  wss.clients.forEach((ws) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    openConnections += 1;
    try {
      ws.send(message, (error?: Error) => {
        websocketSendCounter.inc({
          event_type: eventType,
          outcome: error ? "failed" : "sent",
        });
        if (error)
          logger.warn(
            { err: error, eventType },
            "WebSocket message could not be sent",
          );
      });
    } catch (error) {
      websocketSendCounter.inc({ event_type: eventType, outcome: "failed" });
      logger.warn(
        { err: error, eventType },
        "WebSocket message could not be queued",
      );
    }
  });
  if (openConnections === 0)
    websocketSendCounter.inc({ event_type: eventType, outcome: "no_clients" });
}

import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import { redis } from "./cache";
import { forecast } from "./providers";
const env = process.env,
  db = mongoClient.db(),
  sql = pgPool.query.bind(pgPool);
const events = new client.Counter({
  name: "mandi_operations_total",
  help: "Business and cache outcomes",
  labelNames: ["action"],
  registers: [register],
});
const latency = new client.Histogram({
  name: "mandi_seconds",
  help: "HTTP duration",
  registers: [register],
});
const health = new client.Gauge({
  name: "mandi_ready",
  help: "Service readiness",
  labelNames: ["service"],
  registers: [register],
});
const generated = new client.Gauge({
  name: "mandi_generated",
  help: "Persistent counts",
  labelNames: ["kind"],
  registers: [register],
});
const limits = new Map<string, number>();
setInterval(() => limits.clear(), 60000);
const origins = (
  env.ORIGINS || "http://localhost:8081,http://127.0.0.1:8081"
).split(",");
app.disable("x-powered-by");
app.use(cors({ origin: origins, exposedHeaders: ["X-Cache", "X-Request-ID"] }));
app.use((req, res, next) => {
  const id = randomUUID(),
    stop = latency.startTimer();
  res.set({
    "X-Request-ID": id,
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
  });
  res.on("finish", () => {
    stop();
    const route = req.route?.path || "other";
    logger.info({ id, route, status: res.statusCode });
    if (res.hasHeader("X-Cache"))
      events.inc({ action: String(res.getHeader("X-Cache")) });
    if (route === "/api/bff/bookings")
      events.inc({
        action: res.statusCode < 300 ? "booked" : "booking_failed",
      });
  });
  const auth = ["/login", "/register", "/otp/send", "/otp/verify"].includes(
    req.path.toLowerCase().replace(/\/$/, ""),
  );
  const key = req.ip + String(auth),
    count = (limits.get(key) || 0) + 1;
  limits.set(key, count);
  if (count > (auth ? 25 : 600)) {
    res.status(429).json({ error: "Try again in a minute" });
    return;
  }
  next();
});
app.use(express.json({ limit: "16kb" }));
const fail = (message: string, status = 400): never => {
  throw Object.assign(Error(message), { status, publicMessage: message });
};
function field(s: unknown, max = 100) {
  return typeof s === "string" && s.trim() && s.trim().length <= max
    ? s.trim()
    : fail("Check required text fields");
}
function amount(v: unknown, min = 0, max = 100000) {
  const n = Number(v);
  return ["string", "number"].includes(typeof v) &&
    /^\d+(\.\d{1,2})?$/.test(String(v)) &&
    n >= min &&
    n <= max
    ? n
    : fail("Check quantities and prices");
}
function integer(v: unknown, max = 2147483647) {
  const n = amount(v, 1, max);
  return Number.isInteger(n) ? n : fail("Whole numbers required");
}
const digest = (v: string) => createHash("sha256").update(v).digest("hex");
async function hash(password: string, salt = randomBytes(16).toString("hex")) {
  return (
    salt +
    "." +
    ((await promisify(scrypt)(password, salt, 64)) as Buffer).toString("hex")
  );
}
async function transaction(fn: (q: typeof sql) => Promise<unknown>) {
  const conn = await pgPool.connect();
  try {
    await conn.query("BEGIN");
    const result = await fn(conn.query.bind(conn));
    await conn.query("COMMIT");
    return result;
  } catch (e) {
    await conn.query("ROLLBACK");
    throw e;
  } finally {
    conn.release();
  }
}
app.get(
  ["/health", "/ready"],
  asyncRoute(async (_, res) => {
    await Promise.all([sql("select 1"), db.command({ ping: 1 })]);
    res.json({ status: "ok", cache: redis.status });
  }),
);
// Only enable on an isolated presentation server.
const presentationOtp =
  env.PRESENTATION_OTP === "true" && env.NODE_ENV !== "production";
const screenKey = (phone: string) => "otp:screen:" + digest(phone);

app.post(
  "/otp/send",
  asyncRoute(async (req, res) => {
    const phone = mobile(req.body?.phone);
    if (presentationOtp) {
      await redis.set(screenKey(phone), "pending", "EX", 300);
      res.json({ pending: true });
      return;
    }
    const config = await smsConfig();
    const key = "otp:send:" + digest(phone);
    if (!(await redis.set(key, "1", "EX", 60, "NX")))
      fail("Please wait a minute before requesting another OTP.", 429);
    await verifySms(phone, undefined, config);
    res.json({ sent: true });
  }),
);

app.post(
  "/otp/verify",
  asyncRoute(async (req, res) => {
    const b = req.body || {};
    const phone = mobile(b.phone);
    if (
      presentationOtp &&
      (typeof b.code !== "string" || !/^\d{6}$/.test(b.code))
    )
      fail("Enter exactly 6 digits.");
    const code = field(b.code, 10);
    if (!/^\d{4,10}$/.test(code)) fail("Enter your OTP.");
    const details =
      b.name === undefined
        ? null
        : {
            name: field(b.name),
            village: field(b.village),
            profile: { state: field(b.state), district: field(b.district) },
          };
    if (presentationOtp) {
      if (!(await redis.getdel(screenKey(phone)))) fail("Request a new OTP.");
    } else {
      await verifySms(phone, code);
    }
    const accountPhone = presentationOtp ? "screen:" + digest(phone) : phone;
    const token = randomBytes(32).toString("hex");
    await transaction(async (q) => {
      if (details) {
        await q(
          "insert into farmers(phone,name,village,primary_crop,profile) values($1,$2,$3,'Tomato',$4) on conflict(phone) do nothing",
          [accountPhone, details.name, details.village, details.profile],
        );
      }
      const result = await q(
        "insert into sessions(token,farmer_id,expires) select $1,id,'infinity' from farmers where phone=$2",
        [digest(token), accountPhone],
      );
      if (!result.rowCount)
        fail(
          "No account for this number. Choose New farmer and enter your details.",
          404,
        );
    });
    res.json({ token });
  }),
);

app.post(
  ["/login", "/register"],
  asyncRoute(async (req, res) => {
    const b = req.body || {},
      email = field(b.email).toLowerCase();
    if (
      !/^\S+@\S+\.\S+$/.test(email) ||
      typeof b.password !== "string" ||
      b.password.length < 8 ||
      b.password.length > 128
    )
      fail("Enter an email and password of 8–128 characters");
    let id;
    if (req.path.toLowerCase().startsWith("/register")) {
      id = (
        await sql(
          "insert into farmers(name,village,primary_crop,email,password_hash,profile) values($1,$2,$3,$4,$5,$6) returning id",
          [
            field(b.name),
            field(b.village),
            field(b.crop, 50),
            email,
            await hash(b.password),
            b.state || b.district
              ? { state: field(b.state), district: field(b.district) }
              : {},
          ],
        )
      ).rows[0].id;
    } else {
      const row = (
        await sql("select id,password_hash from farmers where email=$1", [
          email,
        ])
      ).rows[0];
      const candidate = await hash(
        b.password,
        row?.password_hash?.split(".")[0],
      );
      if (
        !row ||
        !timingSafeEqual(Buffer.from(candidate), Buffer.from(row.password_hash))
      )
        fail("Invalid login", 401);
      id = row.id;
    }
    const token = randomBytes(32).toString("hex");
    await sql("insert into sessions values($1,$2,now()+interval '7 days')", [
      digest(token),
      id,
    ]);
    res.json({ token });
  }),
);
app.use(
  asyncRoute(async (req, res, next) => {
    const token = digest(
      req.get("authorization")?.replace(/^Bearer /, "") || "",
    );
    const user = (
      await sql(
        "select id,name,village,primary_crop,profile from farmers join sessions on farmer_id=id where token=$1 and expires>now()",
        [token],
      )
    ).rows[0];
    if (!user) fail("Sign in again", 401);
    res.locals = { user, token };
    next();
  }),
);
app.post(
  "/logout",
  asyncRoute(async (_, res) => {
    await sql("delete from sessions where token=$1", [res.locals.token]);
    res.json({ ok: true });
  }),
);
app.get(
  "/me",
  asyncRoute(async (_, res) => {
    const user = res.locals.user;
    const [bookings, notices, manifest] = await Promise.all(
      [
        "select b.*,destination_market,departure_time,pickup,leaves from bookings b join truck_slots t on t.id=b.truck_slot_id where farmer_id=$1 order by b.id desc",
        "select * from notices where farmer_id=$1 order by id desc limit 100",
        "select b.id,b.crop,b.crates_booked,t.destination_market,t.departure_time,v.vehicle from bookings b join truck_slots t on b.truck_slot_id=t.id join vehicles v on t.vehicle_id=v.id where owner_id=$1 and cancelled is null",
      ].map((q) => sql(q, [user.id])),
    );
    const requests = (
      await sql(
        `select id,crop,crates,pickup,market,to_char(departure at time zone 'Asia/Kolkata','YYYY-MM-DD HH24:MI') departure, farmer_id=$1 mine from pickup_requests where closed is null and departure>now() order by pickup_requests.departure`,
        [user.id],
      )
    ).rows;
    res.json({
      user,
      requests,
      bookings: bookings.rows,
      notices: notices.rows,
      manifest: manifest.rows,
    });
  }),
);
app.post(
  "/read",
  asyncRoute(async (req, res) => {
    await sql("update notices set seen=true where farmer_id=$1 and id=$2", [
      res.locals.user.id,
      integer(req.body?.id),
    ]);
    res.json({ ok: true });
  }),
);
app.post(
  "/ack",
  asyncRoute(async (req, res) => {
    const farmer = res.locals.user.id,
      ids = req.body?.ids ?? [req.body?.id];
    if (!Array.isArray(ids) || !ids.length || ids.length > 100)
      fail("Invalid batch");
    const batch: number[] = ids.map((id: unknown) => integer(id));
    if (
      (
        await sql(
          "select id from notices where id=ANY($1::bigint[]) and farmer_id=$2",
          [batch, farmer],
        )
      ).rowCount !== batch.length
    )
      fail("Notification missing", 404);
    const result = await db.collection("delivery").bulkWrite(
      batch.map((id) => ({
        updateOne: {
          filter: { id, farmer },
          update: { $setOnInsert: { received: new Date() } },
          upsert: true,
        },
      })),
    );
    events.inc({ action: "client_ack" }, result.upsertedCount);
    res.json({ ok: true });
  }),
);
app.post(
  "/profile",
  asyncRoute(async (req, res) => {
    const b = req.body || {},
      profile: Record<string, string> = {};
    for (const k of [
      "state",
      "district",
      "pin",
      "farm",
      "markets",
      "weather",
      "prices",
      "transport",
      "lat",
      "lon",
    ])
      if (b[k]) profile[k] = field(b[k], 300);
    if (profile.pin && !/^\d{6}$/.test(profile.pin))
      fail("Enter six PIN digits");
    if (profile.lat || profile.lon) {
      if (
        !profile.lat ||
        !profile.lon ||
        !(
          Math.abs(Number(profile.lat)) <= 90 &&
          Math.abs(Number(profile.lon)) <= 180
        )
      )
        fail("Invalid coordinates");
    }
    await sql(
      "update farmers set name=$1,village=$2,primary_crop=$3,profile=$4 where id=$5",
      [
        field(b.name),
        field(b.village),
        field(b.crop, 50),
        profile,
        res.locals.user.id,
      ],
    );
    res.json({ ok: true });
  }),
);
app.post(
  "/logs",
  asyncRoute(async (req, res) => {
    await db.collection("field_logs").insertOne({
      farmer: res.locals.user.id,
      crop: res.locals.user.primary_crop,
      note: field(req.body?.note, 500),
      at: new Date(),
    });
    res.json({ ok: true });
  }),
);
app.get(
  "/logs",
  asyncRoute(async (_, res) =>
    res.json(
      await db
        .collection("field_logs")
        .find({ farmer: res.locals.user.id })
        .sort({ at: -1 })
        .limit(30)
        .toArray(),
    ),
  ),
);
const scenarioEnabled =
  env.NODE_ENV !== "production" &&
  (presentationOtp || env.DEMO_MODE === "true");
function forecastArea(profile: Record<string, string>) {
  return [Number(profile.lat || 8.57), Number(profile.lon || 76.87)]
    .map((n) => n.toFixed(2))
    .join(",");
}
app.post(
  "/api/bff/simulate-event",
  asyncRoute(async (req, res) => {
    if (!scenarioEnabled) fail("Disabled", 404);
    const type = req.body?.type;
    if (type === "STORM_ALERT" || type === "CLEAR_STORM") {
      const area = forecastArea(res.locals.user.profile);
      const key = { sourceEventId: "rain-scenario:" + area };
      const collection = db.collection("regional_alerts");
      if (type === "CLEAR_STORM") await collection.deleteMany(key);
      else {
        const now = new Date();
        const midnight = new Date(now.getTime() + 19800000);
        midnight.setUTCHours(24, 0, 0, 0);
        const expiresAt = new Date(
          Math.min(midnight.getTime() - 19800000, now.getTime() + 3600000),
        );
        await collection.updateOne(
          key,
          {
            $set: {
              area,
              type,
              scenario: true,
              severity: "high",
              message:
                "Heavy rain and strong wind tomorrow. Move picked crops under cover before rain starts.",
              createdAt: now,
              expiresAt,
            },
          },
          { upsert: true },
        );
      }
      broadcastToClients({ type: "REGIONAL_ALERT" });
      res.json({ type, active: type === "STORM_ALERT" });
      return;
    }
    if (env.DEMO_MODE !== "true") fail("Disabled", 404);
    const actor = await sql(
      "select 1 from farmers where id=$1 and email='demo@mandi.test'",
      [res.locals.user.id],
    );
    if (!actor.rowCount) fail("Demo account required", 403);
    if (req.body?.type && req.body.type !== "PRICE_JUMP")
      fail("Unknown event type");
    const result =
      await sql(`update mandi_prices set price_per_kg=ceil(price_per_kg*115)/100,
 high=null,low=null,source='Demo · price jump',updated_at=now()
 where market_name='Chalai Wholesale Market' and crop='Tomato'
 and source in ('Demo','Legacy CSV · unverified','Demo · board CSV')
 returning market_name,crop,price_per_kg,source`);
    if (!result.rowCount)
      fail("Run the sample CSV batch to reset the demo price", 409);
    await invalidateCache(logger);
    res.json({ price: result.rows[0] });
  }),
);
app.get(
  "/api/bff/dashboard",
  cacheMiddleware(Number(env.CACHE_TTL || 30), logger),
  asyncRoute(async (req, res) => {
    const crop = field(req.query.crop || "Tomato", 50);
    const [market, local] = await Promise.all([
      res.locals.marketSnapshot ?? marketSnapshot(crop),
      localWeather(res.locals.user),
    ]);
    if (res.locals.saveMarketSnapshot)
      await res.locals.saveMarketSnapshot(market);
    res.json({ ...market, ...local });
  }),
);
async function marketSnapshot(crop: string) {
  const [prices, trucks] = await Promise.all([
    marketRates.read(crop),
    sql(
      "select t.* from truck_slots t where (leaves is null or leaves>now()) and available_crates>0 order by leaves,id",
    ),
  ]);
  return { crop, prices, trucks: trucks.rows, generatedAt: new Date() };
}
async function localWeather(user: {
  id: number;
  profile: Record<string, string>;
  primary_crop: string;
}) {
  const place = await weatherLocation(user);
  if (!place) return {weather:null,regional_alerts:[]};
  const area = place.lat.toFixed(2)+","+place.lon.toFixed(2);
  const now = new Date();
  const [raw, alerts] = await Promise.all([
    weather(user,undefined,place),
    db
      .collection("regional_alerts")
      .find(
        {
          $and: [
            { $or: [{ area: { $exists: false } }, { area }] },
            { $or: [{ farmer: { $exists: false } }, { farmer: user.id }] },
            {
              $or: [
                { expiresAt: { $gt: now } },
                {
                  expiresAt: { $exists: false },
                  createdAt: { $gt: new Date(now.getTime() - 86400000) },
                },
              ],
            },
          ],
          active: { $ne: false },
          scenario: { $ne: true },
        },
        {
          projection: {
            _id: 0,
            message: 1,
            type: 1,
            severity: 1,
            createdAt: 1,
            scenario: 1,
          },
        },
      )
      .sort({ createdAt: -1 })
      .toArray(),
  ]);

  const regional_alerts = alerts
    .filter(
      (a) =>
        typeof a.message === "string" && !a.message.includes("Demo weather"),
    )
    .slice(0, 6);
  const regionalStorm = alerts.some(
    (a) => a.type === "STORM_ALERT" && !a.scenario,
  );
  const result = raw && sprayForecast(raw, false, now.getTime(), regionalStorm);
  return {
    regional_alerts,
    weather: result && { ...result, place: place.label },
  };
}
async function weather(user: any, res?: Response, resolved?: NonNullable<Awaited<ReturnType<typeof weatherLocation>>>) {
  const place = resolved ?? await weatherLocation(user);
  if(!place) return null;
  const result = await forecast(
    db,
    place.lat,
    place.lon,
    () => events.inc({ action: "weather_failure" }),
    (status) => res?.set("X-Cache", status),
  );
  if (result?.warning)
    await sql(
      "insert into outbox(kind,farmer_id,message,dedup) values('WEATHER_WARNING_CREATED',$1,$2,$3) on conflict do nothing",
      [
        user.id,
        user.primary_crop + " · " + result.warning,
        user.id + ":" + user.primary_crop + ":" + result.warning,
      ],
    );
  return result;
}
app.get(
  "/weather",
  asyncRoute(async (_, res) => res.json(await weather(res.locals.user, res))),
);
function departure(time: string) {
  if (
    !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(time) ||
    !(Date.parse(time.replace(" ", "T") + ":00+05:30") > Date.now())
  )
    fail("Choose a future departure in IST");
  const stamp = Date.parse(time.replace(" ", "T") + ":00Z");
  if (new Date(stamp).toISOString().slice(0, 16) !== time.replace(" ", "T"))
    fail("Check calendar date");
  return time + "+05:30";
}
app.post(
  "/requests",
  asyncRoute(async (req, res) => {
    const b = req.body || {};
    await transaction(async (q) => {
      await q(
        "insert into pickup_requests(farmer_id,crop,crates,pickup,market,departure) values($1,$2,$3,$4,$5,$6)",
        [
          res.locals.user.id,
          field(b.crop, 50),
          integer(b.crates, 10000),
          field(b.pickup),
          field(b.market),
          departure(field(b.time, 16)),
        ],
      );
      await q(
        "insert into outbox(kind,message,farmer_id) values('PICKUP_REQUESTED','Pickup request posted. Reserve a truck when available.',$1)",
        [res.locals.user.id],
      );
    });
    res.json({ ok: true });
  }),
);
app.post(
  "/requests/close",
  asyncRoute(async (req, res) => {
    if (
      !(
        await sql(
          "update pickup_requests set closed=now() where id=$1 and farmer_id=$2 and closed is null",
          [integer(req.body?.id), res.locals.user.id],
        )
      ).rowCount
    )
      fail("Request unavailable", 404);
    res.json({ ok: true });
  }),
);
app.post(
  "/slots",
  asyncRoute(async (req, res) => {
    const b = req.body || {},
      id = res.locals.user.id,
      capacity = integer(b.capacity, 10000),
      time = field(b.time, 16);
    const slot = await transaction(async (q) => {
      const v = (
        await q(
          "insert into vehicles(owner_id,vehicle,capacity) values($1,$2,$3) on conflict(owner_id,vehicle) do update set capacity=excluded.capacity returning id",
          [id, field(b.vehicle, 40), capacity],
        )
      ).rows[0];
      const t = (
        await q(
          "insert into truck_slots(destination_market,departure_time,total_crates,available_crates,cost_per_crate,pickup,vehicle_id,leaves) values($1,$2,$3,$3,$4,$5,$6,$7) returning *",
          [
            field(b.market),
            time + " IST",
            capacity,
            amount(b.cost, 0.01, 9999),
            field(b.pickup),
            v.id,
            departure(time),
          ],
        )
      ).rows[0];
      await q(
        "insert into outbox(kind,message) values('HARVEST_SLOT_CREATED',$1)",
        ["New truck to " + t.destination_market + " · " + t.departure_time],
      );
      return t;
    });
    await invalidateCache(logger);
    res.status(201).json(slot);
  }),
);
app.post(
  "/api/bff/bookings",
  asyncRoute(async (req, res) => {
    const b = req.body || {},
      id = res.locals.user.id,
      slot = integer(b.truckSlotId),
      qty = integer(b.crates, 10000),
      key = field(req.get("Idempotency-Key")),
      crop = field(b.crop, 50);
    const receipt = await transaction(async (q) => {
      await q("select pg_advisory_xact_lock($1::bigint)", [id]);
      const old = (
        await q("select * from bookings where farmer_id=$1 and request_id=$2", [
          id,
          key,
        ])
      ).rows[0];
      if (old) {
        if (
          old.truck_slot_id !== slot ||
          old.crates_booked !== qty ||
          old.crop !== crop
        )
          fail("Retry details changed", 409);
        return old;
      }
      const t = (
        await q(
          "update truck_slots set available_crates=available_crates-$1 where id=$2 and available_crates>=$1 and (leaves is null or leaves>now()) returning *",
          [qty, slot],
        )
      ).rows[0];
      if (!t) fail("Insufficient capacity or departed truck", 409);
      const record = (
        await q(
          "insert into bookings(farmer_id,truck_slot_id,crates_booked,total_cost,request_id,crop) values($1,$2,$3,$4,$5,$6) returning *",
          [id, slot, qty, qty * Number(t.cost_per_crate), key, crop],
        )
      ).rows[0];
      await q(
        "insert into outbox(kind,farmer_id,message) values('TRANSPORT_BOOKING_CREATED',$1,$2)",
        [
          id,
          "Booking #" +
            record.id +
            " confirmed · " +
            crop +
            " · " +
            t.pickup +
            " → " +
            t.destination_market +
            " · " +
            t.departure_time,
        ],
      );
      return record;
    });
    await invalidateCache(logger);
    res.status(201).json({ receipt });
  }),
);
app.post(
  "/cancel",
  asyncRoute(async (req, res) => {
    const id = res.locals.user.id;
    await transaction(async (q) => {
      const b = (
        await q(
          "update bookings b set cancelled=now() from truck_slots t where b.id=$1 and farmer_id=$2 and cancelled is null and t.id=b.truck_slot_id and (leaves is null or leaves>now()) returning b.*",
          [integer(req.body?.id), id],
        )
      ).rows[0];
      if (!b) fail("Booking unavailable for cancellation", 404);
      await q(
        "update truck_slots set available_crates=available_crates+$1 where id=$2",
        [b.crates_booked, b.truck_slot_id],
      );
      await q(
        "insert into outbox(kind,farmer_id,message) values('TRANSPORT_BOOKING_CANCELLED',$1,$2)",
        [id, "Booking #" + b.id + " cancelled"],
      );
    });
    await invalidateCache(logger);
    res.json({ ok: true });
  }),
);
app.use((_req, res) => res.status(404).json({ error: "Unknown endpoint" }));
app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  const status =
    error.code === "23505"
      ? 409
      : error.status || (/^22/.test(error.code) ? 400 : 500);
  logger.error(
    { status, code: error.code, id: res.getHeader("X-Request-ID") },
    "Request failed",
  );
  res.status(status).json({
    error:
      error.publicMessage ||
      (status === 409
        ? "Already registered"
        : "Request failed. Check details and try again."),
  });
});
async function dispatch() {
  try {
    const feed = db.collection("cdc_audit_feed");
    const pending = await feed.find({ pending: true }).limit(100).toArray();
    if (pending.length) {
      await invalidateCache(logger);
      broadcastToClients({ type: "LIVE_ALERT" });
      await feed.updateMany(
        { _id: { $in: pending.map((p) => p._id) } },
        { $set: { pending: false, attemptedAt: new Date() } },
      );
      events.inc({ action: "projected" }, pending.length);
    }
  } catch {
    events.inc({ action: "dispatch_failure" });
  }
  setTimeout(dispatch, 1000);
}
async function monitor() {
  await sql(
    `insert into outbox(kind,farmer_id,message,dedup) select 'HARVEST_REMINDER',farmer_id,'Harvest pickup · '||pickup||' · '||departure_time,'reminder:'||b.id from bookings b join truck_slots t on t.id=truck_slot_id where cancelled is null and leaves between now() and now()+interval '24 hours' on conflict do nothing`,
  );
  for (const user of (
    await sql(
      "select id,village,profile,primary_crop from farmers where (phone is not null or email is not null) and profile->>'weather' is distinct from 'off'",
    )
  ).rows)
    await weather(user);
}
async function start() {
  if (
    !env.DATABASE_URL ||
    !env.MONGO_URL ||
    ![
      env.CACHE_TTL || 30,
      env.WEATHER_TTL || 900,
      env.WIND_LIMIT || 20,
      env.RAIN_LIMIT || 60,
    ].every((n) => Number.isInteger(+n) && +n > 0)
  )
    throw Error("Check database and threshold configuration");
  await mongoClient.connect();
  await sql(readFileSync("migrate.sql", "utf8"));
  await db.collection("cdc_audit_feed").createIndex({ pending: 1 });
  await db
    .collection("cdc_audit_feed")
    .createIndex({ eventId: 1 }, { unique: true, sparse: true });
  await db.collection("field_logs").createIndex({ farmer: 1, at: -1 });
  await db.collection("regional_alerts").createIndex({ createdAt: -1 });
  await db.collection("forecasts").createIndex({ location: 1, at: -1 });
  await db
    .collection("delivery")
    .createIndex({ farmer: 1, id: 1 }, { unique: true });
  if (env.DEMO_MODE === "true" && env.NODE_ENV !== "production") {
    await sql(`insert into history(price_id,rate,recorded,source)
 select p.id,round(p.price_per_kg*ratio,2),p.updated_at-days*interval '1 day','Demo'
 from mandi_prices p cross join (values (3,0.94),(2,0.98),(1,0.96)) d(days,ratio)
 where p.source='Demo' and not exists(select 1 from history h where h.price_id=p.id)`);
    await sql(
      "insert into farmers(name,village,primary_crop,email,password_hash) values('Ramesh Nair','Kazhakkoottam','Tomato','demo@mandi.test',$1) on conflict(email) do nothing",
      [await hash("HarvestDemo26!")],
    );
  }
  server.listen(Number(env.PORT || 4000));
  // A single forwarded Codespaces origin avoids cross-origin port authentication.
  if (env.WEB_DIST) {
    const web = express();
    web.disable("x-powered-by");
    web.use("/backend", app);
    web.use(express.static(env.WEB_DIST));
    const preview = http.createServer(web);
    preview.on("upgrade", (req, socket, head) => {
      if (req.url !== "/backend") return socket.destroy();
      server.emit("upgrade", req, socket, head);
    });
    preview.listen(Number(env.WEB_PORT || 8081));
  }
  void dispatch();
  const sync = () =>
    marketRates
      .refreshSecondary()
      .catch(() => events.inc({ action: "rates_failure" }));
  void sync();
  setInterval(sync, 3600000);
  setInterval(
    () => monitor().catch(() => events.inc({ action: "monitor_failure" })),
    900000,
  );
  setInterval(async () => {
    await sql(
      "select (select count(*) from notices) notices,(select count(*) from outbox) outbox",
    )
      .then((r) => {
        for (const [kind, value] of Object.entries(r.rows[0]))
          generated.set({ kind }, Number(value));
      })
      .catch(() => {});
    for (const [service, test] of Object.entries({
      postgres: sql("select 1"),
      mongo: db.command({ ping: 1 }),
      redis: redis.ping(),
    })) {
      await test.then(
        () => health.set({ service }, 1),
        () => health.set({ service }, 0),
      );
    }
  }, 10000);
}
start().catch(() => {
  logger.fatal("Check migration, environment and database connectivity");
  process.exit(1);
});

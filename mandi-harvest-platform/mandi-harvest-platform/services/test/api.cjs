const assert = require("node:assert/strict");
const WebSocket = require("ws");
const { randomUUID } = require("crypto");
const base = process.env.BFF || "http://127.0.0.1:4000";
const credentials = {
  email: randomUUID() + "@test.invalid",
  password: randomUUID(),
  name: "QA",
  village: "Attingal",
  state: "Kerala",
  district: "Thiruvananthapuram",
  crop: "Tomato",
};
async function api(path, token, data, status = 200, key = "") {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify(data),
  });
  const result = await r.json();
  assert.equal(
    r.status,
    status,
    path +
      " expected " +
      status +
      " got " +
      r.status +
      " " +
      (result.error || ""),
  );
  return { ...result, cache: r.headers.get("x-cache") };
}
async function run() {
  await api("/me", "", undefined, 401);
  const { token: a } = await api("/register", "", credentials);
  const { user } = await api("/me", a);
  assert.equal(user.profile.state, credentials.state);
  assert.equal(user.profile.district, credentials.district);
  const { token: b } = await api("/register", "", {
    ...credentials,
    email: "second" + credentials.email,
  });
  await api("/profile", a, { ...credentials, district: "TVM", pin: "695001" });
  const ws = new WebSocket(base.replace("http", "ws"));
  let updates = 0;
  ws.on("message", (m) => {
    assert.equal(JSON.parse(m).type, "LIVE_ALERT");
    updates++;
  });
  const time = new Date(Date.now() + 86400000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
  await api("/requests", a, {
    time,
    crop: "Banana",
    crates: 2,
    pickup: "Village",
    market: "Test",
  });
  const request = (await api("/me", a)).requests.find((r) => r.mine);
  assert(request);
  assert(
    (await api("/me", b)).requests.some((r) => r.id === request.id && !r.mine),
  );
  await api("/requests/close", b, { id: request.id }, 404);
  await api("/requests/close", a, { id: request.id });
  const t = await api(
    "/slots",
    a,
    {
      vehicle: "QA truck",
      capacity: 3,
      cost: 20,
      market: "QA market",
      pickup: "Test stop",
      time,
    },
    201,
  );
  const path = "/api/bff/dashboard?crop=Tomato&check=" + randomUUID();
  assert.equal((await api(path, a)).cache, "MISS");
  assert.equal((await api(path, b)).cache, "HIT");
  const book = "/api/bff/bookings",
    details = { truckSlotId: t.id, crates: 2, crop: "Tomato" };
  const attempts = await Promise.all(
    [a, b].map(async (token) => {
      const r = await fetch(base + book, {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
          "Idempotency-Key": "race",
        },
        body: JSON.stringify(details),
      });
      return { token, status: r.status, body: await r.json() };
    }),
  );
  assert.deepEqual(attempts.map((x) => x.status).sort(), [201, 409]);
  const winner = attempts.find((x) => x.status === 201);
  const id = winner.body.receipt.id;
  assert.equal((await api(path, a)).cache, "MISS");
  assert.equal(
    (await api(book, winner.token, details, 201, "race")).receipt.id,
    id,
  );
  await api("/cancel", winner.token === a ? b : a, { id }, 404);
  await api("/cancel", winner.token, { id });
  await api("/cancel", winner.token, { id }, 404);
  assert.equal(
    (await api(path, a)).trucks.find((x) => x.id === t.id).available_crates,
    3,
  );
  const shared = await Promise.all(
    [a, b].map((token) =>
      api(book, token, { ...details, crates: 1 }, 201, "shared"),
    ),
  );
  assert.equal(
    (await api(path, a)).trucks.find((x) => x.id === t.id).available_crates,
    1,
  );
  assert.equal(
    (await api("/me", a)).manifest.filter((x) => x.vehicle === "QA truck")
      .length,
    2,
  );
  await Promise.all(
    [a, b].map((token, i) =>
      api("/cancel", token, { id: shared[i].receipt.id }),
    ),
  );
  await api("/logs", a, { note: "Sample harvest log" });
  assert.equal((await api("/logs", a))[0].note, "Sample harvest log");
  assert.equal((await api("/logs", b))[0], undefined);
  const weather = await api("/weather", a);
  assert.equal(weather.hours.length, 120);
  assert.equal((await api("/weather", a)).cache, "HIT");
  if (weather.warning)
    assert(
      (await api("/me", a)).notices.some((n) =>
        n.message.includes(weather.warning),
      ),
    );
  const notices = (await api("/me", winner.token)).notices;
  assert(notices.some((n) => n.message.includes("#" + id + " cancelled")));
  await api("/read", winner.token, { id: notices[0].id });
  await api("/ack", winner.token, { id: notices[0].id });
  await api("/logout", a, {});
  await api("/me", a, undefined, 401);
  const session = await api("/login", "", credentials);
  const me = await api("/me", session.token);
  assert.equal(me.user.profile.pin, "695001");
  assert.equal("sales" in me, false);
  console.log("API passed", { id, weather: weather.source });
  for (let n = 0; n < 30 && !updates; n++)
    await new Promise((resolve) => setTimeout(resolve, 1000));
  ws.close();
  assert(updates > 0, "No CDC signal");
  console.log("WebSocket refreshes", updates);
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});

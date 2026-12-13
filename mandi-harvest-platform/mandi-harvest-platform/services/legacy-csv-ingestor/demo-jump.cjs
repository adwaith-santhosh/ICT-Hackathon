// Local operator shortcut. Keep the short-lived bearer token in process memory.
const base =
  process.env.BFF_URL || "http://127.0.0.1:" + (process.env.PORT_4000 || 4000);
async function post(path, body, token) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "HTTP " + response.status);
  return result;
}
async function jump() {
  const { token } = await post("/login", {
    email: "demo@mandi.test",
    password: "HarvestDemo26!",
  });
  try {
    console.log(
      await post("/api/bff/simulate-event", { type: "PRICE_JUMP" }, token),
    );
  } finally {
    await post("/logout", {}, token);
  }
}
jump().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

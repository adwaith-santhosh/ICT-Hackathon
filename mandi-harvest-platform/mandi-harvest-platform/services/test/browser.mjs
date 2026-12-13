import { execFileSync } from "node:child_process";
import { MongoClient } from "mongodb";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const bundle = process.env.CHROMIUM_MODULE
  ? (await import(process.env.CHROMIUM_MODULE)).default
  : null;
const browser = await chromium.launch(
  bundle
    ? { args: bundle.args, executablePath: await bundle.executablePath() }
    : {},
);
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(15000);
const click = (t) => page.getByText(t, { exact: true }).first().click();
const fill = (label, value) =>
  page.getByLabel(label, { exact: true }).fill(value);
const see = (t) => page.getByText(t).first().waitFor();
let signals = 0;
page.on("websocket", (socket) => socket.on("framereceived", () => signals++));
page.on("pageerror", (e) => console.warn(e.message));
try {
  await page.goto("http://127.0.0.1:8081");
  // Keep the dashboard suite independent of SMS delivery. Provision a
  // disposable account through the legacy test API after checking the form.
  await page.route("**/otp/send", (route) =>
    route.fulfill({ json: { sent: true } }),
  );
  await page.route("**/otp/verify", async (route) => {
    const { phone, code, ...details } = route.request().postDataJSON();
    assert.equal(phone, "9876543210");
    assert.equal(code, "012345");
    assert.equal(details.district, "Thiruvananthapuram");
    const response = await route.fetch({
      url: route.request().url().replace("/otp/verify", "/register"),
      postData: {
        ...details,
        crop: "Tomato",
        email: Date.now() + "@test.invalid",
        password: crypto.randomUUID(),
      },
    });
    await route.fulfill({ response });
  });
  await fill("Name", "Browser farmer");
  const state = page.getByLabel("State", { exact: true });
  const district = page.getByLabel("District", { exact: true });
  assert(await district.isDisabled());
  await state.selectOption("Tamil Nadu");
  await district.selectOption("Chennai");
  await state.selectOption("Kerala");
  assert.equal(await district.inputValue(), "");
  assert.equal(await district.locator('option[value="Chennai"]').count(), 0);
  await district.selectOption("Thiruvananthapuram");
  await fill("Village / City", "Chalai");
  await fill("Mobile number (+91)", "9876543210");
  await click("Get OTP");
  await fill("OTP", "012345");
  await click("Verify OTP");
  await see("Nearby market prices");
  if (process.env.TEST_BOARD === "1") {
    const cli = (script) =>
      execFileSync("npm", ["run", script], {
        cwd: new URL("../../", import.meta.url),
        stdio: "inherit",
      });
    await see("₹46.50 / kg");
    signals = 0;
    cli("demo:jump");
    try {
      await see("₹53.48 / kg");
      assert(signals > 0);
    } finally {
      signals = 0;
      cli("ingest:csv");
    }
    await see("₹46.50 / kg");
    assert(signals > 0);
    console.log("Board prices refreshed over WebSocket");
  }
  await fill("Search crop", "Banana");
  await click("Find");
  await see("₹48.00");
  await fill("Search market", "Chalai");
  await see("Chalai Wholesale Market");
  await click("Banana");
  await see("₹48.00");
  await click("Show per quintal");
  await see("₹4800.00");
  await click("Weather");
  await see("Rain & wash-off risk");
  await click("Trucks");
  await see("Confirm booking");
  signals = 0;
  await click("Confirm booking");
  await see("Booking confirmed");
  const bookingId = (
    await page.getByText("Booking confirmed").first().innerText()
  ).split("#")[1];
  assert.match(bookingId, /^\d+$/);
  const mongo = await MongoClient.connect(
    process.env.MONGO_URL || "mongodb://127.0.0.1:27017/mandi_nosql",
  );
  try {
    const feed = mongo.db().collection("cdc_audit_feed");
    const filter = {
      "data.kind": "TRANSPORT_BOOKING_CREATED",
      "data.message": new RegExp("^Booking #" + bookingId + " confirmed"),
      pending: false,
      sourceTopic: "mandi.public.outbox",
    };
    for (let n = 0; n < 30 && !(await feed.findOne(filter)); n++)
      await page.waitForTimeout(500);
    const row = await feed.findOne(filter);
    assert(row?.attemptedAt);
    console.log("Dispatched browser booking", bookingId, row.eventId);
  } finally {
    await mongo.close();
  }
  await page.waitForTimeout(4500);
  assert(signals > 0);
  await click("Refresh");
  await see("HIT");
  await page.reload();
  await click("Trucks");
  await see("Cancel booking");
  await click("Cancel booking");
  await see("Booking cancelled");
  await page
    .getByText(/^Alerts/)
    .first()
    .click();
  await see("Mark read");
  await click("Mark read");
  assert.equal(await page.getByText("Sales", { exact: true }).count(), 0);
  await click("Markets");
  await page.context().setOffline(true);
  await click("Refresh");
  await see("Offline copy");
  await page.context().setOffline(false);
  await click("Refresh");
  await see(/Connected|Polling/);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await click("Profile");
  await click("Sign out");
  await see("Get OTP");
  assert.equal(
    await page.evaluate(() => localStorage.getItem("session")),
    null,
  );
  console.log("Browser passed", signals, "signals");
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 420));
  throw e;
} finally {
  await browser.close();
}

import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    geolocation: { latitude: 8.482, longitude: 76.95 },
    permissions: ["geolocation"],
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const field = (label) => page.getByLabel(label, { exact: true });
  const click = (text) => page.getByText(text, { exact: true }).first().click();
  await page.goto("http://127.0.0.1:8081");
  await field("Name").fill("Test farmer");
  await field("State").selectOption("Kerala");
  await field("District").selectOption("Thiruvananthapuram");
  await field("Village / City").fill("Chalai");
  const phone = "9" + Date.now().toString().slice(-9);
  await field("Mobile number (+91)").fill(phone);
  await click("Get OTP");
  await field("OTP").waitFor();
  assert.doesNotMatch(
    await page.locator("body").innerText(),
    /Your OTP|Valid for|code below|\d{6}/,
  );
  for (const invalid of ["12345", "1234567", "abc123"]) {
    await field("OTP").fill(invalid);
    await click("Verify OTP");
    await page.getByText("Enter exactly 6 digits.").waitFor();
  }
  const code = "000000";
  await field("OTP").fill(code);
  await click("Verify OTP");
  await page.getByText("Nearby market prices").first().waitFor();
  await click("Use my location");
  await page.getByText("Distances from your current location").waitFor();
  await click("Fruits");
  await click("Mango");
  await page.getByText(/^Mango · /).waitFor();
  const checkRange = async () => {
    const distances = await page.getByText(/^\d+\.\d km$/).allInnerTexts();
    assert(
      distances.length > 1 &&
        distances.every((text) => parseFloat(text) <= 300),
    );
    assert.doesNotMatch(
      await page.locator("body").innerText(),
      /modal|Delhi Market/i,
    );
  };
  await checkRange();
  await field("Maximum distance (km)").fill("500");
  await page.getByText("Showing markets within 300 km only.").waitFor();
  await checkRange();
  await field("Maximum distance (km)").fill("");
  await checkRange();
  await field("Maximum distance (km)").fill("1");
  await page.getByText("Chalai Wholesale Market", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Attingal Agro Market", { exact: true }).count(),
    0,
  );
  await field("Search market").fill("attingal");
  await page.getByText(/No matching markets/).waitFor();
  await field("Maximum distance (km)").fill("50");
  await page.getByText("Attingal Agro Market", { exact: true }).waitFor();
  await field("Search crop").fill("cardam");
  await click("Find");
  await page.getByText(/^Cardamom · /).waitFor();
  assert.equal(await field("Search market").inputValue(), "attingal");
  await page
    .getByText(/^\d+\.\d km$/)
    .first()
    .waitFor();
  assert.doesNotMatch(
    await page.locator("body").innerText(),
    /Synthetic sample|Quantity \(kg\)|Other charges|Distance and net unknown|estimated net|freight ₹/i,
  );
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const replay = await page.request.post(
    "http://127.0.0.1:8081/backend/otp/verify",
    { data: { phone, code } },
  );
  assert.equal(replay.status(), 400);
  await page.reload();
  await click("Not now");
  await page.getByText("Approximate distances from Chalai").waitFor();
  await page
    .getByText(/^\d+\.\d km$/)
    .first()
    .waitFor();
  await field("Search crop").fill("wheat");
  await click("Find");
  await page.getByText(/^Wheat · /).waitFor();
  assert.equal(await field("Maximum distance (km)").count(), 1);
  await page.getByText("Nearby market prices").first().waitFor();
  if (process.env.TEST_WEATHER === "1") {
    await click("Weather");
    await page.getByText("Trigger Rain Alert").waitFor();
    await page.getByText(/Spray wash-off danger line/).waitFor();
    const second = await page.context().newPage();
    await second.goto(page.url());
    await second.getByText("Weather", { exact: true }).click();
    await second.getByText("Trigger Rain Alert").waitFor();
    const dashboard = async () =>
      page.evaluate(async () =>
        (
          await fetch("/backend/api/bff/dashboard?crop=Tomato", {
            headers: {
              Authorization: "Bearer " + localStorage.getItem("session"),
            },
          })
        ).json(),
      );
    try {
      await click("Trigger Rain Alert");
      await page.getByText("Restore forecast").waitFor();
      await second.getByText("Restore forecast").waitFor({ timeout: 6000 });
      const result = await dashboard();
      const d = result.weather.daily3Day[1];
      assert.equal(result.weather.hourly24h.length, 4);
      assert.deepEqual([d.rainMm, d.rainProb, d.windKmh], [30, 85, 22]);
      assert(result.regional_alerts.some((a) => a.type === "STORM_ALERT"));
      await page.getByText("85%", { exact: true }).first().waitFor();
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
    } finally {
      if (await page.getByText("Restore forecast").count())
        await click("Restore forecast");
      await second.getByText("Trigger Rain Alert").waitFor({ timeout: 6000 });
    }
    assert.equal((await dashboard()).weather.storm, false);
    await second.close();
  }
  await click("Profile");
  await click("Sign out");
  await field("Mobile number (+91)").fill(phone);
  await click("Get OTP");
  await field("OTP").fill("123456");
  await click("Verify OTP");
  await page.getByText("Nearby market prices").first().waitFor();
  await click("Profile");
  await click("Sign out");
  await page.getByText("Get OTP", { exact: true }).waitFor();
  console.log("Presentation login passed");
} finally {
  await browser.close();
}

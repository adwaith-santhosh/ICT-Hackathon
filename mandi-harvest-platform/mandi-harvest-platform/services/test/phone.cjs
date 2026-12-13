const test = require("node:test");
const assert = require("node:assert/strict");
const { mobile, verifySms } = require("../bff/dist/phone");

test("normalize Indian mobile numbers", () => {
  assert.equal(mobile("98765 43210"), "+919876543210");
  assert.equal(mobile("+91 98765-43210"), "+919876543210");
  for (const invalid of [
    undefined,
    "",
    "1234567890",
    "987654321",
    "+19876543210",
  ])
    assert.throws(() => mobile(invalid));
});

test("SMS verification requires provider approval for the same phone", async (t) => {
  const phone = "+919876543210";
  const env = process.env;
  delete env.TWILIO_AUTH_TOKEN;
  await assert.rejects(verifySms(phone), /not configured/);
  env.TWILIO_ACCOUNT_SID = "test";
  env.TWILIO_AUTH_TOKEN = "test";
  env.TWILIO_VERIFY_SERVICE_SID = "test";
  const mock = t.mock.method(global, "fetch", async () =>
    Response.json({ status: "pending", to: phone }),
  );
  await verifySms(phone);
  assert.equal(mock.mock.calls[0].arguments[1].body.get("Channel"), "sms");
  await assert.rejects(verifySms(phone, "012345"), /Incorrect/);
  mock.mock.mockImplementation(async () =>
    Response.json({ status: "approved", to: phone }),
  );
  await assert.rejects(verifySms("+919876543211", "012345"), /Incorrect/);
  await verifySms(phone, "012345");
  assert.equal(mock.mock.calls.at(-1).arguments[1].body.get("Code"), "012345");
  mock.mock.mockImplementation(async () => new Response("", { status: 404 }));
  await assert.rejects(verifySms(phone, "012345"), /expired/);
});

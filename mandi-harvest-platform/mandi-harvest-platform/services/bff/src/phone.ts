import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

function reject(message: string, status = 400): never {
  throw Object.assign(new Error(message), { publicMessage: message, status });
}

export function mobile(value: unknown) {
  const digits = typeof value === "string" ? value.replace(/[ ()-]/g, "") : "";
  if (!/^(?:\+91)?[6-9]\d{9}$/.test(digits))
    reject("Enter a 10-digit Indian mobile number.");
  return "+91" + digits.slice(-10);
}

export async function smsConfig() {
  let file: ReturnType<typeof parseEnv> = {};
  if (process.env.SMS_ENV_FILE) {
    const contents = await readFile(process.env.SMS_ENV_FILE, "utf8").catch(
      (e) => {
        if (e.code === "ENOENT") return "";
        throw e;
      },
    );
    file = parseEnv(contents);
  }
  const {
    TWILIO_ACCOUNT_SID: account,
    TWILIO_AUTH_TOKEN: secret,
    TWILIO_VERIFY_SERVICE_SID: service,
  } = { ...file, ...process.env };
  if (!account || !secret || !service)
    reject("SMS login is not configured yet. Please contact support.", 503);

  return { account, secret, service };
}

export async function verifySms(
  phone: string,
  code?: string,
  config?: Awaited<ReturnType<typeof smsConfig>>,
) {
  const { account, secret, service } = config ?? (await smsConfig());
  const checking = code !== undefined;
  const action = checking ? "VerificationCheck" : "Verifications";
  const response = await fetch(
    `https://verify.twilio.com/v2/Services/${service}/${action}`,
    {
      method: "POST",
      headers: {
        Authorization:
          "Basic " + Buffer.from(account + ":" + secret).toString("base64"),
      },
      body: new URLSearchParams(
        checking ? { To: phone, Code: code } : { To: phone, Channel: "sms" },
      ),
      signal: AbortSignal.timeout(10000),
    },
  ).catch(() => reject("SMS service unavailable. Please try again.", 503));
  if (response.status === 429)
    reject("Too many attempts. Try again later.", 429);
  if (checking && [400, 404].includes(response.status))
    reject("Invalid or expired OTP. Request a new code.");
  if (!response.ok) reject("SMS service unavailable. Please try again.", 503);
  const result = (await response.json()) as { status: string; to: string };
  if (
    result.to !== phone ||
    result.status !== (checking ? "approved" : "pending")
  )
    reject(
      checking ? "Incorrect OTP. Please try again." : "Could not send OTP.",
    );
}

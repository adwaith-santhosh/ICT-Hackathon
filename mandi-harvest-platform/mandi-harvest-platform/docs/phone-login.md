# Farmer phone login

The first screen collects name, state, district, village or city, and an Indian mobile number. Returning farmers can select **Already registered? Sign in** and use only their mobile number. A verified number opens its existing account without overwriting the profile.

## Enable SMS delivery

1. Create a [Twilio Verify service](https://www.twilio.com/docs/verify/api/verification) and enable SMS delivery to India.
2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` in the backend environment. For Docker Compose, put these in the project’s untracked `.env`. Keep them out of Expo and version control.
3. Include the exact web origin in `ORIGINS` and run `docker compose up -d --build bff` from the platform directory. If using a named Compose project, pass the same project name used for its databases.
4. Open the form, request a code on a phone you control and enter the received code. Check the profile, reopen the app, then sign out and use the returning farmer flow.

The server uses [VerificationCheck](https://www.twilio.com/docs/verify/api/verification-check) before creating a session. In SMS mode, missing credentials disable delivery. The server never falls back automatically to an on-screen code.

Phone sessions persist on the same device until logout, local storage deletion or server revocation. Sign out on shared devices while connected so the server can revoke the token. New profiles start with Tomato as the dashboard crop and can change it in Profile.

Email-only accounts remain separate. The legacy API remains available for existing integrations. A trusted migration must confirm ownership before attaching a mobile number to an old record.

## Automated checks

From `services/bff`, run `npm run build` and `node --test ../test/phone.cjs`. These checks simulate provider responses and send no texts.

## Single-origin Codespaces preview

Use Node 24 and start the databases first. In `apps/mobile-web`, run `EXPO_PUBLIC_BFF_URL=/backend npm run build:web`. In `services/bff`, set `DATABASE_URL`, `MONGO_URL`, and `ORIGINS` for your environment, then run the following commands.

```sh
npm run build
WEB_DIST=../../apps/mobile-web/dist SMS_ENV_FILE=../../.env npm start
```

Open the forwarded port 8081. The server serves the web export and routes requests under `/backend` to the API. Set `WEB_DIST` only to the exported static directory. The SMS settings file is read on each request, with process environment variables taking precedence.

## Hackathon presentation

For an isolated preview with sample data, add `PRESENTATION_OTP=true` to the backend start command above. Leave it unset for real SMS. Production ignores this flag. After Get OTP, the server accepts any six digits once within five minutes. No SMS is sent or code displayed. Anyone who enters the same number can access that presentation account. Use separate databases and keep this preview private. Run `node services/test/screen-otp.mjs` only against this presentation server on port 8081.

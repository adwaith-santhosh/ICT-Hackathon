# Verification · December 12, 2026

Local Codespaces workspace, Node 24.22.2, Compose 5.6.1, existing named volumes. The commands below are repeatable from the nested application root. Use demo data. Integration checks add accounts, test truck listings, receipts, bookings and event history. IDs will differ on replay.

## Commands and outcomes

|Command or observation|Actual result|
|---|---|
|npm ci in isolated copies of services and apps/mobile-web manifests and locks|Passed. Added 291 and 502 packages respectively. npm flagged deprecations including ESLint 9 and prom-client|
|npm audit --audit-level=high in both directories|Both zero findings after targeted minimatch override for Expo fingerprint. Initially three moderate findings in web|
|cd services && npm run build && npm run lint && npm test|Passed. Both TS services compile. Lint includes Expo shell and modules after correcting ESLint base directory|
|node services/test/unit.cjs|4 passed. Spray thresholds, ₹/quintal normalization and invalid dates, provider outage with stale or demo fallback, disconnected Redis bypass|
|cd apps/mobile-web && npx tsc --noEmit && npm run build:web -- --max-workers 2|Passed. Production bundle AppEntry-824cd2e4ec70dc12cf2ef6bb81371f4b.js served on 8081|
|npx expo export --platform android --platform ios --output-dir /tmp/mandinative --max-workers 2 from apps/mobile-web|Passed. Two Hermes bundles, about 1.6 MB each. No simulator or device execution|
|docker compose config -q and docker compose up -d --build --wait|Passed with nine services. Initially only BFF and worker running. First API attempt timed out on CDC while Connect was starting. Added worker health probe. Connector and task then RUNNING|
|node services/test/api.cjs|Passed. Latest race winner booking 9. Registration, password login, logout revocation, PIN persistence, sales isolation, pickup ownership, idempotent retry, over-capacity race (201/409), cancellation ownership, capacity restoration, two simultaneous successful shares, owner manifest, isolated field logs, forecast, inbox and WebSocket. Demo login/logout independently returned 200|
|Redis and weather|Dashboard MISS then HIT then MISS after booking. Forecast source Open-Meteo, 120 hours and repeated weather HIT. Warning assertion depends on weather. Mongo contained regional alerts|
|node services/test/browser.mjs|Passed with production bundle. Registration, Banana search and Chalai filter, ₹48 to ₹4800, weather, booking, dispatch, cached read, reload, cancellation, mark read, sale ₹420 net, offline copy, reconnect, logout. Horizontal page overflow checked at 360, 768 and 1440 pixels|
|docker compose restart bff then docker compose up -d --wait|PostgreSQL still held cancelled booking 6 and TRANSPORT_BOOKING_CREATED outbox 81. Six sales present. Mongo had exactly one matching event. No database reset or full host restart|
|docker compose exec -T bff node scripts/legacy-csv-sync.js /feeds/demo-update.csv|One inserted, zero on repeat. Existing nine-row sample already matched and changed zero. Negative price via /dev/stdin rejected on line 2. Seven ingestion audit documents at final check|
|docker compose exec -T prometheus promtool check rules /etc/prometheus/alert-rules.yml|Six rules valid. Prometheus reported 1 for postgres, mongo, redis and cdc. Grafana API returned nine panels and datasource health OK. Browser chart rendering and actual alert firing untested|

## Vertical slice

Chromium confirmed booking 8. Worker log identified topic mandi.public.outbox, eventId outbox:118 and TRANSPORT_BOOKING_CREATED. The test queried Mongo for the actual booking number, topic, pending=false and attemptedAt, received three socket frames during the run and observed HIT after refresh. A later independent Mongo count found exactly one dispatched projection for outbox:118. Frames are general refresh hints, so individual frames cannot identify a farmer. Fifteen client acknowledgement documents existed across runs.

## Repeat browser run

Install dependencies in both projects, build the services and web, then start Compose with --wait. In one terminal run `python3 -m http.server 8081 --bind 127.0.0.1 --directory apps/mobile-web/dist`. In another run `cd services && npx playwright install --with-deps chromium && node test/api.cjs && node test/browser.mjs`. Local Chromium initially lacked shared libraries. Installing Playwright system dependencies resolved this. Tests assume demo Banana prices, default host ports and a free slot.

## Scope

No live government credential, external notification channel, real payment, device GPS test, hosted CI run, CodeQL or Trivy result, production HA or disaster recovery drill. Redis outage and forecast failure tested in isolation. No load test or claim of production security. Local infrastructure includes public demo defaults, single-node services and unauthenticated loopback database tools. The project and workflow arrived untracked. No commit or push performed.

## Daily board extension · December 12

Rebuilt Compose with the new tenth service. The first startup caught a CommonJS import-order error in the BFF. Moved the adapter import above initialization and repeated `docker compose up -d --build --wait` successfully. The worker read six records and changed six at startup. Both the Compose CLI and the TypeScript workspace command returned zero on replay.

- Services build, ESLint, npm test and npm audit passed. Four additional tests cover aliases and unit conversion, malformed or conflicting records, the 06:00 IST timer and secondary-provider failure. The initial CSV dependency had an advisory. Updated csv-parse to 7.0.3 and confirmed zero reported vulnerabilities.
- `node services/test/board-live.cjs` matched outbox:290 in MongoDB, found the spike projection, observed a socket frame, verified dashboard HIT → MISS → HIT and confirmed one changed row then zero on repeat.
- From services, `node test/api.cjs` and `TEST_BOARD=1 node test/browser.mjs` passed. Chromium observed ₹46.50 → ₹53.48 → ₹46.50/kg without manual refresh, then completed the previous booking flow with booking 18 and outbox:333.
- The scheduler calculation and startup run were tested. No overnight wait, authenticated Agmarknet request or real on-premise file transfer was performed.

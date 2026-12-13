# Scoring evidence

Paths and commands start in the nested app root. Run the stack and web build as described in README first. Test commands insert demo records. The numbers describe the requested criteria, not a predicted grade.

|Criterion|Files and services|Demonstration and verification|Evidence and boundary|
|---|---|---|---|
|1 Cross-platform|apps/mobile-web/App.tsx, app.json, Expo|Register and resize. Run `cd apps/mobile-web && npx expo export --platform all`|Web tested at 360, 768 and 1440. iOS and Android exported only|
|2 Micro-frontends|apps/mobile-web/mfes and src/FarmerDashboardShell.tsx|Switch Markets, Weather and Trucks. Run `node services/test/browser.mjs`|Three modules verified in one shared build, networking centralized|
|3 BFF|services/bff/src/index.ts, Express|Show aggregation and `curl localhost:4000/ready`|Authenticated requests, validation, ownership and errors tested locally|
|4 Redis|services/bff/src/cache.ts and providers.ts|Refresh twice, then book. Run `node services/test/api.cjs`|Real MISS, HIT, invalidation. BYPASS unit-tested|
|5 Polyglot|infra/postgres/init.sql, services/bff/migrate.sql, MongoDB|Use README database queries after reload|Booking and projection survived BFF restart. Profile stores settings as JSONB|
|6 Event streaming|services/event-worker/src/worker.ts and connector.json, Debezium, Kafka|Book and run `docker compose logs --tail 10 event-worker`|Browser booking 8 matched outbox 118. Single broker and polling dispatcher|
|7 Security|Repository .github/workflows/ci-security.yml, BFF middleware|Show workflow and `cd services && npm run lint && npm audit`|Local checks passed. Hosted CodeQL and Trivy pending|
|8 Observability|infra/observability, Prometheus, Grafana|Open operator dashboard and `curl localhost:9090/api/v1/query?query=mandi_ready`|Four healthy series, nine panels, connected datasource. No external paging|
|9 Availability|docs/architecture.md section 2|Preview diagram. Compare `docker compose ps`|Proposed DR and scaling strategy only|
|10 Legacy|infra/legacy-exports and services/legacy-csv-ingestor|Run npm run demo:jump, then npm run ingest:csv twice|Six rates at startup, one restored and zero on repeat. Production SFTP and Java connection proposed|

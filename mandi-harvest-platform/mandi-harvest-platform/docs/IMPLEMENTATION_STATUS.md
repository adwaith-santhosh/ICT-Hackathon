# Recovery checklist
Baseline on main, modified root README, untracked VS Code settings and nested project. No tracked application workflow at repository root, no tests or environment files. Local node_modules present. Docker socket requires host access. Compose already has data volumes, so init.sql alone cannot migrate existing installations. Codespaces hostname substitution exists, native localhost needs LAN override. No keys found. Optional DATA_GOV_API_KEY for live rates, keyless Open-Meteo for weather.

- [x] 1 Audit
- [x] 2 Infrastructure and services
- [x] 3 Farmer workflows
- [x] 4 Interface
- [x] 5 Environment
- [x] 6 Compose
- [x] 7 Verification
- [x] 8 Demo materials
- [ ] 9 Full acceptance

|Criterion|Initial finding|Priority and acceptance|
|---|---|---|
|1 Expo|Mock OTP, local-only profile, dead controls|P0 authenticate, edit, restore, logout and isolate accounts|
|2 Modules|Three components bypassed by shell|P1 mount all three and complete comparisons, forecasts and reservations|
|3 BFF|Trusts client farmer ID, open webhook|P0 validate, authenticate and scope writes|
|4 Redis|Whole dashboard, fixed TTL|P2 demonstrate MISS then HIT then invalidation without private data|
|5 Storage|Single seeded farmer, no sales|P0 migrate in place and read profiles, receipts and bookings after restart|
|6 CDC|Debezium manual, broadcasts raw rows|P1 outbox to Mongo and refresh without leaking data, concurrent bookings stay within capacity|
|7 Security|Nested workflow undiscoverable|P3 root CI, scans, lint and tests|
|8 Monitoring|Partial counters|P3 scrape latency, failures and worker, provision alerts|
|9 HA|Proposal only|P3 diagram replication and recovery|
|10 Legacy|CSV upsert rewrites duplicates|P3 normalize, audit, verify repeat import|

## December 12 re-audit
The table above describes earlier recovery work. At handoff the untracked nested tree already contains migrations, auth, Expo modules, tests, providers, automatic connector registration and root CI. Only BFF and worker containers running, dependencies exited 255. README still suggests manual connector setup. No .env or data.gov.in key. Reconcile Compose with existing volumes, verify CDC and browser, address offline privacy, then document evidence. Preserve main and uncommitted files.

Compose converged with existing volumes. Added worker readiness for Kafka membership and Debezium task, publication offset monitoring, pickup requests, inbox batch acknowledgement and session-scoped offline keys. API and browser tests passed after startup. Browser booking 6 correlated to outbox 81.

Verification repeated with formatted sources. Booking 8 correlated to outbox 118. All four monitored services returned 1. UI test, API suite and four unit tests passed. Native JavaScript bundles exported. See TEST_REPORT.md for the distinction between local evidence and unverified requirements.

Demo materials completed in DEMO_SCRIPT, VIDEO_WALKTHROUGH, PPT_CONTENT and SCORING_CRITERIA. Local web demonstration verified. Full acceptance remains open for authenticated AGMARKNET retrieval, native device checks and hosted CI security scans. Production HA and the on-premise connection are designs only. No paid infrastructure or external notifications. Malayalam coverage is navigation only. Operator view uses Grafana.

### Daily board extension
- [x] Primary daily CSV worker, ACL, transactional upsert, immediate Redis invalidation and existing outbox CDC
- [x] Non-blocking optional Agmarknet connector and persisted dashboard reads
- [x] Demo-only authenticated price jump, replay CLI and automatic browser refresh verified
- [x] Architecture, runbook, scoring evidence and CI test steps updated

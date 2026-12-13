# KrishiMandi Live · CropCircle

Compare nearby wholesale prices, check forecast-based spray windows and pool harvest loads. The existing application root is nested. Run all commands below from the repository root unless already inside it.

## Local demo

Use Docker Compose v2+ and Node 24 with npm. Keep the database volumes. The worker configures Debezium automatically. The first launch may take several minutes.

```bash
cd mandi-harvest-platform/mandi-harvest-platform
docker compose up -d --build --wait
cd apps/mobile-web
npm ci
npm run web -- --port 8081
```

Open [CropCircle](http://localhost:8081). Register or use **demo@mandi.test** with **HarvestDemo26!** in local demo mode. The development defaults are public. Keep services private. For a production web bundle use `npm run build:web` followed by `python3 -m http.server 8081 --bind 127.0.0.1 --directory dist` instead of Expo dev. Use one server at a time. Stop infrastructure with `docker compose stop` in the application root.

The shell owns auth, settings, history, networking and local snapshots. Three Expo feature modules share one build. Price sources include illustrative seed values and unverified board samples. Live AGMARKNET requires a server key. Weather uses Open-Meteo without a key. Saved GPS coordinates take priority. Otherwise the server looks up the village or city and district through Open-Meteo geocoding. District estimates are labelled. If a forecast request fails, the app shows a saved forecast for the same area or an unavailable message. Estimates involve no payment.

## Daily mandi auction import

From `mandi-harvest-platform/mandi-harvest-platform` after Compose startup, trigger the same batch immediately with one command.

```bash
npm run ingest:csv
```

The CLI uses the running worker and its Compose credentials. No local package installation or API key is needed for this command. The worker also reads `infra/legacy-exports/daily_mandi_rates.csv` on startup and every day at **06:00 IST**. Replace the complete file before that time to simulate the next Java board export. The sample is fixed at 12 December 2026 and labelled **Demo · board CSV**. Replaying unchanged data reports `changed: 0` and emits no new price events.

### Live demonstration

1. Open Markets → Tomato. The bundled Chalai rate is ₹4,650 per quintal or ₹46.50/kg.
2. In a second terminal at the application root, run `npm run demo:jump`. This signs in as the development farmer, calls authenticated `POST /api/bff/simulate-event` with type `PRICE_JUMP`, then signs out. The sample Chalai price becomes ₹53.48/kg. The endpoint refuses production mode, other accounts and repeated jumps before a reset.
3. Run `npm run ingest:csv`. One updated row restores ₹46.50/kg. Watch the open dashboard refresh and inspect `docker compose logs --tail 12 event-worker` for MARKET_PRICE_UPDATED. Refresh again for an X-Cache HIT. Repeat the batch to show duplicate protection.
4. For the automated end-to-end check with default ports, run `npm ci --prefix services && node services/test/board-live.cjs` from the application root. This test changes and restores the bundled demo rate.

The primary path is Java-style export → validated CSV adapter → PostgreSQL. Existing seeds and last-known rows are readable while ingestion runs. The optional server-side AGMARKNET connector checks for missing daily crop coverage in the background. Provider downtime never blocks dashboard reads. No AI credentials or manual upload page are involved.

For local TypeScript development, run `npm ci` then `npm run ingest:csv` inside `services` with PostgreSQL and Redis on default local ports or supply DATABASE_URL and REDIS_URL. To check scheduled job output use `docker compose logs --tail 5 legacy-csv-ingestor`.

## Service shortcuts

- [API readiness](http://localhost:4000/ready) and [metrics](http://localhost:4000/metrics)
- [CDC connector and task](http://localhost:8083/connectors/mandi-postgres-connector/status)
- [Prometheus targets](http://localhost:9090/targets) and [alerts](http://localhost:9090/alerts)
- [Operator dashboard](http://localhost:3001/d/krishimandi) with local Grafana defaults admin / admin. Existing volumes or changed passwords may differ.

For the older per-kg feed, import the separate sample twice to demonstrate idempotency. Inspect the worker and storage without displaying profiles or credentials.

```bash
docker compose exec -T bff node scripts/legacy-csv-sync.js /feeds/demo-update.csv
docker compose logs --tail 10 event-worker
docker compose exec -T postgres psql -U mandi_user -d mandi_db -c "select id,kind from outbox order by id desc limit 8"
docker compose exec -T mongodb mongosh --quiet mandi_nosql --eval 'print(db.cdc_audit_feed.countDocuments())'
```

## Guide

[Environment and API](mandi-harvest-platform/mandi-harvest-platform/docs/API_SETUP.md) · [Architecture](mandi-harvest-platform/mandi-harvest-platform/docs/architecture.md) · [Checklist](mandi-harvest-platform/mandi-harvest-platform/docs/IMPLEMENTATION_STATUS.md) · [Results](mandi-harvest-platform/mandi-harvest-platform/docs/TEST_REPORT.md) · [Scoring](mandi-harvest-platform/mandi-harvest-platform/docs/SCORING_CRITERIA.md) · [Demo](mandi-harvest-platform/mandi-harvest-platform/docs/DEMO_SCRIPT.md) · [Slides](mandi-harvest-platform/mandi-harvest-platform/docs/PPT_CONTENT.md) · [Narration](mandi-harvest-platform/mandi-harvest-platform/docs/VIDEO_WALKTHROUGH.md)

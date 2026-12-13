# System Architecture & Enterprise Integration Strategy

The first diagram is the local demo architecture. The multi-region diagram is a target-state proposal; it is not provisioned by this repository. Open-Meteo supplies weather with snapshot and demo fallback. Prices retain their origin, including demo, unverified CSV and optional AGMARKNET.

## 1. End-to-End System Architecture (MFE, BFF, Polyglot DB, CDC & Observability)
```mermaid
flowchart TB
    subgraph Client["Cross-Platform Expo App (Web / iOS / Android)"]
        MFE1["MFE 1: Market Prices"]
        MFE2["MFE 2: Weather & Spray"]
        MFE3["MFE 3: Truck Pooling"]
    end

    Client <-->|REST + WebSocket Push| BFF["Node/TS BFF Service"]
    BFF <-->|X-Cache: HIT/MISS| Redis[("Redis Cache")]
    BFF -->|Transactional Writes| PG[("PostgreSQL (Profiles, Prices, Bookings)")]
    Board[Daily simulated Java board CSV] --> ACL[Scheduled CSV ingestor] --> PG
    ACL -->|After commit| Redis
    Optional[Optional AGMARKNET pull] -->|Background only| PG
    BFF -->|Weather warning outbox| PG
    BFF -->|Read Alerts & Feeds| Mongo[("MongoDB (Regional Alerts, Crop Logs)")]

    PG -->|WAL Logical Replication| Debezium["Debezium CDC Connector"]
    Debezium -->|Change Events| Kafka["Apache Kafka"]
    Kafka --> Worker["Event Worker Service"]
    Worker -->|Sync Audit & Feeds| Mongo
    Mongo -->|Pending projections polled each second| BFF

    BFF -->|Metrics| Prom
    Worker -->|Metrics| Prom["Prometheus + Alert Rules"]
    Prom --> Grafana["Grafana Dashboard"]
```

## 2. Proposed Multi-Region High-Availability & Peak-Load Auto-Scaling (Requirement #9)
```mermaid
flowchart LR
    Farmers["Rural Farmers (6 AM Harvest Peak)"] --> DNS["Anycast DNS + CDN Edge Cache"]
    DNS --> GW["API Gateway & Rate Limiter"]

    subgraph Region1["Primary Region (ap-south-1 Mumbai)"]
        BFF_A["BFF Auto-Scaling Group (HPA: 2 -> 20 Pods)"]
        Redis_A[("Redis Cluster Primary")]
        PG_A[("Postgres Primary")]
        Mongo_A[("MongoDB Replica Set")]
    end

    subgraph Region2["DR / Read Region (ap-south-2 Hyderabad)"]
        BFF_B["BFF Standby / Read Pods"]
        Redis_B[("Redis Read Replica")]
        PG_B[("Postgres Async Read Replica")]
        Mongo_B[("MongoDB Secondary")]
    end

    GW --> BFF_A
    GW -.->|Failover / Read Offload| BFF_B
    PG_A -->|Cross-Region Replication| PG_B
    Mongo_A -->|Oplog Sync| Mongo_B
    BFF_A --> PG_A
    BFF_A --> Mongo_A
    BFF_A --> Redis_A
    Redis_A -->|Replication| Redis_B
    BFF_B --> Redis_B
    BFF_B --> PG_B
    BFF_B --> Mongo_B
    PG_A --> CDC[Debezium] --> KA[Kafka replicated across zones]
    KA -->|MirrorMaker| KB[DR Kafka]
    PG_A --> Vault[Encrypted backups and WAL archive]
    Mongo_A --> Vault
    Vault -.->|Restore drills| PG_B
    Vault -.-> Mongo_B
```

## 3. Legacy Java / CSV Mandi Server Integration (Requirement #10)

The primary worker is `services/legacy-csv-ingestor/ingest.ts`. A read-only directory mount represents the file drop from a Java market board. SFTP and mTLS are proposed transport options. No government host is contacted by the CSV worker.

```mermaid
flowchart LR
    Java[Legacy Java market board] -.-> Bridge[Proposed SFTP or gateway]
    Bridge -.-> Drop[Daily CSV export]
    Drop --> ACL[CSV anti-corruption layer]
    ACL --> Validate[Validate date, aliases, ranges and units]
    Validate --> PG[(PostgreSQL mandi_prices)]
    PG --> Outbox[History and transactional outbox]
    Outbox --> Debezium --> Kafka --> Worker[Event worker]
    Worker --> Mongo[(MongoDB audit feed)]
    Mongo --> Dispatch[BFF dispatcher]
    Dispatch --> Redis[Redis invalidation]
    Redis --> WS[WebSocket hint and farmer refetch]
    API[Optional data.gov.in connector] -->|Background only| PG
    PG -->|Immediate persisted read| BFF[Dashboard]
```

### Batch contract and replay

- The worker reads `infra/legacy-exports/daily_mandi_rates.csv` on startup, at 06:00 IST and on demand via `npm run ingest:csv`. Failed reads or invalid batches retry every five minutes in scheduled mode. A valid unchanged file is a successful no-op. Publish complete files atomically. The bundled fixture has a fixed auction date.
- UTF-8 CSV headers are auction_date, market_name, crop, min_per_quintal, price_per_quintal, max_per_quintal and distance_km. All rows share a real nonfuture DD/MM/YYYY date. Only known market aliases are accepted. Duplicate normalized market/crop pairs, malformed fields and inverted price ranges reject the entire batch. Dividing rupees per quintal by 100 yields rupees per kilogram. Round to the nearest paise.
- One transaction upserts the sample markets in deterministic order. Older dates and identical tuples cannot replace newer or unchanged rows. The importer protects government prices. The older per-kg loader in `services/bff/scripts/legacy-csv-sync.js` cannot overwrite the daily board feed.
- Changed rows invoke the existing PostgreSQL price trigger. The transaction includes a LEGACY_IMPORT summary. Redis dashboard keys are invalidated after commit and again when the BFF dispatches Mongo projections. Redis failure leaves the database authoritative and TTL bounds stale cache entries.
- `services/bff/src/adapters/marketRateAdapter.ts` implements MarketRateSourceAdapter. Reads always use PostgreSQL behind the existing cache. The optional hourly sync uses DATA_GOV_API_KEY only on the server and skips crops with a current board batch. API rows retain their own source and district. Missing keys, timeouts and provider errors leave persisted results available.
- Seed prices load independently of the worker. The sample board is a simulation. The demo endpoint only updates the seeded Chalai Tomato record for the development account and does not accept arbitrary prices.

## 4. Feature boundaries

```mermaid
flowchart LR
    Shell[Expo shell and session] --> Prices[Market filters and freight]
    Shell --> Weather[Hourly guidance]
    Shell --> Trucks[Crates and cost]
    Prices --> Contract[Shared HTTP client and callbacks]
    Weather --> Contract
    Trucks --> Contract
    Contract --> API[Express BFF]
    API --> Shell
```

Each module defines view types, rendering and interactions. The shell owns requests, shared state, forms and navigation. One Expo release contains all three. There is no runtime federation.

## 5. Transaction and delivery

```mermaid
flowchart LR
    Write[Domain change] --> Tx[PostgreSQL transaction]
    Tx --> Inbox[Notice trigger]
    Inbox --> Outbox[Outbox]
    Tx --> Outbox
    Outbox --> WAL --> Debezium --> Kafka
    Kafka --> Worker --> Audit[Mongo unique eventId]
    Audit --> Dispatcher[BFF polls pending]
    Dispatcher --> WebSocket --> Client
    Client -->|Authenticated refetch and ack| Delivery[Mongo delivery]
```

Debezium captures actual committed changes. The worker retries through Kafka and container restarts. Outbox IDs deduplicate projections. A socket hint can repeat or be missed. The UI polls every 30 seconds. Receipt means a client fetched the notice, reading requires a separate action. A disconnected client may receive no hint.

## 6. Shared cache

```mermaid
flowchart LR
    Session[Authorized read] --> Lookup{Redis}
    Lookup -->|HIT| Response
    Lookup -->|MISS| Read[SQL dashboard or provider forecast]
    Read --> TTL[Set expiring key] --> Response
    Lookup -->|BYPASS| Read
    Booking[Committed slot or booking] --> Clear[Invalidate dashboard keys]
    Projection[Pending Mongo projection] --> Clear
```

Dashboard keys use request URL. Forecast keys group coordinates rounded to two decimals. Profile, inbox, private history and vehicle manifests never enter dashboard cache. Booking capacity is always checked in PostgreSQL.

## 7. Reserving crates

```mermaid
sequenceDiagram
    actor Farmer
    Farmer->>BFF: Slot, crates, crop and idempotency key
    BFF->>Postgres: Lock farmer transaction and check replay
    alt Existing identical request
      Postgres-->>BFF: Original booking
    else New request
      BFF->>Postgres: Conditional capacity decrement
      alt Insufficient or departed
        BFF-->>Farmer: Rollback and 409
      else Available
        BFF->>Postgres: Booking, outbox, notices and commit
        BFF->>Redis: Invalidate
        Postgres-->>Debezium: WAL
        Debezium->>Kafka: Outbox
        Kafka->>Worker: Consume
        Worker->>Mongo: Pending audit
        BFF->>Mongo: Poll
        BFF-->>Farmer: WebSocket refresh hint
      end
    end
```

## 8. Weather

```mermaid
flowchart LR
    Timer[15 minute monitor or dashboard read] --> Location[Profile or default coordinates]
    Location --> Cache{Forecast cached}
    Cache -->|No| Provider[Open-Meteo]
    Provider -->|Success| Snapshot[Mongo snapshot]
    Provider -->|Failure| Fallback[Stale snapshot or labelled demo]
    Cache -->|Yes| Hours[120 hours]
    Snapshot --> Hours
    Fallback --> Hours
    Hours --> Risk[Classify hourly spray conditions]
    Risk -->|First risk in 48h excluding stale| Warning[Deduplicated crop warning]
    Warning --> Outbox --> Kafka --> Mongo
```

Warnings describe weather uncertainty. Follow product labels and local advice. The app does not authorize pesticide application.

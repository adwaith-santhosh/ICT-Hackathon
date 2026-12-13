# Recording narration

Record a 3–5 minute browser and terminal walkthrough following DEMO_SCRIPT.md. Use the actual IDs, timestamps and provider labels on screen.

**0:00 — Farmer sign-up.** “I’m registering a farmer in Kerala. My saved crop controls price notifications. Coordinates are optional and I can type them instead of sharing GPS.”

**0:30 — Compare.** “These rates show their source. One quintal is 100 kilograms. I can compare modal prices, subtract estimated transport and other charges, and filter by distance. A refresh reuses shared data from Redis.”

**1:05 — Forecast.** “The app shows when this forecast was fetched. It checks the next 48 hours for rain or wind that might disrupt work. The hourly reasons help me plan, and product labels and local advice still apply.”

**1:35 — Book.** “I can request a pickup or join an existing truck. Each crate adds the displayed charge. The server checks capacity before confirming. Here’s the booking number. My notice is still available after a reload. Cancelling before departure restores space.”

**2:20 — Trace.** “PostgreSQL commits the booking and outbox together. Debezium reads the log. Kafka carries the event to a worker that records it in MongoDB. A refresh signal prompts the browser to fetch authorized data. Client acknowledgement and reading are separate.”

**3:00 — Integrate.** “This CSV represents a board export. Reprocessing identical rates leaves them unchanged. A production bridge could receive files over SFTP.”

**3:30 — Operate.** “Grafana queries Prometheus for health, latency and delivery outcomes. The workflow defines dependency, source and secret scans. The regional diagram shows a proposed recovery plan. Today’s demonstration runs locally.”

# Four-minute live walkthrough

Before starting, run README startup, confirm connector and task both say RUNNING, and open Grafana, DevTools Network, architecture preview and a terminal in the app root. Use a fresh browser session and a fictional email. Leave private headers, cookies and credentials off screen.

|Time|Action and talking point|
|---|---|
|0:00–0:30|Create a farmer with village Chalai and Tomato. Open Profile and save district, PIN and preferred market. Mention optional GPS.|
|0:30–1:05|Compare Banana prices. Switch ₹48/kg to ₹4800/quintal on sample Chalai data. Set 100 kg. Explain the freight estimate and source labels. Refresh twice and show X-Cache. Newly arriving events can invalidate the first read.|
|1:05–1:35|Open Weather. Read the source, timestamp and first upcoming potential window. Show rain, gusts and one unsuitable hour if present. Follow local guidance and product labels. Avoid promising a warning in clear weather.|
|1:35–2:20|Open Trucks. Choose a future shared slot or publish one with tomorrow’s IST date. Set crates, state the cost, confirm, and note the booking number. Observe the socket frame and inbox indicator. Open Alerts, mark read and reload. Show history, then cancel to restore capacity.|
|2:20–3:00|Run the README PostgreSQL, worker and Mongo queries. Point out the same outbox ID and the difference between a socket write and client acknowledgement. Show the connector status and refreshed capacity.|
|3:00–3:30|Choose Tomato. Run `npm run demo:jump` in the application root. Show Chalai rising to ₹53.48/kg, then `npm run ingest:csv` restoring ₹46.50/kg. Repeat to get zero changes. Show the board CSV label and worker logs.|
|3:30–4:10|Show Grafana cache and CDC charts, the CI workflow, and the proposed regional failover diagram. Close with a saved sale receipt and explain estimated net earnings.|

If internet access drops, use the already loaded dashboard. Offline copies are labelled and reservations require a server confirmation. No government API key or external messaging subscription is needed for this walkthrough.

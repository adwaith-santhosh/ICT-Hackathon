# Presentation outline

1. **Three decisions before harvest** — Where can I sell, when might rain interfere, and how can I share a truck? Use the three dashboard tabs as the visual.
2. **Compare earnings** — At ₹48/kg, 100 kg yields ₹4,800 gross. Five crates over 18 km cost an illustrative ₹135 at ₹1.50 per crate-km. Estimated net before other charges is ₹4,665. Label the example as sample data.
3. **Watch the next 48 hours** — Show hourly conditions and the five-day view. Explain forecast age, uncertainty and fallback labels.
4. **Share capacity safely** — Two farmers request two crates each from three available. Only one succeeds. Show the conditional SQL and idempotency key.
5. **Trace a reservation** — Use architecture diagrams 5 and 7. Booking 8 produced outbox 118 in the local test. Separate notice creation, attempted refresh, acknowledgement and reading.
6. **Operate and extend** — Show Grafana, CI and the repeat CSV import. Highlight the proposed regional failover plan. Next validation covers device testing, live government data and hosted scans.

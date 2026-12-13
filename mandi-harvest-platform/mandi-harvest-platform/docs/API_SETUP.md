# Setup and REST contract

From the nested application root copy .env.example to .env only if no file exists. Compose supplies local defaults. Never copy private values into Expo variables. Use Node 24. Set URL-safe POSTGRES_PASSWORD before first initialization. Changing this variable alone cannot rotate an initialized database. Set GRAFANA_PASSWORD before first start. DEMO_MODE controls seeding of the public login. Disabling it later leaves existing accounts intact. Use fresh credentials and private infrastructure outside local demos. Do not expose Kafka Connect, databases or local monitoring publicly.

## Providers

- Optional DATA_GOV_API_KEY belongs only to the BFF. Register at [OGD India](https://www.data.gov.in/), obtain an API key from the account dashboard, enable access to [daily mandi prices](https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi), save the key in .env and run `docker compose up -d bff`. No manual credential is required for sample data.
- The secondary adapter skips crops with a current board batch and requests https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070 in JSON pages of 100 up to 5000 per crop in Kerala hourly. Compare [resource metadata and fields](https://actions.liner.com/actions/data-gov-in). It reads state, district, market, commodity, arrival_date (DD/MM/YYYY), min_price, modal_price and max_price in ₹/quintal. Newer arrivals replace older ones. First same-day variety wins. Missing coordinates suppress freight estimates. Failed requests retain stored prices until next sync. No authenticated government response was tested.
- [Open-Meteo](https://open-meteo.com/en/docs) hourly forecasts use no key for this non-commercial demo. Review [provider terms](https://open-meteo.com/en/terms) before commercial use. RAIN_LIMIT (%) and WIND_LIMIT (km/h) configure warning thresholds. CACHE_TTL and WEATHER_TTL are positive seconds. Refresh the BFF and allow old keys to expire after changing thresholds.
- In-app delivery only. GPS requires permission and a secure web origin or localhost. No paid services or push credentials needed.

## Device routing

Set PORT_4000 or other PORT_number values in .env to change host ports. Containers use Docker service names. For Codespaces set ORIGINS to the exact HTTPS forwarded 8081 origin, then recreate the BFF. The shell derives the forwarded 4000 URL. Both routes must be accessible to the browser. Private forwarding can require a same-origin proxy. For a trusted LAN set BFF_BIND=0.0.0.0 and run `EXPO_PUBLIC_BFF_URL=http://YOUR_LAN_IP:4000 npm start` in apps/mobile-web. Android emulator uses 10.0.2.2, iOS simulator uses localhost. Prefer HTTPS for physical devices. Add the precise browser origin to ORIGINS if using LAN web. Restrict firewall access. Native builds may require a development client.

## JSON endpoints on port 4000

Send Content-Type application/json. POST /register takes name, village, crop, email and password (8–128 characters). POST /login takes email and password. Both return a token. Use Authorization header with Bearer followed by a space and the token. GET /health, /ready and /metrics are public. Other routes require a session. Errors return an error field and HTTP status. X-Request-ID correlates BFF logs. Successful creates return 200 or 201.

|Verb and path|Fields or result|
|---|---|
|GET /me|Profile, sales, bookings, manifest, active public requests, latest 100 notices|
|POST /profile|name, village, crop plus optional state, district, pin, farm, markets, lat, lon, weather, prices, transport, language. Replaces settings. Use strings, off disables a notice category|
|GET /api/bff/dashboard?crop=Tomato|Prices, history, available trucks, generatedAt. X-Cache reports HIT, MISS or BYPASS|
|GET /weather|Source, coordinates, fetch time, hours and warning|
|POST /slots|vehicle, capacity, pickup, market, time (YYYY-MM-DD HH:mm IST), cost per crate|
|POST /requests and /requests/close|crop, crates, pickup, market, time to post. id to close|
|POST /api/bff/bookings|truckSlotId, crates, crop and unique Idempotency-Key header. Reuse for same retry. Capacity conflict returns 409|
|POST /cancel|Booking id before departure|
|POST /sales|crop, market, kg, price per kg, freight, sold (YYYY-MM-DD)|
|POST /read and /ack|Notice id. Acknowledgement also accepts ids array|
|GET and POST /logs|Recent private field notes or add note|
|POST /api/bff/simulate-event|Demo account only in local demo mode. Optional type PRICE_JUMP raises the Chalai sample once. Use npm run ingest:csv to restore it.|
|POST /logout|Empty object revokes session|

WebSocket on the BFF root emits LIVE_ALERT refresh hints without account content. Fetch authorized data again. Local monitoring uses Grafana access controls. Do not put real personal data in pickup points, vehicle labels or demo forms.

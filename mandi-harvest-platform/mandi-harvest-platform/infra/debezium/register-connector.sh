#!/bin/sh
set -eu

BASE_URL="${DEBEZIUM_URL:-http://localhost:8083}"
CONNECTOR_NAME="mandi-postgres-connector"
CONFIG='{
  "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
  "database.hostname": "postgres",
  "database.port": "5432",
  "database.user": "mandi_user",
  "database.password": "mandi_password",
  "database.dbname": "mandi_db",
  "topic.prefix": "mandi",
  "table.include.list": "public.mandi_prices,public.bookings,public.truck_slots,public.regional_alert_events,public.outbox",
  "plugin.name": "pgoutput",
  "publication.autocreate.mode": "filtered",
  "decimal.handling.mode": "string",
  "time.precision.mode": "connect"
}'

if curl -fsS "$BASE_URL/connectors/$CONNECTOR_NAME" >/dev/null 2>&1; then
  curl -fsS -o /dev/null -X PUT \
    -H "Content-Type: application/json" \
    -d "$CONFIG" \
    "$BASE_URL/connectors/$CONNECTOR_NAME/config"
else
  curl -fsS -o /dev/null -X POST \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"$CONNECTOR_NAME\",\"config\":$CONFIG}" \
    "$BASE_URL/connectors"
fi

printf '\nConnector registration complete. Check status with: curl -fsS %s/connectors/%s/status\n' "$BASE_URL" "$CONNECTOR_NAME"

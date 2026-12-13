import { Kafka } from "kafkajs";
import { MongoClient } from "mongodb";
import pino from "pino";

const logger = pino({ level: "info" });
const kafka = new Kafka({
  clientId: "mandi-cdc-worker",
  brokers: (process.env.KAFKA_BROKERS || "localhost:9092").split(","),
});

const mongoClient = new MongoClient(
  process.env.MONGO_URL || "mongodb://localhost:27017/mandi_nosql",
);
const sourceTopics = [
  "mandi.public.outbox",
  "mandi.public.mandi_prices",
  "mandi.public.bookings",
  "mandi.public.truck_slots",
  "mandi.public.regional_alert_events",
];

function eventDate(value: unknown) {
  let date: Date;
  if (typeof value === "number") {
    date = new Date(value > 100_000_000_000_000 ? value / 1000 : value);
  } else if (typeof value === "string") {
    date = new Date(value);
  } else {
    throw new Error("CDC event has an invalid timestamp.");
  }
  if (Number.isNaN(date.getTime()))
    throw new Error("CDC event has an invalid timestamp.");
  return date;
}

async function ensureSourceTopics() {
  const admin = kafka.admin();
  await admin.connect();
  try {
    const existing = await admin.listTopics();
    const missing = sourceTopics.filter((topic) => !existing.includes(topic));
    if (missing.length)
      await admin.createTopics({
        topics: missing.map((topic) => ({
          topic,
          numPartitions: 1,
          replicationFactor: 1,
        })),
        waitForLeaders: true,
      });
  } finally {
    await admin.disconnect();
  }
}

async function run() {
  await mongoClient.connect();
  await ensureSourceTopics();
  if (process.env.CONNECT_URL) {
    const config = {
      ...JSON.parse(readFileSync("connector.json", "utf8")),
      "database.password": process.env.PG_PASSWORD,
    };
    const response = await fetch(
      process.env.CONNECT_URL + "/connectors/mandi-postgres-connector/config",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      },
    );
    if (!response.ok)
      throw Error("Connector configuration failed " + response.status);
  }
  const db = mongoClient.db();
  const consumer = kafka.consumer({ groupId: "mandi-cdc-group" });

  consumer.on(consumer.events.CRASH, () => {
    failures++;
    setTimeout(() => process.exit(1), 8000);
  });
  consumer.on(consumer.events.GROUP_JOIN, () => {
    joined = true;
  });
  consumer.on(consumer.events.DISCONNECT, () => {
    joined = false;
  });
  await consumer.connect();
  await consumer.subscribe({
    topics: sourceTopics,
    fromBeginning: true,
  });

  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => {
      if (!message.value) return;
      const event = JSON.parse(message.value.toString());
      const after = event?.payload?.after;
      if (!after) return;

      const eventId = topic.endsWith(".outbox")
        ? "outbox:" + after.id
        : `${topic}:${partition}:${message.offset}`;
      const feedEntry = {
        eventId,
        sourceTopic: topic,
        operation: event.payload.op,
        data: after,
        processedAt: new Date(),
      };
      await db
        .collection("cdc_audit_feed")
        .updateOne(
          { eventId },
          {
            $setOnInsert: { ...feedEntry, pending: topic.endsWith(".outbox") },
          },
          { upsert: true },
        );
      if (topic.endsWith(".regional_alert_events")) {
        await db.collection("regional_alerts").updateOne(
          { sourceEventId: eventId },
          {
            $set: {
              sourceEventId: eventId,
              type: after.type,
              severity: after.severity,
              message: after.message,
              createdAt: eventDate(after.created_at),
            },
          },
          { upsert: true },
        );
      }
      if (after.kind === "WEATHER_WARNING_CREATED") {
        await db
          .collection("regional_alerts")
          .updateOne(
            { sourceEventId: eventId },
            {
              $setOnInsert: {
                message: after.message,
                farmer: after.farmer_id,
                createdAt: new Date(),
              },
            },
            { upsert: true },
          );
      }
      if (after.kind === "LEGACY_IMPORT")
        await db
          .collection("ingestion")
          .updateOne(
            { eventId },
            { $setOnInsert: feedEntry },
            { upsert: true },
          );
      consumed++;
      logger.info({ topic, eventId, kind: after.kind }, "CDC projected");
    },
  });
}
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
let consumed = 0,
  failures = 0,
  joined = false,
  connected = false,
  published = 0;
async function probe() {
  const admin = kafka.admin();
  try {
    const response = await fetch(
      process.env.CONNECT_URL + "/connectors/mandi-postgres-connector/status",
      { signal: AbortSignal.timeout(5000) },
    );
    const status = (await response.json()) as any;
    await admin.connect();
    const offsets = await admin.fetchTopicOffsets(sourceTopics[0]);
    published = offsets.reduce((n, o) => n + Number(o.high), 0);
    connected =
      status.connector.state === "RUNNING" &&
      status.tasks[0]?.state === "RUNNING";
  } catch {
    connected = false;
  } finally {
    await admin.disconnect().catch(() => {});
    setTimeout(probe, 10000);
  }
}
createServer((req, res) => {
  const ready = joined && connected;
  if (req.url === "/ready") {
    res.writeHead(ready ? 200 : 503);
    res.end();
    return;
  }
  res.setHeader("Content-Type", "text/plain; version=0.0.4");
  res.end(
    "mandi_consumed_total " +
      consumed +
      "\nmandi_worker_failures_total " +
      failures +
      "\nmandi_outbox_high_watermark " +
      published +
      '\nmandi_ready{service="cdc"} ' +
      Number(ready) +
      "\n",
  );
}).listen(4100);
run()
  .then(probe)
  .catch((err) => {
    failures++;
    logger.error({ message: err.message });
    setTimeout(() => process.exit(1), 8000);
  });

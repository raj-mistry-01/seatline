import { Kafka, logLevel } from 'kafkajs';
import { Pool } from 'pg';
import { startKafkaWorker, ticketingTopic } from './kafka-worker';
import { ListingProjection } from './listing-projection';

async function main(): Promise<void> {
  const connectionString = process.env.PROJECTION_DATABASE_URL;
  if (!connectionString) {
    throw new Error('Set PROJECTION_DATABASE_URL before starting Projection.');
  }

  const brokers = (process.env.PROJECTION_KAFKA_BROKERS ?? 'localhost:9092')
    .split(',').map((broker) => broker.trim()).filter(Boolean);
  const groupId = process.env.PROJECTION_KAFKA_GROUP_ID?.trim() || 'seatline-projection';
  if (brokers.length === 0) {
    throw new Error('Set PROJECTION_KAFKA_BROKERS to at least one Kafka broker.');
  }

  const database = new Pool({ connectionString, connectionTimeoutMillis: 3000, statement_timeout: 10000 });
  database.on('error', () => console.error('An idle Projection PostgreSQL connection failed.'));
  const kafka = new Kafka({ clientId: 'seatline-projection', brokers, logLevel: logLevel.WARN });
  const consumer = kafka.consumer({ groupId });
  let shutdown: Promise<void> | undefined;

  const stop = (): Promise<void> => shutdown ??= (async () => {
    try {
      await consumer.disconnect();
    } finally {
      await database.end();
    }
  })();
  const requestStop = () => {
    void stop().catch((error: unknown) => {
      console.error('Projection shutdown failed.', error instanceof Error ? error.message : 'Unknown error.');
      process.exitCode = 1;
    });
  };

  try {
    const { rows: [target] } = await database.query<{ name: string; ready: boolean }>(
      "SELECT current_database() AS name, to_regclass('event_listings') IS NOT NULL AS ready",
    );
    if (target.name === 'discovery_test' || !target.ready) {
      throw new Error('Point PROJECTION_DATABASE_URL at a Discovery runtime database with the schema applied.');
    }

    consumer.on(consumer.events.CRASH, ({ payload }) => {
      if (!payload.restart) {
        process.exitCode = 1;
        requestStop();
      }
    });
    await startKafkaWorker(consumer, new ListingProjection(database));
    process.once('SIGINT', requestStop);
    process.once('SIGTERM', requestStop);
    console.log(`Projection subscribed to ${ticketingTopic} in group ${groupId}.`);
  } catch (error) {
    await stop();
    throw error;
  }
}

void main().catch((error: unknown) => {
  console.error('Projection failed to start.', error instanceof Error ? error.message : 'Unknown error.');
  process.exitCode = 1;
});

import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { Client } from 'pg';
import { expect, test } from 'vitest';

test('Ticketing can query its isolated PostgreSQL database and schema', async () => {
  if (!process.env.TICKETING_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }

  const connectionString = process.env.TICKETING_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/ticketing_test') {
    throw new Error('Set TICKETING_TEST_DATABASE_URL to the dedicated ticketing_test database.');
  }

  const client = new Client({ connectionString, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    const { rows } = await client.query(
      `SELECT current_database() AS database_name,
              to_regclass('events')::text AS events,
              to_regclass('bookings')::text AS bookings,
              to_regclass('outbox_events')::text AS outbox_events`,
    );
    expect(rows).toEqual([{
      database_name: 'ticketing_test',
      events: 'events',
      bookings: 'bookings',
      outbox_events: 'outbox_events',
    }]);
  } finally {
    await client.end();
  }
});

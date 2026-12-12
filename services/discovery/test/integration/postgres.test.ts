import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { Client } from 'pg';
import { expect, test } from 'vitest';

test('Discovery reads projected listings from discovery_test in a read-only session', async () => {
  if (!process.env.DISCOVERY_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }

  const connectionString = process.env.DISCOVERY_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/discovery_test') {
    throw new Error('Set DISCOVERY_TEST_DATABASE_URL to the dedicated discovery_test database.');
  }

  const client = new Client({ connectionString, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query(
      "SELECT current_database() AS name, current_setting('transaction_read_only') AS read_only",
    );
    expect(rows).toEqual([{ name: 'discovery_test', read_only: 'on' }]);
    const listings = await client.query('SELECT event_id, source_version FROM public.event_listings LIMIT 1');
    expect(listings.rows.length).toBeLessThanOrEqual(1);
    await client.query('ROLLBACK');
  } finally {
    await client.end();
  }
});

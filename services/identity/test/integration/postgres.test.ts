import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { Client } from 'pg';
import { expect, test } from 'vitest';

test('Identity can query its isolated PostgreSQL test database', async () => {
  if (!process.env.IDENTITY_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }

  const connectionString = process.env.IDENTITY_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/identity_test') {
    throw new Error('Set IDENTITY_TEST_DATABASE_URL to the dedicated identity_test database.');
  }

  const client = new Client({ connectionString, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    const { rows } = await client.query<{ database_name: string }>(
      'SELECT current_database() AS database_name',
    );
    expect(rows).toEqual([{ database_name: 'identity_test' }]);
  } finally {
    await client.end();
  }
});

import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../../src/app.module';
import { IdentityDatabase } from '../../src/identity.database';

const email = `registration-${randomUUID()}@example.test`;
const password = 'a long test-only password';
let database: Client | undefined;
let app: INestApplication | undefined;
let registrationUrl: string;

beforeAll(async () => {
  if (!process.env.IDENTITY_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }

  const connectionString = process.env.IDENTITY_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/identity_test') {
    throw new Error('Set IDENTITY_TEST_DATABASE_URL to the dedicated identity_test database.');
  }

  database = new Client({ connectionString, connectionTimeoutMillis: 3000 });
  await database.connect();
  const schema = await database.query<{ users_table: string | null }>(
    "SELECT to_regclass('users') AS users_table",
  );
  expect(schema.rows[0].users_table).toBe('users');

  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(IdentityDatabase)
    .useValue(database)
    .compile();
  app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  registrationUrl = `${await app.getUrl()}/api/auth/register`;
});

afterAll(async () => {
  try {
    await app?.close();
    await database?.query('DELETE FROM users WHERE lower(email) = $1', [email]);
  } finally {
    await database?.end();
  }
});

test('registers a new attendee and stores a password hash', async () => {
  const response = await fetch(registrationUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, role: 'admin' }),
  });

  expect(response.status).toBe(201);
  const body = await response.json();
  expect(body).toEqual({ id: expect.any(String), email, role: 'attendee' });

  const result = await database!.query<{ role: string; password_hash: string }>(
    'SELECT role, password_hash FROM users WHERE id = $1',
    [body.id],
  );
  expect(result.rows[0].role).toBe('attendee');
  expect(result.rows[0].password_hash).toBeTruthy();
  expect(result.rows[0].password_hash).not.toBe(password);
});

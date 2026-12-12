import 'reflect-metadata';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { TicketingDatabase } from '../../src/ticketing.database';

const signingKeys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const eventCodes: string[] = [];
let database: Pool | undefined;
let app: INestApplication | undefined;
let eventsUrl: string;

beforeAll(async () => {
  if (!process.env.TICKETING_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }
  const connectionString = process.env.TICKETING_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/ticketing_test') {
    throw new Error('Set TICKETING_TEST_DATABASE_URL to the dedicated ticketing_test database.');
  }

  database = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  const { rows } = await database.query('SELECT current_database() AS name');
  expect(rows).toEqual([{ name: 'ticketing_test' }]);
  const publicKey = signingKeys.publicKey.export({ format: 'der', type: 'spki' });
  vi.stubEnv('TICKETING_JWT_PUBLIC_KEY', publicKey.toString('base64'));

  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TicketingDatabase)
    .useValue(database)
    .compile();
  app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  eventsUrl = `${await app.getUrl()}/api/events`;
}, 15000);

afterAll(async () => {
  try {
    await app?.close();
    if (eventCodes.length) {
      await database?.query(
        'DELETE FROM outbox_events WHERE aggregate_id IN (SELECT id FROM events WHERE code = ANY($1::text[]))',
        [eventCodes],
      );
      await database?.query('DELETE FROM events WHERE code = ANY($1::text[])', [eventCodes]);
    }
  } finally {
    vi.unstubAllEnvs();
    await database?.end();
  }
});

function issueToken(role: 'admin' | 'attendee', expiresIn = 900): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const claims = encode({
    iss: 'seatline-identity', aud: 'seatline-api', sub: randomUUID(), role,
    iat: issuedAt, exp: issuedAt + expiresIn,
  });
  const message = `${header}.${claims}`;
  const signature = sign('RSA-SHA256', Buffer.from(message), signingKeys.privateKey).toString('base64url');
  return `${message}.${signature}`;
}

function eventInput() {
  const code = `TEST-${randomUUID()}`;
  eventCodes.push(code);
  return {
    code, name: 'Evening concert', venue: 'City Hall', category: 'Music',
    startsAt: '2030-10-01T18:30:00.000Z', ticketPricePaise: 50000, availableSeats: 80,
  };
}

function postEvent(event: ReturnType<typeof eventInput>, token?: string) {
  return fetch(eventsUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(event),
  });
}

test('returns 401 for invalid bearer tokens without creating an event', async () => {
  const invalid = ['not-a-jwt', issueToken('admin', -60)];
  const event = eventInput();
  for (const token of invalid) {
    expect((await postEvent(event, token)).status).toBe(401);
  }
  expect((await postEvent(event)).status).toBe(401);
  expect((await database!.query('SELECT id FROM events WHERE code = $1', [event.code])).rows).toEqual([]);
});

test('returns 403 for a valid attendee token without creating an event', async () => {
  const event = eventInput();
  expect((await postEvent(event, issueToken('attendee'))).status).toBe(403);
  expect((await database!.query('SELECT id FROM events WHERE code = $1', [event.code])).rows).toEqual([]);
});

test('creates the event and its outbox record for a valid admin token', async () => {
  const event = eventInput();
  const response = await postEvent(event, issueToken('admin'));
  expect(response.status).toBe(201);
  const created = await response.json();
  expect(created).toEqual({ ...event, id: expect.any(String), listingVersion: 1 });

  const { rows } = await database!.query(
    `SELECT events.id AS event_id, outbox_events.event_type, outbox_events.payload
     FROM events JOIN outbox_events ON outbox_events.aggregate_id = events.id
     WHERE events.code = $1`,
    [event.code],
  );
  expect(rows).toEqual([{ event_id: created.id, event_type: 'EventCreated', payload: created }]);
});

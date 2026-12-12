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
      await database?.query('DELETE FROM bookings WHERE event_id IN (SELECT id FROM events WHERE code = ANY($1::text[]))', [
        eventCodes,
      ]);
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

function requestEvent(method: string, path: string, token?: string, body?: object) {
  return fetch(`${eventsUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function postEvent(event: ReturnType<typeof eventInput>, token?: string) {
  return requestEvent('POST', '', token, event);
}

async function createEvent(token: string, event = eventInput()) {
  const response = await postEvent(event, token);
  expect(response.status).toBe(201);
  return response.json() as Promise<ReturnType<typeof eventInput> & { id: string; listingVersion: number }>;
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

test('rejects duplicate event codes on create and update without changing the listing', async () => {
  const admin = issueToken('admin');
  const first = await createEvent(admin);
  const second = await createEvent(admin);

  expect((await postEvent({ ...first, name: 'Duplicate' }, admin)).status).toBe(409);
  const update = await requestEvent('PUT', `/${second.id}`, admin, { ...second, code: first.code });
  expect(update.status).toBe(409);

  const { rows } = await database!.query(
    `SELECT events.code, events.listing_version, outbox_events.event_type
     FROM events JOIN outbox_events ON outbox_events.aggregate_id = events.id
     WHERE events.id = $1`,
    [second.id],
  );
  expect(rows).toEqual([{ code: second.code, listing_version: '1', event_type: 'EventCreated' }]);
});

test('updates event details and adds seats without losing concurrent additions', async () => {
  const admin = issueToken('admin');
  const event = await createEvent(admin);
  const edited = { ...event, name: 'Updated concert', startsAt: '2030-10-02T18:30:00.000Z' };
  const updated = await requestEvent('PUT', `/${event.id}`, admin, { ...edited, availableSeats: 1 });
  expect(updated.status).toBe(200);
  expect(await updated.json()).toEqual({ ...edited, listingVersion: 2 });

  const additions = await Promise.all([
    requestEvent('POST', `/${event.id}/add-seats`, admin, { seats: 10 }),
    requestEvent('POST', `/${event.id}/add-seats`, admin, { seats: 5 }),
  ]);
  expect(additions.map((response) => response.status)).toEqual([200, 200]);
  expect((await requestEvent('POST', `/${event.id}/add-seats`, admin, { seats: 0 })).status).toBe(400);
  const { rows } = await database!.query(
    `SELECT outbox.event_type, outbox.payload
     FROM outbox_events AS outbox WHERE aggregate_id = $1
     ORDER BY (payload->>'listingVersion')::bigint`,
    [event.id],
  );
  expect(rows.map(({ event_type }) => event_type)).toEqual([
    'EventCreated', 'EventUpdated', 'EventSeatsAdded', 'EventSeatsAdded',
  ]);
  expect(rows[3].payload).toEqual({ ...edited, availableSeats: 95, listingVersion: 4 });
});

test('deletes an event and preserves booking history while cancelling confirmed bookings', async () => {
  const admin = issueToken('admin');
  const event = await createEvent(admin);
  const { rows: [confirmed] } = await database!.query(
    `INSERT INTO bookings (event_id, user_id, ticket_count, total_price_paise, idempotency_key)
     VALUES ($1, $2, 2, 100000, $3) RETURNING id, booked_at, user_id`,
    [event.id, randomUUID(), randomUUID()],
  );
  const { rows: [previous] } = await database!.query(
    `INSERT INTO bookings (event_id, user_id, ticket_count, total_price_paise, idempotency_key,
                          status, cancelled_at, cancellation_reason)
     VALUES ($1, $2, 1, 50000, $3, 'cancelled', CURRENT_TIMESTAMP, 'attendee_cancelled')
     RETURNING id, cancelled_at`,
    [event.id, randomUUID(), randomUUID()],
  );

  expect((await requestEvent('DELETE', `/${event.id}`, issueToken('attendee'))).status).toBe(403);
  expect((await requestEvent('DELETE', `/${event.id}`, admin)).status).toBe(204);
  expect((await requestEvent('DELETE', `/${event.id}`, admin)).status).toBe(404);
  expect((await requestEvent('POST', `/${event.id}/add-seats`, admin, { seats: 1 })).status).toBe(404);

  const bookings = await database!.query(
    'SELECT id, user_id, status, cancellation_reason, cancelled_at, booked_at, total_price_paise FROM bookings WHERE event_id = $1',
    [event.id],
  );
  expect(bookings.rows).toHaveLength(2);
  expect(bookings.rows.find((booking) => booking.id === confirmed.id)).toMatchObject({
    user_id: confirmed.user_id, status: 'cancelled', cancellation_reason: 'event_cancelled',
    cancelled_at: expect.any(Date), booked_at: confirmed.booked_at, total_price_paise: '100000',
  });
  expect(bookings.rows.find((booking) => booking.id === previous.id)).toMatchObject({
    status: 'cancelled', cancellation_reason: 'attendee_cancelled', cancelled_at: previous.cancelled_at,
  });

  const deleted = await database!.query('SELECT deleted_at, listing_version FROM events WHERE id = $1', [event.id]);
  expect(deleted.rows).toEqual([{ deleted_at: expect.any(Date), listing_version: '2' }]);
  const outbox = await database!.query('SELECT payload FROM outbox_events WHERE aggregate_id = $1 AND event_type = $2', [
    event.id, 'EventDeleted',
  ]);
  expect(outbox.rows).toEqual([{ payload: { id: event.id, listingVersion: 2, deleted: true } }]);
});

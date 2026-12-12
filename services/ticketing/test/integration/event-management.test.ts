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
let apiUrl: string;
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
  apiUrl = `${await app.getUrl()}/api`;
  eventsUrl = `${apiUrl}/events`;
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

function issueToken(role: 'admin' | 'attendee', expiresIn = 900, userId = randomUUID()): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const claims = encode({
    iss: 'seatline-identity', aud: 'seatline-api', sub: userId, role,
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

test('lists matching events directly from Ticketing with admin access and cancellation status', async () => {
  const admin = issueToken('admin');
  const input = eventInput();
  const first = await createEvent(admin, { ...input, name: `${input.code} Opening night` });
  const next = await createEvent(admin, {
    ...eventInput(), name: `${input.code} Closing night`, startsAt: '2030-10-03T18:30:00.000Z',
  });
  const path = `/manage?q=${input.code}&limit=1`;
  expect((await requestEvent('GET', path)).status).toBe(401);
  expect((await requestEvent('GET', path, issueToken('attendee'))).status).toBe(403);
  expect((await requestEvent('GET', '/manage?limit=0', admin)).status).toBe(400);

  const initial = await requestEvent('GET', path, admin);
  expect(initial.status).toBe(200);
  expect(await initial.json()).toEqual({ events: [{ ...next, cancelled: false }], hasMore: true });
  expect((await requestEvent('DELETE', `/${first.id}`, admin)).status).toBe(204);
  const second = await requestEvent('GET', `${path}&offset=1`, admin);
  expect(await second.json()).toEqual({
    events: [{ ...first, listingVersion: first.listingVersion + 1, cancelled: true }], hasMore: false,
  });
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
  const userId = randomUUID();
  const attendee = issueToken('attendee', 900, userId);
  const booked = await book(event.id, attendee, randomUUID(), 2);
  expect(booked.status).toBe(201);
  const confirmed = await booked.json();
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
    user_id: userId, status: 'cancelled', cancellation_reason: 'event_cancelled',
    cancelled_at: expect.any(Date), booked_at: new Date(confirmed.bookedAt), total_price_paise: '100000',
  });
  expect(bookings.rows.find((booking) => booking.id === previous.id)).toMatchObject({
    status: 'cancelled', cancellation_reason: 'attendee_cancelled', cancelled_at: previous.cancelled_at,
  });
  const history = await fetch(`${apiUrl}/bookings/me`, { headers: { Authorization: `Bearer ${attendee}` } });
  expect(history.status).toBe(200);
  expect(await history.json()).toEqual([expect.objectContaining({
    id: confirmed.id, eventId: event.id, status: 'cancelled', cancellationReason: 'event_cancelled', canCancel: false,
  })]);
  const notices = (token?: string) => fetch(`${apiUrl}/bookings/me/notifications`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  expect((await notices()).status).toBe(401);
  expect((await notices(admin)).status).toBe(403);
  expect(await (await notices(issueToken('attendee'))).json()).toEqual([]);
  expect(await (await notices(attendee)).json()).toEqual([
    { id: confirmed.id, eventName: event.name, cancelledAt: expect.any(String) },
  ]);

  const deleted = await database!.query('SELECT deleted_at, listing_version FROM events WHERE id = $1', [event.id]);
  expect(deleted.rows).toEqual([{ deleted_at: expect.any(Date), listing_version: '3' }]);
  const outbox = await database!.query('SELECT payload FROM outbox_events WHERE aggregate_id = $1 AND event_type = $2', [
    event.id, 'EventDeleted',
  ]);
  expect(outbox.rows).toEqual([{ payload: { id: event.id, listingVersion: 3, deleted: true } }]);
});

function book(eventId: string, token: string, key: string, tickets = 1) {
  return fetch(`${eventsUrl}/${eventId}/book`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ tickets }),
  });
}

function cancel(bookingId: string, token: string) {
  return fetch(`${apiUrl}/bookings/${bookingId}/cancel`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` },
  });
}

async function bookingState(eventId: string) {
  const { rows } = await database!.query(
    `SELECT available_seats, listing_version,
            (SELECT count(*)::int FROM bookings WHERE event_id = events.id) AS booking_count,
            (SELECT count(*)::int FROM outbox_events WHERE aggregate_id = events.id) AS outbox_count
     FROM events WHERE id = $1`,
    [eventId],
  );
  return rows[0];
}

test('allows only one attendee to book the last ticket and writes one availability update', async () => {
  const event = await createEvent(issueToken('admin'), { ...eventInput(), availableSeats: 1 });
  const responses = await Promise.all([
    book(event.id, issueToken('attendee'), randomUUID()),
    book(event.id, issueToken('attendee'), randomUUID()),
  ]);

  expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  const accepted = responses.find(({ status }) => status === 201)!;
  expect(await accepted.json()).toMatchObject({
    eventId: event.id, ticketCount: 1, totalPricePaise: 50000, status: 'confirmed',
  });
  expect(await bookingState(event.id)).toEqual({
    available_seats: 0, listing_version: '2', booking_count: 1, outbox_count: 2,
  });
});

test('returns the original booking for concurrent retries and rejects a changed ticket count', async () => {
  const event = await createEvent(issueToken('admin'));
  const attendee = issueToken('attendee');
  const key = randomUUID();
  const responses = await Promise.all([book(event.id, attendee, key, 2), book(event.id, attendee, key, 2)]);
  expect(responses.map(({ status }) => status)).toEqual([201, 201]);
  const [first, retry] = await Promise.all(responses.map((response) => response.json()));
  expect(retry).toEqual(first);
  expect(first).toMatchObject({ id: expect.any(String), ticketCount: 2, totalPricePaise: 100000 });
  const anotherEvent = await createEvent(issueToken('admin'));
  expect((await book(anotherEvent.id, attendee, key, 2)).status).toBe(409);
  expect((await book(event.id, attendee, key, 3)).status).toBe(409);
  expect(await bookingState(event.id)).toEqual({
    available_seats: 78, listing_version: '2', booking_count: 1, outbox_count: 2,
  });
});

test('shows only the caller’s bookings and restores tickets exactly once when cancellation races', async () => {
  const event = await createEvent(issueToken('admin'));
  const ownerId = randomUUID();
  const attendee = issueToken('attendee', 900, ownerId);
  const otherAttendee = issueToken('attendee');
  const response = await book(event.id, attendee, randomUUID(), 2);
  expect(response.status).toBe(201);
  const booking = await response.json();
  expect(booking).toMatchObject({ userId: ownerId, status: 'confirmed' });

  const myBookings = (token: string) => fetch(`${apiUrl}/bookings/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const mine = await myBookings(attendee);
  expect(mine.status).toBe(200);
  expect(await mine.json()).toEqual([expect.objectContaining({ id: booking.id, eventName: event.name, canCancel: true })]);
  const other = await myBookings(otherAttendee);
  expect(other.status).toBe(200);
  expect(await other.json()).toEqual([]);
  expect((await cancel(booking.id, otherAttendee)).status).toBe(404);

  const cancellations = await Promise.all([cancel(booking.id, attendee), cancel(booking.id, attendee)]);
  expect(cancellations.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(await (await myBookings(attendee)).json()).toEqual([expect.objectContaining({
    id: booking.id, status: 'cancelled', cancellationReason: 'attendee_cancelled', canCancel: false,
  })]);
  expect(await (await fetch(`${apiUrl}/bookings/me/notifications`, {
    headers: { Authorization: `Bearer ${attendee}` },
  })).json()).toEqual([]);
  expect(await bookingState(event.id)).toEqual({
    available_seats: 80, listing_version: '3', booking_count: 1, outbox_count: 3,
  });
});

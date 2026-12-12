import 'reflect-metadata';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { AppModule } from '../../src/app.module';
import { DiscoveryDatabase } from '../../src/discovery.database';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const id = { first: randomUUID(), second: randomUUID(), expired: randomUUID(), deleted: randomUUID() };
const tomorrow = new Date(Date.now() + 86400000).toISOString();
const nextDay = new Date(Date.now() + 172800000).toISOString();
let database: Pool | undefined;
let app: INestApplication | undefined;
let baseUrl: string;

beforeAll(async () => {
  if (!process.env.DISCOVERY_TEST_DATABASE_URL && existsSync('.env.test.local')) loadEnvFile('.env.test.local');
  const connectionString = process.env.DISCOVERY_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/discovery_test') {
    throw new Error('Set DISCOVERY_TEST_DATABASE_URL to the dedicated discovery_test database.');
  }
  database = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  expect((await database.query('SELECT current_database() AS name')).rows).toEqual([{ name: 'discovery_test' }]);
  await database.query(
    `INSERT INTO public.event_listings
       (event_id, event_code, name, venue, category, starts_at, ticket_price_paise, available_seats, source_version, deleted_at)
     VALUES ($1, 'DEMO-A', 'Evening Concert', 'City Hall', 'Music', $5, 50000, 20, 1, NULL),
            ($2, 'DEMO-B', 'Morning Concert', 'River Arena', 'Music', $6, 80000, 0, 2, NULL),
            ($3, 'DEMO-C', 'Past Concert', 'City Hall', 'Music', CURRENT_TIMESTAMP - INTERVAL '1 day', 45000, 20, 1, NULL),
            ($4, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 3, CURRENT_TIMESTAMP)`,
    [id.first, id.second, id.expired, id.deleted, tomorrow, nextDay],
  );
  vi.stubEnv('DISCOVERY_JWT_PUBLIC_KEY', keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64'));
  vi.stubEnv('DISCOVERY_REDIS_URL', '');
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DiscoveryDatabase).useValue(database).compile();
  app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
}, 15000);

afterAll(async () => {
  try {
    if (app) {
      await app.close();
      await database?.query('DELETE FROM public.event_listings WHERE event_id = ANY($1::uuid[])', [Object.values(id)]);
    }
  } finally {
    vi.unstubAllEnvs();
    await database?.end();
  }
});

function token(): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({ iss: 'seatline-identity', aud: 'seatline-api', sub: randomUUID(),
    role: 'attendee', exp: Math.floor(Date.now() / 1000) + 900,
  })).toString('base64url');
  const message = `${header}.${claims}`;
  return `${message}.${sign('RSA-SHA256', Buffer.from(message), keys.privateKey).toString('base64url')}`;
}

function get(path: string, accessToken?: string) {
  return fetch(`${baseUrl}/api/events${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
}

test('requires a valid Identity token to list events', async () => {
  expect((await get('')).status).toBe(401);
  expect((await get('', 'invalid-token')).status).toBe(401);
});

test('lists upcoming and non-deleted events in start order, including sold-out listings', async () => {
  const response = await get('', token());
  expect(response.status).toBe(200);
  const listings = (await response.json()) as Array<{ id: string }>;
  expect(listings.filter((listing) => Object.values(id).includes(listing.id))).toEqual([
    { id: id.first, code: 'DEMO-A', name: 'Evening Concert', venue: 'City Hall', category: 'Music',
      startsAt: tomorrow, ticketPricePaise: 50000, availableSeats: 20, listingVersion: 1 },
    { id: id.second, code: 'DEMO-B', name: 'Morning Concert', venue: 'River Arena', category: 'Music',
      startsAt: nextDay, ticketPricePaise: 80000, availableSeats: 0, listingVersion: 2 },
  ]);
});

test('combines text, category, price, and date filters in authenticated search', async () => {
  expect((await get('/search')).status).toBe(401);
  const filters = new URLSearchParams({ name: 'cOnCErT', venue: 'HALL', category: 'music',
    startsFrom: tomorrow, startsTo: tomorrow, minPricePaise: '50000', maxPricePaise: '50000' });
  const response = await get(`/search?${filters}`, token());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([expect.objectContaining({ id: id.first })]);
  const byPrice = await get('/search?minPricePaise=80000', token());
  expect((await byPrice.json() as Array<{ id: string }>).filter((listing) => Object.values(id).includes(listing.id)))
    .toEqual([expect.objectContaining({ id: id.second })]);
  const byName = await get('/search?name=morning', token());
  expect(await byName.json()).toEqual([expect.objectContaining({ id: id.second })]);
});

test('returns one authenticated upcoming listing and hides past, deleted, and unknown events', async () => {
  const access = token();
  expect((await get(`/${id.first}`)).status).toBe(401);
  const soldOut = await get(`/${id.second}`, access);
  expect(soldOut.status).toBe(200);
  expect(await soldOut.json()).toEqual({
    id: id.second, code: 'DEMO-B', name: 'Morning Concert', venue: 'River Arena', category: 'Music',
    startsAt: nextDay, ticketPricePaise: 80000, availableSeats: 0, listingVersion: 2,
  });
  for (const hidden of [id.expired, id.deleted, randomUUID()]) {
    expect((await get(`/${hidden}`, access)).status).toBe(404);
  }
});

test('rejects invalid or reversed search ranges', async () => {
  const access = token();
  expect((await get('/search?minPricePaise=80000&maxPricePaise=40000', access)).status).toBe(400);
  expect((await get('/search?startsFrom=2030-02-30', access)).status).toBe(400);
});

function graphql(query: string, accessToken?: string) {
  return fetch(`${baseUrl}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    body: JSON.stringify({ query }),
  });
}

test('requires an Identity token for GraphQL queries', async () => {
  const response = await graphql('{ events { id } }');
  expect(await response.json()).toMatchObject({ errors: [{ message: 'A valid bearer access token is required.' }] });
});

test('GraphQL listing and filtered search return the same results as REST', async () => {
  const access = token();
  const fields = 'id code name venue category startsAt ticketPricePaise availableSeats listingVersion';
  const upcoming = await (await get('?limit=10', access)).json();
  const matching = await (await get('/search?name=morning&minPricePaise=80000', access)).json();
  const response = await graphql(`{
    events(limit: 10) { ${fields} }
    searchEvents(name: "morning", minPricePaise: 80000) { ${fields} }
  }`, access);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: { events: upcoming, searchEvents: matching } });
});

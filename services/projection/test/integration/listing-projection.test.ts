import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { ListingProjection, ListingSnapshot } from '../../src/listing-projection';

const listingIds: string[] = [];
let database: Pool | undefined;
let projection: ListingProjection;

beforeAll(async () => {
  if (!process.env.PROJECTION_TEST_DATABASE_URL && existsSync('.env.test.local')) {
    loadEnvFile('.env.test.local');
  }
  const connectionString = process.env.PROJECTION_TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname !== '/discovery_test') {
    throw new Error('Set PROJECTION_TEST_DATABASE_URL to the dedicated discovery_test database.');
  }

  database = new Pool({ connectionString, connectionTimeoutMillis: 3000 });
  const { rows } = await database.query(
    "SELECT current_database() AS name, to_regclass('event_listings') IS NOT NULL AS schema_ready",
  );
  expect(rows).toEqual([{ name: 'discovery_test', schema_ready: true }]);
  projection = new ListingProjection(database);
});

afterAll(async () => {
  try {
    if (listingIds.length) {
      await database?.query('DELETE FROM event_listings WHERE event_id = ANY($1::uuid[])', [listingIds]);
    }
  } finally {
    await database?.end();
  }
});

function listing(): ListingSnapshot {
  const id = randomUUID();
  listingIds.push(id);
  return {
    id,
    code: `TEST-${id}`,
    name: 'Evening concert',
    venue: 'City Hall',
    category: 'Music',
    startsAt: '2030-10-01T18:30:00.000Z',
    ticketPricePaise: 50000,
    availableSeats: 20,
    listingVersion: 1,
  };
}

async function readListing(id: string) {
  const { rows: [row] } = await database!.query('SELECT * FROM event_listings WHERE event_id = $1', [id]);
  return row;
}

test('creates a listing and applies a newer Ticketing snapshot', async () => {
  const initial = listing();
  expect(await projection.apply(initial)).toBe('applied');
  expect(await readListing(initial.id)).toEqual({
    event_id: initial.id,
    event_code: initial.code,
    name: initial.name,
    venue: initial.venue,
    category: initial.category,
    starts_at: new Date(initial.startsAt),
    ticket_price_paise: '50000',
    available_seats: 20,
    source_version: '1',
    deleted_at: null,
  });

  expect(await projection.apply({ ...initial, availableSeats: 25, listingVersion: 2 })).toBe('applied');
  expect(await readListing(initial.id)).toMatchObject({ available_seats: 25, source_version: '2' });
});

test('ignores duplicate and older snapshots without changing the listing', async () => {
  const initial = listing();
  expect(await projection.apply({ ...initial, availableSeats: 25, listingVersion: 2 })).toBe('applied');
  expect(await projection.apply({ ...initial, availableSeats: 99, listingVersion: 2 })).toBe('ignored');
  expect(await projection.apply(initial)).toBe('ignored');
  expect(await readListing(initial.id)).toMatchObject({ available_seats: 25, source_version: '2' });
});

test('keeps a deletion marker when it arrives before the older snapshot', async () => {
  const initial = listing();
  expect(await projection.apply({ id: initial.id, listingVersion: 2, deleted: true })).toBe('applied');
  expect(await projection.apply(initial)).toBe('ignored');
  expect(await readListing(initial.id)).toMatchObject({
    event_code: null,
    source_version: '2',
    deleted_at: expect.any(Date),
  });
});

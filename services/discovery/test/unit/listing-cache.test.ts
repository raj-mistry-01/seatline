import { expect, test, vi } from 'vitest';
import type { DiscoveryDatabase } from '../../src/discovery.database';
import { ListingsService, type EventListing } from '../../src/services/listings.service';

const page = { limit: 10, offset: 0 };
const listing: EventListing = {
  id: '5ee1f958-7ce0-4b76-a9e2-960775e9923e', code: 'TEST-EVENT', name: 'Concert',
  venue: 'City Hall', category: 'Music', startsAt: new Date(Date.now() + 86400000).toISOString(),
  ticketPricePaise: 50000, availableSeats: 25, listingVersion: 1,
};

function fixture() {
  const read = vi.fn<(key: string) => Promise<EventListing[] | null>>().mockResolvedValue(null);
  const write = vi.fn<(key: string, items: EventListing[], ttl: number) => Promise<void>>().mockResolvedValue(undefined);
  const query = vi.fn().mockResolvedValue({ rows: [listing] });
  const service = new ListingsService({ query } as unknown as DiscoveryDatabase, { read, write });
  return { service, read, write, query };
}

test('caches the first read and uses Redis for a repeated page until expiry', async () => {
  const { service, read, write, query } = fixture();
  expect(await service.list(page)).toEqual([listing]);
  expect(write).toHaveBeenCalledWith('seatline:discovery:v1:upcoming:10:0', [listing], 15);

  read.mockResolvedValueOnce([listing]);
  expect(await service.list(page)).toEqual([listing]);
  expect(query).toHaveBeenCalledTimes(1);

  await service.list(page);
  expect(query).toHaveBeenCalledTimes(2);
});

test('falls back to PostgreSQL if Redis reads or writes fail', async () => {
  const { service, read, write, query } = fixture();
  read.mockRejectedValue(new Error('Redis unavailable'));
  write.mockRejectedValue(new Error('Redis unavailable'));

  expect(await service.list(page)).toEqual([listing]);
  expect(query).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledOnce();
});

test('refreshes cached results if a listed event has already started', async () => {
  const { service, read, query } = fixture();
  read.mockResolvedValue([{ ...listing, startsAt: new Date(Date.now() - 1000).toISOString() }]);

  expect(await service.list(page)).toEqual([listing]);
  expect(read).toHaveBeenCalledOnce();
  expect(query).toHaveBeenCalledOnce();
});

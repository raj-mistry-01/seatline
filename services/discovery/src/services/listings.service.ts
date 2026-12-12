import { Inject, Injectable } from '@nestjs/common';
import { DiscoveryDatabase } from '../discovery.database';
import { ListingCache } from './listing-cache';
import type { Page, SearchOptions } from './listing-options';

export type EventListing = {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPricePaise: number;
  availableSeats: number;
  listingVersion: number;
};

function substringPattern(text?: string): string | null {
  return text === undefined ? null : `%${text.replace(/[!%_]/g, '!$&')}%`;
}

const upcomingListings = `SELECT event_id AS id, event_code AS code, name, venue, category,
  to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startsAt",
  ticket_price_paise::float8 AS "ticketPricePaise", available_seats AS "availableSeats",
  source_version::float8 AS "listingVersion"
  FROM public.event_listings
  WHERE deleted_at IS NULL AND starts_at > CURRENT_TIMESTAMP`;

@Injectable()
export class ListingsService {
  constructor(
    @Inject(DiscoveryDatabase) private readonly database: DiscoveryDatabase,
    @Inject(ListingCache) private readonly cache: Pick<ListingCache, 'read' | 'write'>,
  ) {}

  async list(page: Page): Promise<EventListing[]> {
    const key = `seatline:discovery:v1:upcoming:${page.limit}:${page.offset}`;
    const cached = await this.cache.read(key).catch(() => null);
    if (cached?.every((listing) => listing && Date.parse(listing.startsAt) > Date.now())) return cached;

    const listings = await this.search(page);
    const secondsUntilFirstStart = listings.length
      ? Math.floor((Date.parse(listings[0].startsAt) - Date.now()) / 1000)
      : 15;
    const ttl = Math.min(15, secondsUntilFirstStart);
    if (ttl > 0) await this.cache.write(key, listings, ttl).catch(() => undefined);
    return listings;
  }

  async search(options: SearchOptions): Promise<EventListing[]> {
    const { rows } = await this.database.query<EventListing>(
      `${upcomingListings}
         AND ($3::text IS NULL OR lower(name) LIKE lower($3) ESCAPE '!')
         AND ($4::text IS NULL OR lower(venue) LIKE lower($4) ESCAPE '!')
         AND ($5::text IS NULL OR lower(category) = lower($5))
         AND ($6::timestamptz IS NULL OR starts_at >= $6)
         AND ($7::timestamptz IS NULL OR starts_at <= $7)
         AND ($8::bigint IS NULL OR ticket_price_paise >= $8)
         AND ($9::bigint IS NULL OR ticket_price_paise <= $9)
       ORDER BY starts_at, event_id
       LIMIT $1 OFFSET $2`,
      [options.limit, options.offset, substringPattern(options.name), substringPattern(options.venue),
        options.category ?? null, options.startsFrom ?? null, options.startsTo ?? null,
        options.minPricePaise ?? null, options.maxPricePaise ?? null],
    );
    return rows;
  }

  async findUpcoming(id: string): Promise<EventListing | undefined> {
    const { rows } = await this.database.query<EventListing>(`${upcomingListings} AND event_id = $1`, [id]);
    return rows[0];
  }
}

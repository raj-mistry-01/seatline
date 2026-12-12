import { Inject, Injectable } from '@nestjs/common';
import { DiscoveryDatabase } from '../discovery.database';
import type { Page } from './listing-options';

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

@Injectable()
export class ListingsService {
  constructor(@Inject(DiscoveryDatabase) private readonly database: DiscoveryDatabase) {}

  async list({ limit, offset }: Page): Promise<EventListing[]> {
    const { rows } = await this.database.query<EventListing>(
      `SELECT event_id AS id, event_code AS code, name, venue, category,
              to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startsAt",
              ticket_price_paise::float8 AS "ticketPricePaise", available_seats AS "availableSeats",
              source_version::float8 AS "listingVersion"
       FROM public.event_listings
       WHERE deleted_at IS NULL AND starts_at > CURRENT_TIMESTAMP
       ORDER BY starts_at, event_id
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
    return rows;
  }
}

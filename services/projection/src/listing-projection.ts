import type { Pool } from 'pg';

type ListingIdentity = { id: string; listingVersion: number };

export type ListingSnapshot = ListingIdentity & {
  deleted?: false;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPricePaise: number;
  availableSeats: number;
};

export type ListingChange = ListingSnapshot | (ListingIdentity & { deleted: true });

export class ListingProjection {
  constructor(private readonly database: Pick<Pool, 'query'>) {}

  async apply(change: ListingChange): Promise<'applied' | 'ignored'> {
    const snapshot = change.deleted ? undefined : change;
    const { rowCount } = await this.database.query(
      `INSERT INTO event_listings
         (event_id, event_code, name, venue, category, starts_at, ticket_price_paise,
          available_seats, source_version, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $10::boolean THEN clock_timestamp() END)
       ON CONFLICT (event_id) DO UPDATE SET
         event_code = EXCLUDED.event_code,
         name = EXCLUDED.name,
         venue = EXCLUDED.venue,
         category = EXCLUDED.category,
         starts_at = EXCLUDED.starts_at,
         ticket_price_paise = EXCLUDED.ticket_price_paise,
         available_seats = EXCLUDED.available_seats,
         source_version = EXCLUDED.source_version,
         deleted_at = EXCLUDED.deleted_at
       WHERE event_listings.source_version < EXCLUDED.source_version`,
      [
        change.id,
        snapshot?.code ?? null,
        snapshot?.name ?? null,
        snapshot?.venue ?? null,
        snapshot?.category ?? null,
        snapshot?.startsAt ?? null,
        snapshot?.ticketPricePaise ?? null,
        snapshot?.availableSeats ?? null,
        change.listingVersion,
        change.deleted === true,
      ],
    );
    return rowCount === 1 ? 'applied' : 'ignored';
  }
}

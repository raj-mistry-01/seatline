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

  async apply(_change: ListingChange): Promise<'applied' | 'ignored'> {
    throw new Error('Projection writes are not implemented yet.');
  }
}

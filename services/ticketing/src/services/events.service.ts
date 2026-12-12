import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { inTicketingTransaction, TicketingDatabase } from '../ticketing.database';
import { eventListingPayload } from './event-listing-payload';

type EventDetails = {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPricePaise: number;
};

type CreateEvent = EventDetails & { availableSeats: number };
type EventListing = CreateEvent & { id: string; listingVersion: number };
type ListingChange = 'EventCreated' | 'EventUpdated' | 'EventSeatsAdded';

@Injectable()
export class EventsService {
  constructor(@Inject(TicketingDatabase) private readonly database: TicketingDatabase) {}

  async listForManagement(term: string, limit: number, offset: number) {
    const pattern = `%${term.replace(/[!%_]/g, '!$&')}%`;
    const { rows } = await this.database.query<{ listing: EventListing; cancelled: boolean }>(
      `SELECT ${eventListingPayload} AS listing, deleted_at IS NOT NULL AS cancelled
       FROM events
       WHERE ($1 = '%%' OR name ILIKE $1 ESCAPE '!' OR code ILIKE $1 ESCAPE '!' OR venue ILIKE $1 ESCAPE '!')
       ORDER BY starts_at DESC, id
       LIMIT $2 OFFSET $3`,
      [pattern, limit + 1, offset],
    );
    return {
      events: rows.slice(0, limit).map(({ listing, cancelled }) => ({ ...listing, cancelled })),
      hasMore: rows.length > limit,
    };
  }

  create(event: CreateEvent): Promise<EventListing> {
    return this.writeListingChange(
      'EventCreated',
      `INSERT INTO events (code, name, venue, category, starts_at, ticket_price_paise, available_seats)
       VALUES ($2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [event.code, event.name, event.venue, event.category, event.startsAt,
        event.ticketPricePaise, event.availableSeats],
    );
  }

  update(id: string, event: EventDetails): Promise<EventListing> {
    return this.writeListingChange(
      'EventUpdated',
      `UPDATE events
       SET code = $2, name = $3, venue = $4, category = $5, starts_at = $6,
           ticket_price_paise = $7, listing_version = listing_version + 1
       WHERE id = $8 AND deleted_at IS NULL
       RETURNING *`,
      [event.code, event.name, event.venue, event.category, event.startsAt, event.ticketPricePaise, id],
    );
  }

  async addSeats(id: string, seats: number): Promise<EventListing> {
    try {
      return await this.writeListingChange(
        'EventSeatsAdded',
        `UPDATE events
         SET available_seats = available_seats + $3, listing_version = listing_version + 1
         WHERE id = $2 AND deleted_at IS NULL
         RETURNING *`,
        [id, seats],
      );
    } catch (error) {
      if (error instanceof DatabaseError && error.code === '22003') {
        throw new BadRequestException('Adding these seats would exceed the maximum available seat count.');
      }
      throw error;
    }
  }

  delete(id: string): Promise<void> {
    return inTicketingTransaction(this.database, async (client) => {
      const { rowCount } = await client.query(
        `WITH removed AS (
           UPDATE events
           SET deleted_at = clock_timestamp(), listing_version = listing_version + 1
           WHERE id = $1 AND deleted_at IS NULL
           RETURNING id, listing_version
         )
         INSERT INTO outbox_events (aggregate_id, event_type, payload)
         SELECT id, 'EventDeleted', jsonb_build_object('id', id, 'listingVersion', listing_version, 'deleted', true)
         FROM removed`,
        [id],
      );
      if (rowCount === 0) {
        throw new NotFoundException('Event not found.');
      }

      // A separate statement sees bookings committed while the event update waited for its row lock.
      await client.query(
        `UPDATE bookings
         SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'event_cancelled'
         WHERE event_id = $1 AND status = 'confirmed'`,
        [id],
      );
    });
  }

  private async writeListingChange(
    eventType: ListingChange,
    mutation: string,
    parameters: unknown[],
  ): Promise<EventListing> {
    try {
      const { rows: [change] } = await this.database.query<{ payload: EventListing }>(
        `WITH changed AS (${mutation})
         INSERT INTO outbox_events (aggregate_id, event_type, payload)
         SELECT id, $1, ${eventListingPayload} FROM changed
         RETURNING payload`,
        [eventType, ...parameters],
      );
      if (!change) {
        throw new NotFoundException('Event not found.');
      }
      return change.payload;
    } catch (error) {
      if (error instanceof DatabaseError && error.code === '23505' && error.constraint === 'events_code_idx') {
        throw new ConflictException('An event with this code already exists.');
      }
      throw error;
    }
  }
}

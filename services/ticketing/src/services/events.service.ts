import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { TicketingDatabase } from '../ticketing.database';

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

  async delete(id: string): Promise<void> {
    const client = await this.database.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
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
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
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
         SELECT id, $1, jsonb_build_object(
           'id', id, 'code', code, 'name', name, 'venue', venue, 'category', category,
           'startsAt', to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'ticketPricePaise', ticket_price_paise,
           'availableSeats', available_seats, 'listingVersion', listing_version
         ) FROM changed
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

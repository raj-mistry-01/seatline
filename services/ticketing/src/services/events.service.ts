import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { DatabaseError } from 'pg';
import { TicketingDatabase } from '../ticketing.database';

type CreateEvent = {
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPricePaise: number;
  availableSeats: number;
};

type CreatedEvent = CreateEvent & { id: string; listingVersion: number };

@Injectable()
export class EventsService {
  constructor(@Inject(TicketingDatabase) private readonly database: TicketingDatabase) {}

  async create(event: CreateEvent): Promise<CreatedEvent> {
    try {
      const { rows: [{ payload }] } = await this.database.query<{ payload: CreatedEvent }>(
        `WITH created AS (
           INSERT INTO events (code, name, venue, category, starts_at, ticket_price_paise, available_seats)
           VALUES ($1, $2, $3, $4, $5::text::timestamptz, $6, $7)
           RETURNING *
         )
         INSERT INTO outbox_events (aggregate_id, event_type, payload)
         SELECT id, 'EventCreated', jsonb_build_object(
           'id', id, 'code', code, 'name', name, 'venue', venue, 'category', category,
           'startsAt', $5::text, 'ticketPricePaise', ticket_price_paise,
           'availableSeats', available_seats, 'listingVersion', listing_version
         ) FROM created
         RETURNING payload`,
        [event.code, event.name, event.venue, event.category, event.startsAt,
          event.ticketPricePaise, event.availableSeats],
      );
      return payload;
    } catch (error) {
      if (error instanceof DatabaseError && error.code === '23505' && error.constraint === 'events_code_idx') {
        throw new ConflictException('An event with this code already exists.');
      }
      throw error;
    }
  }
}

import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PoolClient } from 'pg';
import { inTicketingTransaction, TicketingDatabase } from '../ticketing.database';
import { eventListingPayload } from './event-listing-payload';

type Booking = {
  id: string;
  eventId: string;
  userId: string;
  ticketCount: number;
  totalPricePaise: number;
  status: 'confirmed' | 'cancelled';
  bookedAt: Date;
  cancelledAt: Date | null;
  cancellationReason: 'attendee_cancelled' | 'event_cancelled' | null;
};

type BookingHistoryItem = Booking & { eventName: string; eventStartsAt: Date; canCancel: boolean };
type CancellationNotice = { id: string; eventName: string; cancelledAt: Date };

const bookingFields = `b.id, b.event_id AS "eventId", b.user_id AS "userId",
  b.ticket_count AS "ticketCount", b.total_price_paise::float8 AS "totalPricePaise",
  b.status, b.booked_at AS "bookedAt", b.cancelled_at AS "cancelledAt",
  b.cancellation_reason AS "cancellationReason"`;

@Injectable()
export class BookingsService {
  constructor(@Inject(TicketingDatabase) private readonly database: TicketingDatabase) {}

  book(userId: string, eventId: string, tickets: number, key: string): Promise<Booking> {
    return inTicketingTransaction(this.database, async (client) => {
      const { rows: [event] } = await client.query<{ ticket_price_paise: string; deleted_at: Date | null }>(
        'SELECT ticket_price_paise, deleted_at FROM events WHERE id = $1 FOR UPDATE',
        [eventId],
      );

      const existing = await this.findByKey(client, userId, key);
      if (existing) {
        return this.checkRetry(existing, eventId, tickets);
      }
      if (!event || event.deleted_at) {
        throw new NotFoundException('Event not found.');
      }

      const totalPrice = BigInt(event.ticket_price_paise) * BigInt(tickets);
      if (totalPrice > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new BadRequestException('The booking total exceeds the supported amount.');
      }

      const { rows: [booking] } = await client.query<Booking>(
        `INSERT INTO bookings AS b (event_id, user_id, ticket_count, total_price_paise, idempotency_key, booked_at)
         VALUES ($1, $2, $3, $4, $5, clock_timestamp())
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING ${bookingFields}`,
        [eventId, userId, tickets, totalPrice.toString(), key],
      );

      if (!booking) {
        // A request for another event can acquire a different lock and win the same key.
        const winner = await this.findByKey(client, userId, key);
        if (!winner) {
          throw new ConflictException('The idempotency key is already in use.');
        }
        return this.checkRetry(winner, eventId, tickets);
      }

      await this.changeAvailability(client, eventId, -tickets, 'BookingConfirmed');
      return booking;
    });
  }

  async listFor(userId: string): Promise<BookingHistoryItem[]> {
    const { rows } = await this.database.query<BookingHistoryItem>(
      `SELECT ${bookingFields}, e.name AS "eventName", e.starts_at AS "eventStartsAt",
              (b.status = 'confirmed' AND e.deleted_at IS NULL AND e.starts_at > clock_timestamp()) AS "canCancel"
       FROM bookings AS b JOIN events AS e ON e.id = b.event_id
       WHERE b.user_id = $1 ORDER BY b.booked_at DESC, b.id DESC`,
      [userId],
    );
    return rows;
  }

  async listCancellationNotices(userId: string): Promise<CancellationNotice[]> {
    const { rows } = await this.database.query<CancellationNotice>(
      `SELECT b.id, e.name AS "eventName", b.cancelled_at AS "cancelledAt"
       FROM bookings AS b JOIN events AS e ON e.id = b.event_id
       WHERE b.user_id = $1 AND b.status = 'cancelled' AND b.cancellation_reason = 'event_cancelled'
       ORDER BY b.cancelled_at DESC, b.id DESC
       LIMIT 40`,
      [userId],
    );
    return rows;
  }

  cancel(userId: string, bookingId: string): Promise<Booking> {
    return inTicketingTransaction(this.database, async (client) => {
      // Book, cancel, and organizer deletion all lock the event before changing a booking.
      const { rows: [event] } = await client.query<{ id: string }>(
        `SELECT e.id FROM events AS e JOIN bookings AS b ON b.event_id = e.id
         WHERE b.id = $1 AND b.user_id = $2 FOR UPDATE OF e`,
        [bookingId, userId],
      );
      if (!event) {
        throw new NotFoundException('Booking not found.');
      }

      const { rows: [booking] } = await client.query<Booking>(
        `UPDATE bookings AS b
         SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'attendee_cancelled'
         FROM events AS e
         WHERE b.id = $1 AND b.user_id = $2 AND b.status = 'confirmed' AND e.id = b.event_id
           AND e.deleted_at IS NULL AND e.starts_at > clock_timestamp()
         RETURNING ${bookingFields}`,
        [bookingId, userId],
      );
      if (!booking) {
        throw new ConflictException('This booking can no longer be cancelled.');
      }

      await this.changeAvailability(client, event.id, booking.ticketCount, 'BookingCancelled');
      return booking;
    });
  }

  private async findByKey(client: PoolClient, userId: string, key: string): Promise<Booking | undefined> {
    const { rows: [booking] } = await client.query<Booking>(
      `SELECT ${bookingFields} FROM bookings AS b WHERE b.user_id = $1 AND b.idempotency_key = $2`,
      [userId, key],
    );
    return booking;
  }

  private checkRetry(booking: Booking, eventId: string, tickets: number): Booking {
    if (booking.eventId !== eventId || booking.ticketCount !== tickets) {
      throw new ConflictException('This idempotency key belongs to a different booking request.');
    }
    return booking;
  }

  private async changeAvailability(
    client: PoolClient, eventId: string, delta: number, eventType: 'BookingConfirmed' | 'BookingCancelled',
  ): Promise<void> {
    const { rowCount } = await client.query(
      `WITH changed AS (
         UPDATE events
         SET available_seats = available_seats + $2::integer, listing_version = listing_version + 1
         WHERE id = $1 AND deleted_at IS NULL
           AND available_seats::bigint + $2::integer BETWEEN 0 AND 2147483647
           AND ($2::integer > 0 OR starts_at > clock_timestamp())
         RETURNING *
       )
       INSERT INTO outbox_events (aggregate_id, event_type, payload)
       SELECT id, $3, ${eventListingPayload} FROM changed`,
      [eventId, delta, eventType],
    );
    if (rowCount === 0) {
      throw new ConflictException(delta < 0
        ? 'The event has started or the requested tickets are no longer available.'
        : 'The ticket availability could not be restored.');
    }
  }
}

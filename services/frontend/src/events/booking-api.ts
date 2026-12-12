import type { BookingAttempt } from './booking-attempt';

type BookingReceipt = {
  id: string;
  ticketCount: number;
  totalPricePaise: number;
  status: 'confirmed' | 'cancelled';
};

type BookingOutcome =
  | { kind: 'recorded'; booking: BookingReceipt }
  | { kind: 'rejected' | 'uncertain'; message: string };

const uncertain: BookingOutcome = {
  kind: 'uncertain',
  message: 'We couldn’t confirm the result. Retry this same booking or check My Bookings.',
};

export async function bookTickets(eventId: string, token: string, attempt: BookingAttempt): Promise<BookingOutcome> {
  try {
    const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/book`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': attempt.key,
      },
      body: JSON.stringify({ tickets: attempt.tickets }),
      signal: AbortSignal.timeout(35000),
    });

    if (response.status === 401 || response.status === 403) {
      return { kind: 'uncertain', message: 'Sign in with the same attendee account to retry this booking.' };
    }
    if (response.status >= 500 || response.status === 429) return uncertain;
    const data = await response.json();
    if (!response.ok) {
      if ([400, 404, 409].includes(response.status) && typeof data?.message === 'string'
          && data.message !== 'API route not found.') {
        return { kind: 'rejected', message: data.message };
      }
      return uncertain;
    }
    if (typeof data?.id !== 'string' || data.eventId?.toLowerCase() !== eventId.toLowerCase()
        || data.ticketCount !== attempt.tickets || !Number.isSafeInteger(data.totalPricePaise)
        || data.totalPricePaise < 0 || (data.status !== 'confirmed' && data.status !== 'cancelled')) {
      return uncertain;
    }
    return { kind: 'recorded', booking: data };
  } catch {
    return uncertain;
  }
}

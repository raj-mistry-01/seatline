import { useEffect, useRef, useState } from 'react';
import { eventDate, eventPrice, eventTime, quantity } from '../events/event-format';
import { cancelBooking } from './cancel-booking';
import { useAttendeeRead } from './use-attendee-read';

type Booking = {
  id: string;
  eventName: string;
  eventStartsAt: string;
  ticketCount: number;
  totalPricePaise: number;
  status: 'confirmed' | 'cancelled';
  cancellationReason: 'attendee_cancelled' | 'event_cancelled' | null;
  canCancel: boolean;
};

export function MyBookings({ token }: { token: string }) {
  const { state, retry } = useAttendeeRead<Booking[]>('/api/bookings/me', token);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'notice' | 'error'; text: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!selected || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [selected]);

  async function confirmCancellation() {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await cancelBooking(token, selected.id);
      setMessage({ kind: 'notice', text: `Booking cancelled for ${selected.eventName}. Your tickets were released.` });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'The booking could not be cancelled.' });
    } finally {
      inFlight.current = false;
      setBusy(false);
      setSelected(null);
      retry();
    }
  }

  return (
    <main className="attendee-page" aria-labelledby="bookings-title">
      <h1 id="bookings-title">My Bookings</h1>
      {message && <p className={`message ${message.kind} bookings-message`} role={message.kind === 'notice' ? 'status' : 'alert'}>{message.text}</p>}
      {state.status === 'loading' && <p className="catalog-state" role="status">Loading bookings…</p>}
      {(state.status === 'error' || state.status === 'missing') && (
        <div className="catalog-state">
          <p role="alert">{state.status === 'error' ? state.message : 'Bookings could not be loaded.'}</p>
          <button type="button" className="quiet-button" onClick={retry}>Try again</button>
        </div>
      )}
      {state.status === 'ready' && (state.data.length ? (
        <ul className="attendee-bookings" role="list">
          {state.data.map((booking) => <BookingCard key={booking.id} booking={booking} onCancel={() => setSelected(booking)} />)}
        </ul>
      ) : (
        <section className="attendee-panel">
          <h2>No bookings yet</h2>
          <p className="attendee-description">Your tickets will appear here after you book an event.</p>
          <a className="attendee-link" href="/events">Browse events →</a>
        </section>
      ))}
      {selected && (
        <dialog ref={dialogRef} className="event-dialog" aria-labelledby="cancel-booking-title"
          aria-describedby="cancel-booking-description" onCancel={(event) => {
            event.preventDefault();
            if (!busy) setSelected(null);
          }}>
          <div className="dialog-heading"><h2 id="cancel-booking-title">Cancel booking?</h2></div>
          <p className="dialog-copy" id="cancel-booking-description">
            Cancelling your booking for <strong>{selected.eventName}</strong> releases{' '}
            {quantity.format(selected.ticketCount)} {selected.ticketCount === 1 ? 'ticket' : 'tickets'} back to the event.
          </p>
          <div className="dialog-actions booking-cancel-actions">
            <button className="quiet-button" type="button" onClick={() => setSelected(null)} disabled={busy} autoFocus>Keep booking</button>
            <button className="danger-button" type="button" onClick={() => void confirmCancellation()} disabled={busy}>
              {busy ? 'Cancelling…' : 'Confirm cancellation'}
            </button>
          </div>
        </dialog>
      )}
    </main>
  );
}

function BookingCard({ booking, onCancel }: { booking: Booking; onCancel: () => void }) {
  const date = new Date(booking.eventStartsAt);
  const cancelled = booking.status === 'cancelled';
  return (
    <li className="attendee-panel booking-card">
      <div>
        <h2>{booking.eventName}</h2>
        <time dateTime={booking.eventStartsAt}>{eventDate.format(date)} · {eventTime.format(date)}</time>
      </div>
      <span className={cancelled ? 'ticket-status sold-out' : 'ticket-status'}>{cancelled ? 'Cancelled' : 'Confirmed'}</span>
      <dl className="booking-facts">
        <div><dt>Tickets</dt><dd>{quantity.format(booking.ticketCount)}</dd></div>
        <div><dt>Total</dt><dd>{eventPrice(booking.totalPricePaise)}</dd></div>
      </dl>
      {!cancelled && booking.canCancel && (
        <div className="booking-card-actions">
          <button className="quiet-button danger-text" type="button" onClick={onCancel}
            aria-label={`Cancel booking for ${booking.eventName}`}>Cancel booking</button>
        </div>
      )}
      {booking.cancellationReason === 'event_cancelled' && <p className="booking-reason">The organiser cancelled this event.</p>}
    </li>
  );
}

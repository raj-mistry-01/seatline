import { useEffect, useRef, useState, type FormEvent } from 'react';
import { bookTickets } from './booking-api';
import { readBookingAttempt, saveBookingAttempt, type BookingAttempt } from './booking-attempt';
import { eventPrice, quantity } from './event-format';
import type { EventListing } from './event-listing';

type Recorded = Extract<Awaited<ReturnType<typeof bookTickets>>, { kind: 'recorded' }>['booking'];

function ticketLabel(count: number) {
  return `${quantity.format(count)} ${count === 1 ? 'ticket' : 'tickets'}`;
}

export function BookingPanel({ token, userId, eventId, event }: {
  token: string;
  userId: string;
  eventId: string;
  event?: EventListing;
}) {
  const [tickets, setTickets] = useState('1');
  const [review, setReview] = useState<number | null>(null);
  const [pending, setPending] = useState(() => readBookingAttempt(userId, eventId));
  const [receipt, setReceipt] = useState<Recorded | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const confirmation = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = confirmation.current;
    if (review === null || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [review]);

  async function submit(attempt: BookingAttempt) {
    if (submitting.current) return;
    submitting.current = true;
    saveBookingAttempt(userId, eventId, attempt);
    setPending(attempt);
    setReview(null);
    setError('');
    setBusy(true);
    try {
      const result = await bookTickets(eventId, token, attempt);
      if (result.kind !== 'uncertain') {
        saveBookingAttempt(userId, eventId, null);
        setPending(null);
      }
      if (result.kind === 'recorded') setReceipt(result.booking);
      else setError(result.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function reviewOrder(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!event || pending || submitting.current) return;
    setError('');
    const count = Number(tickets);
    if (!Number.isSafeInteger(count) || count < 1 || count > event.availableSeats) {
      setError('Choose a quantity within the number of tickets available.');
      return;
    }
    if (!Number.isSafeInteger(event.ticketPricePaise * count)) {
      setError('Choose fewer tickets to keep the estimated total within the supported amount.');
      return;
    }
    setReview(count);
  }

  return (
    <section className="ticket-booking" aria-labelledby="ticket-booking-title" aria-busy={busy}>
      <h2 id="ticket-booking-title">Book tickets</h2>
      {receipt && (
        <div className={`message ${receipt.status === 'confirmed' ? 'notice' : 'error'} booking-feedback`} role="status">
          <strong>{receipt.status === 'confirmed' ? 'Booking confirmed' : 'This booking was cancelled'}</strong>
          <p>{ticketLabel(receipt.ticketCount)} · {eventPrice(receipt.totalPricePaise)}</p>
          <p className="booking-reference">Reference <strong>{receipt.id}</strong></p>
          <a className="attendee-link" href="/my-bookings">View My Bookings →</a>
        </div>
      )}
      {pending && (
        <div className="booking-feedback">
          {busy ? <p role="status">Booking {ticketLabel(pending.tickets)}…</p> : (
            <>
              <p className="message error" role="alert">{error || 'A previous attempt is awaiting confirmation. Retry to check the same booking.'}</p>
              <p>{ticketLabel(pending.tickets)} in this booking attempt</p>
              <div className="booking-actions">
                <button className="primary" type="button" onClick={() => void submit(pending)}>Retry booking</button>
                <a className="attendee-link" href="/my-bookings">My Bookings</a>
              </div>
            </>
          )}
        </div>
      )}
      {!receipt && !pending && (
        <>
          {error && <p className="message error booking-feedback" role="alert">{error}</p>}
          {event && (event.availableSeats > 0 ? (
            <form className="booking-form" onSubmit={reviewOrder}>
              <div className="field">
                <label htmlFor="ticket-quantity">Ticket quantity</label>
                <input id="ticket-quantity" type="number" min={1} max={event.availableSeats} step={1} required
                  value={tickets} onChange={(change) => setTickets(change.target.value)} />
              </div>
              <button className="primary" type="submit">Book tickets <span aria-hidden="true">↗</span></button>
            </form>
          ) : <p className="attendee-description booking-sold-out">This event is sold out.</p>)}
        </>
      )}
      {event && review !== null && (
        <dialog ref={confirmation} className="event-dialog booking-dialog" aria-labelledby="booking-confirm-title"
          onCancel={(cancel) => { cancel.preventDefault(); setReview(null); }}>
          <div className="dialog-heading"><h2 id="booking-confirm-title">Confirm booking</h2></div>
          <p className="dialog-copy">{event.name}</p>
          <dl className="attendee-facts booking-review">
            <div><dt>Quantity</dt><dd>{ticketLabel(review)}</dd></div>
            <div><dt>Estimated total</dt><dd>{eventPrice(event.ticketPricePaise * review)}</dd></div>
          </dl>
          <div className="dialog-actions">
            <button className="quiet-button" type="button" onClick={() => setReview(null)} autoFocus>Back</button>
            <button className="primary" type="button" onClick={() => void submit({ tickets: review, key: crypto.randomUUID() })}>Confirm booking</button>
          </div>
        </dialog>
      )}
    </section>
  );
}

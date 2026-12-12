import { useAttendeeRead } from '../attendee/use-attendee-read';
import { readBookingAttempt } from './booking-attempt';
import { BookingPanel } from './booking-panel';
import { availability, eventDate, eventPrice, eventTime } from './event-format';
import type { EventListing } from './event-listing';

export function EventDetail({ id, token, userId }: { id: string; token: string; userId: string }) {
  const { state, retry } = useAttendeeRead<EventListing>(`/api/events/${encodeURIComponent(id)}`, token);
  return (
    <main className="attendee-page" aria-labelledby="event-title">
      <a className="attendee-back" href="/events">← All events</a>
      {state.status === 'loading' && <h1 id="event-title" role="status">Loading event…</h1>}
      {state.status === 'missing' && (
        <><h1 id="event-title">Event unavailable</h1><p className="attendee-description">This event may have started or been cancelled.</p></>
      )}
      {state.status === 'error' && (
        <>
          <h1 id="event-title">Event details</h1>
          <div className="catalog-state"><p role="alert">{state.message}</p><button className="quiet-button" onClick={retry}>Try again</button></div>
        </>
      )}
      {state.status === 'ready' && (
        <EventSummary event={state.data}>
          <BookingPanel event={state.data} eventId={id} token={token} userId={userId} />
        </EventSummary>
      )}
      {(state.status === 'missing' || state.status === 'error') && readBookingAttempt(userId, id) && (
        <div className="attendee-panel booking-recovery">
          <BookingPanel eventId={id} token={token} userId={userId} />
        </div>
      )}
    </main>
  );
}

function EventSummary({ event, children }: { event: EventListing; children: React.ReactNode }) {
  const start = new Date(event.startsAt);
  return (
    <div className="detail-grid">
      <section className="detail-banner">
        <p className="detail-category">{event.category}</p>
        <h1 id="event-title">{event.name}</h1>
      </section>
      <div className="attendee-panel detail-panel">
        <h2>Event details</h2>
        <dl className="attendee-facts">
          <div><dt>When</dt><dd><time dateTime={event.startsAt}>{eventDate.format(start)} · {eventTime.format(start)}</time></dd></div>
          <div><dt>Venue</dt><dd>{event.venue}</dd></div>
          <div><dt>Price per ticket</dt><dd>{eventPrice(event.ticketPricePaise)}</dd></div>
          <div><dt>Availability</dt><dd><span className={event.availableSeats ? 'ticket-status' : 'ticket-status sold-out'}>{availability(event.availableSeats)}</span></dd></div>
        </dl>
        {children}
      </div>
    </div>
  );
}

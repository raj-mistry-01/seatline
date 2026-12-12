import { useEffect, useState, type FormEvent } from 'react';
import { EventDialog, type EventAction } from './event-dialog';
import { listEvents, maxTickets, type ManagedEvent } from './events-api';
import './admin.css';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; events: ManagedEvent[]; hasMore: boolean }
  | { status: 'error'; message: string };

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const priceFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });

export function AdminEvents({ token }: { token: string }) {
  const [draftQuery, setDraftQuery] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [action, setAction] = useState<EventAction | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    listEvents(token, query, page, controller.signal).then((result) => {
      if (!controller.signal.aborted) setState({ status: 'ready', ...result });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        setState({ status: 'error', message: cause instanceof Error ? cause.message : 'Events could not be loaded.' });
      }
    });
    return () => controller.abort();
  }, [token, query, page, revision]);

  function search(event: FormEvent) {
    event.preventDefault();
    setPage(0);
    setQuery(draftQuery.trim());
  }

  function clearSearch() {
    setPage(0);
    setDraftQuery('');
    setQuery('');
  }

  const create = () => setAction({ type: 'create' });
  const refresh = () => setRevision((current) => current + 1);

  return (
    <main className="admin-page">
      <section className="admin-banner" aria-labelledby="admin-title">
        <div>
          <p className="admin-context">Admin workspace</p>
          <h1 id="admin-title">Event management</h1>
          <p>Manage event listings, ticket availability, and cancellations.</p>
        </div>
        <button className="primary admin-create" onClick={create}><span aria-hidden="true">+</span> Create event</button>
      </section>
      <section className="event-list" aria-labelledby="events-title">
        <div className="event-toolbar">
          <h2 id="events-title">Events</h2>
          <div className="event-tools">
            <form className="event-search" role="search" aria-label="Search events" onSubmit={search}>
              <input type="search" aria-label="Event name, code, or venue" placeholder="Name, code, or venue" maxLength={200}
                value={draftQuery} onChange={(event) => setDraftQuery(event.target.value)} />
              <button className="quiet-button" type="submit">Search</button>
            </form>
            <button className="quiet-button" onClick={refresh} disabled={state.status === 'loading'}>Refresh</button>
          </div>
        </div>
        {notice && <p className="message notice admin-message" role="status">{notice}</p>}
        {query && (
          <div className="search-summary">
            <span>Results for <strong>{query}</strong></span>
            <button className="text-button" onClick={clearSearch}>Clear search</button>
          </div>
        )}
        <div aria-busy={state.status === 'loading'}>
          {state.status === 'loading' && <p className="list-state" role="status">Loading events…</p>}
          {state.status === 'error' && (
            <div className="list-state">
              <p role="alert">{state.message}</p>
              <button className="quiet-button" onClick={refresh}>Try again</button>
            </div>
          )}
          {state.status === 'ready' && state.events.length === 0 && (
            <div className="list-state">
              <h3>{page ? 'No events on this page' : query ? 'No matching events' : 'No events yet'}</h3>
              {page > 0
                ? <button className="quiet-button" onClick={() => setPage(page - 1)}>Previous page</button>
                : <button className="quiet-button" onClick={query ? clearSearch : create}>{query ? 'Clear search' : 'Create your first event'}</button>}
            </div>
          )}
          {state.status === 'ready' && state.events.length > 0 && (
            <>
              <ul className="managed-events">
                {state.events.map((event) => (
                  <li className="managed-event" key={event.id}>
                    <div className="event-identity">
                      <p className="event-category">{event.category} <span aria-hidden="true">·</span> {event.code}</p>
                      <h3>{event.name}</h3>
                      <p className="event-venue">{event.venue}</p>
                    </div>
                    <dl className="event-facts">
                      <div><dt>Starts</dt><dd><time dateTime={event.startsAt}>{dateFormat.format(new Date(event.startsAt))}</time></dd></div>
                      <div><dt>Price</dt><dd>{priceFormat.format(event.ticketPricePaise / 100)}</dd></div>
                      <div><dt>Available</dt><dd>{event.cancelled ? '—' : event.availableSeats.toLocaleString()}</dd></div>
                    </dl>
                    <div className="event-controls">
                      {event.cancelled ? <span className="cancelled-status">Cancelled</span> : (
                        <>
                          <button className="quiet-button" aria-label={`Edit ${event.name}`} onClick={() => setAction({ type: 'edit', event })}>Edit</button>
                          {event.availableSeats < maxTickets && (
                            <button className="quiet-button" aria-label={`Add tickets for ${event.name}`}
                              onClick={() => setAction({ type: 'add', event })}>Add tickets</button>
                          )}
                          <button className="quiet-button danger-text" aria-label={`Cancel ${event.name}`}
                            onClick={() => setAction({ type: 'cancel', event })}>Cancel event</button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {(page > 0 || state.hasMore) && (
                <nav className="event-pagination" aria-label="Event pages">
                  <button className="quiet-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                  <span>Page {page + 1}</span>
                  <button className="quiet-button" disabled={!state.hasMore} onClick={() => setPage(page + 1)}>Next</button>
                </nav>
              )}
            </>
          )}
        </div>
      </section>
      {action && (
        <EventDialog action={action} token={token} onClose={() => setAction(null)} onSaved={(message) => {
          if (action.type === 'create') clearSearch();
          setNotice(message);
          setAction(null);
          refresh();
        }} />
      )}
    </main>
  );
}

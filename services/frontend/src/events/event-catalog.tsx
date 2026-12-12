import { useEffect, useState } from 'react';
import { browseEvents, pageNumber, pageSize, searchFields } from './discovery-api';
import type { EventListing } from './event-listing';
import { EventSearch } from './event-search';
import { availability, eventDate, eventPrice, eventTime } from './event-format';
import './events.css';

type Result =
  | { status: 'loading' }
  | { status: 'ready'; events: EventListing[]; hasMore: boolean }
  | { status: 'error'; message: string };

function EventCard({ event }: { event: EventListing }) {
  const date = new Date(event.startsAt);
  return (
    <li className="catalog-card">
      <article>
        <div className="catalog-card-body">
          <p className="catalog-category">{event.category}</p>
          <h3><a className="catalog-event-link" href={`/events/${event.id}`}>{event.name}</a></h3>
          <p className="catalog-venue">{event.venue}</p>
          <time dateTime={event.startsAt}>{eventDate.format(date)} <span aria-hidden="true">·</span> {eventTime.format(date)}</time>
        </div>
        <div className="catalog-card-footer">
          <span className="catalog-price">{eventPrice(event.ticketPricePaise)}</span>
          <span className={event.availableSeats === 0 ? 'ticket-status sold-out' : 'ticket-status'}>
            {availability(event.availableSeats)}
          </span>
        </div>
      </article>
    </li>
  );
}

export function EventCatalog({ token }: { token: string }) {
  const [search, setSearch] = useState(() => window.location.search);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result>({ status: 'loading' });
  const current = new URLSearchParams(search);
  const filters = new URLSearchParams(current);
  filters.delete('page');
  const filterKey = filters.toString();
  const filtered = searchFields.some((field) => filters.has(field));
  const page = pageNumber(current);

  useEffect(() => {
    function syncSearch() {
      setSearch(window.location.search);
    }
    window.addEventListener('popstate', syncSearch);
    return () => window.removeEventListener('popstate', syncSearch);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: 'loading' });
    browseEvents(token, search, controller.signal).then((found) => {
      if (!controller.signal.aborted) setResult({ status: 'ready', ...found });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setResult({ status: 'error', message: error instanceof Error ? error.message : 'Events could not be loaded.' });
      }
    });
    return () => controller.abort();
  }, [token, search, revision]);

  function navigate(params: URLSearchParams, again = false) {
    const next = params.size ? `?${params}` : '';
    if (next !== search) {
      window.history.pushState(null, '', `/events${next}`);
      setSearch(next);
    } else if (again) {
      setRevision((current) => current + 1);
    }
  }

  function changePage(number: number) {
    const params = new URLSearchParams(filters);
    if (number > 1) params.set('page', String(number));
    navigate(params);
  }

  const resetFilters = () => navigate(new URLSearchParams());

  return (
    <main className="catalog" aria-labelledby="catalog-title">
      <header className="catalog-banner">
        <h1 id="catalog-title">Find your next<br />night <em>out.</em></h1>
        <p>Browse upcoming events and see what’s available.</p>
      </header>
      <EventSearch key={filterKey} filters={filters} onSearch={(params) => navigate(params, true)} />
      <section className="catalog-results" aria-labelledby="catalog-results-title">
        <div className="catalog-results-heading">
          <div>
            <h2 id="catalog-results-title">{filtered ? 'Search results' : 'Upcoming events'}</h2>
            {result.status === 'ready' && result.events.length > 0 && (
              <p role="status">Showing {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + result.events.length}</p>
            )}
          </div>
          {filtered && <button className="text-button" type="button" onClick={resetFilters}>Clear filters</button>}
        </div>
        <div aria-busy={result.status === 'loading'}>
          {result.status === 'loading' && <p className="catalog-state" role="status">Loading events…</p>}
          {result.status === 'error' && (
            <div className="catalog-state">
              <p role="alert">{result.message}</p>
              <button className="quiet-button" onClick={() => setRevision((current) => current + 1)}>Try again</button>
            </div>
          )}
          {result.status === 'ready' && result.events.length === 0 && (
            <div className="catalog-state">
              <h3>{page > 1 ? 'No events on this page' : filtered ? 'No matching events' : 'No upcoming events'}</h3>
              {page > 1 ? <button className="quiet-button" onClick={() => changePage(page - 1)}>Previous page</button>
                : <p>{filtered ? 'Try a different name or adjust your filters.' : 'Check back for new events.'}</p>}
            </div>
          )}
          {result.status === 'ready' && result.events.length > 0 && (
            <>
              <ul className="catalog-grid" role="list">
                {result.events.map((event) => <EventCard key={event.id} event={event} />)}
              </ul>
              {(page > 1 || result.hasMore) && (
                <nav className="catalog-pagination" aria-label="Event pages">
                  <button className="quiet-button" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button>
                  <span>Page {page}</span>
                  <button className="quiet-button" disabled={!result.hasMore} onClick={() => changePage(page + 1)}>Next</button>
                </nav>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

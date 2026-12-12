import type { FormEvent } from 'react';
import { searchFields } from './discovery-api';

export function EventSearch({ filters, onSearch }: {
  filters: URLSearchParams;
  onSearch: (params: URLSearchParams) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const field of searchFields) {
      const value = String(data.get(field) ?? '').trim();
      if (value) next.set(field, value);
    }
    onSearch(next);
  }

  return (
    <form className="catalog-search" role="search" aria-label="Search live events" onSubmit={submit}>
      <div className="catalog-search-main">
        <div className="field">
          <label htmlFor="search-name">Event name</label>
          <input id="search-name" name="name" type="search" maxLength={200} placeholder="e.g. Jazz night" defaultValue={filters.get('name') ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="search-venue">Venue</label>
          <input id="search-venue" name="venue" type="search" maxLength={200} placeholder="e.g. Town Hall" defaultValue={filters.get('venue') ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="search-category">Category</label>
          <input id="search-category" name="category" type="search" maxLength={200} placeholder="e.g. Music" defaultValue={filters.get('category') ?? ''} />
        </div>
        <button type="submit" className="primary catalog-submit">Search events <span aria-hidden="true">↗</span></button>
      </div>
      <details className="catalog-filters" open={['from', 'to', 'minPrice', 'maxPrice'].some((key) => filters.has(key)) || undefined}>
        <summary>Filter by date or price</summary>
        <div className="catalog-filter-fields">
          <div className="field">
            <label htmlFor="search-from">From date</label>
            <input id="search-from" name="from" type="date" defaultValue={filters.get('from') ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="search-to">To date</label>
            <input id="search-to" name="to" type="date" defaultValue={filters.get('to') ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="search-min-price">Minimum price (₹)</label>
            <input id="search-min-price" name="minPrice" inputMode="decimal" pattern="[0-9]{1,14}(\.[0-9]{1,2})?" placeholder="e.g. 250" defaultValue={filters.get('minPrice') ?? ''} />
          </div>
          <div className="field">
            <label htmlFor="search-max-price">Maximum price (₹)</label>
            <input id="search-max-price" name="maxPrice" inputMode="decimal" pattern="[0-9]{1,14}(\.[0-9]{1,2})?" placeholder="e.g. 750" defaultValue={filters.get('maxPrice') ?? ''} />
          </div>
        </div>
      </details>
    </form>
  );
}

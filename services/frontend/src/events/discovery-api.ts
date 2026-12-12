import type { EventListing } from './event-listing';

export const pageSize = 9;
export const searchFields = ['name', 'venue', 'category', 'from', 'to', 'minPrice', 'maxPrice'] as const;

export function pageNumber(params: URLSearchParams) {
  const raw = params.get('page') ?? '';
  const page = Number(raw);
  return /^\d+$/.test(raw) && page > 0 && (page - 1) * pageSize <= 2147483647 ? page : 1;
}

function localDay(value: string, end = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    throw new Error('Enter a valid event date.');
  }
  const date = new Date(`${value}T${end ? '23:59:59.999' : '00:00:00.000'}`);
  if (!Number.isFinite(date.getTime())) throw new Error('Enter a valid event date.');
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  if (!local.toISOString().startsWith(value)) throw new Error('Enter a valid event date.');
  return date.toISOString();
}

function priceInPaise(value: string, bound: 'minimum' | 'maximum') {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) {
    throw new Error(`Enter a ${bound} price in rupees with up to two decimal places.`);
  }
  const [rupees, paise = ''] = value.split('.');
  const amount = BigInt(rupees) * 100n + BigInt(paise.padEnd(2, '0'));
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`Enter a smaller ${bound} price.`);
  return Number(amount);
}

export async function browseEvents(token: string, search: string, signal: AbortSignal) {
  const url = new URLSearchParams(search);
  const filters = new URLSearchParams();
  for (const key of ['name', 'venue', 'category'] as const) {
    const value = url.get(key)?.trim();
    if (value) filters.set(key, value);
  }
  const from = url.get('from');
  const to = url.get('to');
  const min = url.get('minPrice');
  const max = url.get('maxPrice');
  if (from && to && from > to) throw new Error('Choose an end date on or after the start date.');
  if (from) filters.set('startsFrom', localDay(from));
  if (to) filters.set('startsTo', localDay(to, true));
  const minPaise = min ? priceInPaise(min, 'minimum') : undefined;
  const maxPaise = max ? priceInPaise(max, 'maximum') : undefined;
  if (minPaise !== undefined && maxPaise !== undefined && minPaise > maxPaise) {
    throw new Error('Enter a maximum price at or above the minimum price.');
  }
  if (minPaise !== undefined) filters.set('minPricePaise', String(minPaise));
  if (maxPaise !== undefined) filters.set('maxPricePaise', String(maxPaise));

  const endpoint = filters.size ? '/api/events/search' : '/api/events';
  filters.set('limit', String(pageSize + 1));
  filters.set('offset', String((pageNumber(url) - 1) * pageSize));
  let response: Response;
  try {
    response = await fetch(`${endpoint}?${filters}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
  } catch {
    throw new Error('Events could not be loaded. Check your connection and try again.');
  }
  if (response.status === 401) throw new Error('Your session has expired. Sign out and sign in again.');
  if (response.status >= 500) throw new Error('Event discovery is temporarily unavailable. Try again shortly.');
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'message' in data && data.message;
    throw new Error(typeof message === 'string' ? message : 'Events could not be loaded.');
  }
  if (!Array.isArray(data)) throw new Error('Event discovery returned an unexpected response.');
  return { events: data.slice(0, pageSize) as EventListing[], hasMore: data.length > pageSize };
}

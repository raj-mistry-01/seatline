import type { EventListing } from '../events/event-listing';

type EventDetails = Pick<EventListing, 'code' | 'name' | 'venue' | 'category' | 'startsAt' | 'ticketPricePaise'>;
export type ManagedEvent = EventListing & { cancelled: boolean };
type EventPage = { events: ManagedEvent[]; hasMore: boolean };

export const eventPageSize = 12;
export const maxTickets = 2147483647;

export class UnconfirmedChange extends Error {
  constructor() {
    super('Seatline could not confirm the change. Close this form and refresh the list before submitting again.');
  }
}

async function request<T>(
  path: string,
  token: string,
  { method = 'GET', body, signal }: { method?: string; body?: object; signal?: AbortSignal } = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(35000);
  let response: Response;
  try {
    response = await fetch(`/api/events${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (method !== 'GET') throw new UnconfirmedChange();
    throw new Error('Events could not be loaded. Check your connection and try again.');
  }

  if (response.status === 401) throw new Error('Your session is no longer valid. Sign out and sign in again.');
  if (response.status === 403) throw new Error('An admin account is required to manage events.');
  if (response.status >= 500) {
    if (method !== 'GET') throw new UnconfirmedChange();
    throw new Error('The event service is temporarily unavailable. Try again shortly.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(typeof data?.message === 'string' ? data.message : 'The request could not be completed.');
  }
  if (!data) {
    if (method !== 'GET') throw new UnconfirmedChange();
    throw new Error('The event service returned an unexpected response.');
  }
  return data as T;
}

export function listEvents(token: string, term: string, page: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: String(eventPageSize), offset: String(page * eventPageSize) });
  if (term) params.set('q', term);
  return request<EventPage>(`/manage?${params}`, token, { signal });
}

export function saveEvent(token: string, details: EventDetails & { availableSeats?: number }, id?: string) {
  return request<EventListing>(id ? `/${id}` : '', token, { method: id ? 'PUT' : 'POST', body: details });
}

export function addTickets(token: string, id: string, seats: number) {
  return request<EventListing>(`/${id}/add-seats`, token, { method: 'POST', body: { seats } });
}

export function cancelEvent(token: string, id: string) {
  return request<void>(`/${id}`, token, { method: 'DELETE' });
}

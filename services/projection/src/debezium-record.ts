import type { ListingChange } from './listing-projection';

type HeaderValue = Buffer | string;

export type DebeziumRecord = {
  key: Buffer | null;
  value: Buffer | null;
  headers?: Record<string, HeaderValue | HeaderValue[] | undefined>;
};

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const listingEvents = new Set(['EventCreated', 'EventUpdated', 'EventSeatsAdded', 'BookingConfirmed', 'BookingCancelled']);

function headerText(header: HeaderValue | HeaderValue[] | undefined): string {
  return typeof header === 'string' || Buffer.isBuffer(header) ? header.toString() : '';
}

function nonemptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('\u0000');
}

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function parsePayload(value: Buffer | null): Record<string, unknown> {
  if (!value) {
    throw new Error('Debezium record has no JSON payload.');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(value.toString('utf8'));
  } catch {
    throw new Error('Debezium record has malformed JSON.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Debezium JSON payload must be an object.');
  }
  return payload as Record<string, unknown>;
}

export function decodeDebeziumRecord(record: DebeziumRecord): ListingChange {
  const eventType = headerText(record.headers?.eventType);
  const recordId = headerText(record.headers?.id);
  if (!uuidPattern.test(recordId) || (eventType !== 'EventDeleted' && !listingEvents.has(eventType))) {
    throw new Error('Debezium record has missing or invalid id or eventType headers.');
  }

  const { id, listingVersion, deleted, code, name, venue, category, startsAt, ticketPricePaise, availableSeats } =
    parsePayload(record.value);
  if (typeof id !== 'string' || !uuidPattern.test(id) || record.key?.toString('utf8') !== id) {
    throw new Error('Kafka key must match the Ticketing event ID.');
  }
  if (!integer(listingVersion, 1)) {
    throw new Error('Ticketing listing version must be a positive safe integer.');
  }

  if (eventType === 'EventDeleted') {
    if (deleted !== true) {
      throw new Error('EventDeleted must contain a deletion marker.');
    }
    return { id, listingVersion, deleted: true };
  }

  if ((deleted !== undefined && deleted !== false) || !nonemptyText(code) || !nonemptyText(name)
      || !nonemptyText(venue) || !nonemptyText(category) || !isUtcTimestamp(startsAt)
      || !integer(ticketPricePaise, 0) || !integer(availableSeats, 0, 2147483647)) {
    throw new Error('Ticketing record has an invalid listing snapshot.');
  }
  return { id, listingVersion, code, name, venue, category, startsAt, ticketPricePaise, availableSeats };
}

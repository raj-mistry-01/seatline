import { BadRequestException } from '@nestjs/common';

export type Page = { limit: number; offset: number };
export type SearchOptions = Page & {
  name?: string;
  venue?: string;
  category?: string;
  startsFrom?: string;
  startsTo?: string;
  minPricePaise?: number;
  maxPricePaise?: number;
};

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const timestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseInteger(value: unknown, name: string, min: number, max: number): number {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new BadRequestException(`${name} must be an integer from ${min} to ${max}.`);
  }
  return number;
}

export function parsePage(query: Record<string, unknown>): Page {
  return {
    limit: parseInteger(query.limit === undefined ? 50 : query.limit, 'limit', 1, 100),
    offset: parseInteger(query.offset === undefined ? 0 : query.offset, 'offset', 0, 2147483647),
  };
}

function parseText(value: unknown, name: string): string | undefined {
  if (value === undefined) return;
  if (typeof value !== 'string' || !value.trim() || value.length > 200 || value.includes('\u0000')) {
    throw new BadRequestException(`${name} must contain 1 to 200 characters.`);
  }
  return value.trim();
}

function parseDate(value: unknown, name: string, endOfDay = false): string | undefined {
  if (value === undefined) return;
  if (typeof value === 'string' && (dayPattern.test(value) || timestampPattern.test(value))) {
    const day = value.slice(0, 10);
    const midnight = new Date(`${day}T00:00:00.000Z`);
    const instant = new Date(value.length === 10 ? `${day}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z` : value);
    if (Number.isFinite(midnight.getTime()) && midnight.toISOString().startsWith(day)
        && Number.isFinite(instant.getTime()) && !day.startsWith('0000-')) return instant.toISOString();
  }
  throw new BadRequestException(`${name} must be a date or an ISO 8601 timestamp with a time zone.`);
}

export function parseSearch(query: Record<string, unknown>): SearchOptions {
  const startsFrom = parseDate(query.startsFrom, 'startsFrom');
  const startsTo = parseDate(query.startsTo, 'startsTo', true);
  const minPricePaise = query.minPricePaise === undefined ? undefined
    : parseInteger(query.minPricePaise, 'minPricePaise', 0, Number.MAX_SAFE_INTEGER);
  const maxPricePaise = query.maxPricePaise === undefined ? undefined
    : parseInteger(query.maxPricePaise, 'maxPricePaise', 0, Number.MAX_SAFE_INTEGER);
  if (startsFrom && startsTo && startsFrom > startsTo) {
    throw new BadRequestException('startsFrom must be on or before startsTo.');
  }
  if (minPricePaise !== undefined && maxPricePaise !== undefined && minPricePaise > maxPricePaise) {
    throw new BadRequestException('minPricePaise must be less than or equal to maxPricePaise.');
  }

  return { ...parsePage(query), startsFrom, startsTo, minPricePaise, maxPricePaise,
    name: parseText(query.name, 'name'), venue: parseText(query.venue, 'venue'), category: parseText(query.category, 'category'),
  };
}

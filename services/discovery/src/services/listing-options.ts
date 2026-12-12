import { BadRequestException } from '@nestjs/common';

export type Page = { limit: number; offset: number };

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

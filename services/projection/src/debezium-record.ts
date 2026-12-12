import type { ListingChange } from './listing-projection';

type HeaderValue = Buffer | string;

export type DebeziumRecord = {
  key: Buffer | null;
  value: Buffer | null;
  headers?: Record<string, HeaderValue | HeaderValue[] | undefined>;
};

export function decodeDebeziumRecord(_record: DebeziumRecord): ListingChange {
  throw new Error('Kafka record decoding is not implemented yet.');
}

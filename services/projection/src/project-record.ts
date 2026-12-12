import { decodeDebeziumRecord, type DebeziumRecord } from './debezium-record';
import type { ListingProjection } from './listing-projection';

export async function projectRecord(
  record: DebeziumRecord & { offset: string },
  projection: Pick<ListingProjection, 'apply'>,
  commitOffset: (nextOffset: string) => Promise<void>,
): Promise<void> {
  await projection.apply(decodeDebeziumRecord(record));
  await commitOffset((BigInt(record.offset) + 1n).toString());
}

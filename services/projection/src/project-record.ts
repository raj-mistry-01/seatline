import type { DebeziumRecord } from './debezium-record';
import type { ListingProjection } from './listing-projection';

export async function projectRecord(
  _record: DebeziumRecord & { offset: string },
  _projection: Pick<ListingProjection, 'apply'>,
  _commitOffset: (nextOffset: string) => Promise<void>,
): Promise<void> {
  throw new Error('Kafka record processing is not implemented yet.');
}

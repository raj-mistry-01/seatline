import { expect, test, vi } from 'vitest';
import { decodeDebeziumRecord, type DebeziumRecord } from '../../src/debezium-record';
import { projectRecord } from '../../src/project-record';

const snapshot = {
  id: '5ee1f958-7ce0-4b76-a9e2-960775e9923e',
  code: 'CDC-EXAMPLE',
  name: 'CDC demo concert',
  venue: 'City Hall',
  category: 'Music',
  startsAt: '2030-10-01T18:30:00.000Z',
  availableSeats: 25,
  listingVersion: 2,
  ticketPricePaise: 50000,
};

function kafkaRecord(payload: object = snapshot, eventType = 'EventSeatsAdded'): DebeziumRecord {
  return {
    key: Buffer.from(snapshot.id),
    headers: {
      id: Buffer.from('cdb53782-0f32-45ac-9712-e522553c1b5b'),
      eventType: Buffer.from(eventType),
      '__debezium.context.connectorLogicalName': Buffer.from('seatline-ticketing'),
    },
    value: Buffer.from(JSON.stringify(payload)),
  };
}

test('decodes a Ticketing snapshot and a deletion marker from Debezium', () => {
  expect(decodeDebeziumRecord(kafkaRecord())).toEqual(snapshot);
  const deleted = { id: snapshot.id, listingVersion: 3, deleted: true };
  expect(decodeDebeziumRecord(kafkaRecord(deleted, 'EventDeleted'))).toEqual(deleted);
});

test.each([
  { label: 'missing headers', record: { ...kafkaRecord(), headers: {} }, reason: /headers/i },
  { label: 'malformed JSON', record: { ...kafkaRecord(), value: Buffer.from('{') }, reason: /json/i },
  { label: 'mismatched key', record: { ...kafkaRecord(), key: Buffer.from('wrong-key') }, reason: /key/i },
  { label: 'invalid version', record: kafkaRecord({ ...snapshot, listingVersion: 0 }), reason: /version/i },
  { label: 'invalid inventory', record: kafkaRecord({ ...snapshot, availableSeats: -1 }), reason: /listing/i },
  { label: 'invalid delete', record: kafkaRecord(snapshot, 'EventDeleted'), reason: /deletion/i },
])('rejects a record with $label', ({ record, reason }) => {
  expect(() => decodeDebeziumRecord(record)).toThrow(reason);
});

test.each(['applied', 'ignored'] as const)('commits the next offset only after a record is %s', async (result) => {
  let finishWrite!: () => void;
  const apply = vi.fn(() => new Promise<typeof result>((resolve) => {
    finishWrite = () => resolve(result);
  }));
  const commit = vi.fn(async (_offset: string) => {});
  const processing = projectRecord({ ...kafkaRecord(), offset: '9007199254740992' }, { apply }, commit)
    .then(() => 'processed', (error: unknown) => error);

  expect(apply).toHaveBeenCalledWith(snapshot);
  expect(commit).not.toHaveBeenCalled();
  finishWrite();
  expect(await processing).toBe('processed');
  expect(commit).toHaveBeenCalledWith('9007199254740993');
});

test('leaves the offset uncommitted when PostgreSQL rejects a write', async () => {
  const failure = new Error('database unavailable');
  const apply = vi.fn().mockRejectedValue(failure);
  const commit = vi.fn();
  await expect(projectRecord({ ...kafkaRecord(), offset: '7' }, { apply }, commit)).rejects.toBe(failure);
  expect(commit).not.toHaveBeenCalled();
});

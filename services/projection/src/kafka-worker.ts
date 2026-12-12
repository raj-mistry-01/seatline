import type { Consumer } from 'kafkajs';
import type { ListingProjection } from './listing-projection';
import { projectRecord } from './project-record';

export const ticketingTopic = 'ticketing.event-updates';

export async function startKafkaWorker(consumer: Consumer, projection: Pick<ListingProjection, 'apply'>): Promise<void> {
  await consumer.connect();
  await consumer.subscribe({ topics: [ticketingTopic], fromBeginning: true });
  await consumer.run({
    autoCommit: false,
    eachBatchAutoResolve: false,
    partitionsConsumedConcurrently: 3,
    eachBatch: async ({ batch, heartbeat, isRunning, isStale, resolveOffset }) => {
      const { topic, partition } = batch;
      for (const message of batch.messages) {
        if (!isRunning() || isStale()) {
          break;
        }

        try {
          await projectRecord(message, projection, async (offset) => {
            if (!isRunning() || isStale()) {
              return;
            }
            await heartbeat();
            if (!isRunning() || isStale()) {
              return;
            }
            await consumer.commitOffsets([{ topic, partition, offset }]);
            resolveOffset(message.offset);
          });
        } catch (error) {
          console.error(`Projection failed at ${topic} partition ${partition} offset ${message.offset}.`);
          throw error;
        }
      }
    },
  });
}

# Projection

Projection maintains `event_listings` in Discovery PostgreSQL from Ticketing's Kafka topic, `ticketing.event-updates`.

## Test the PostgreSQL projection

Apply the Discovery schema from `feature/db-scripts` to `discovery_test`. Set `PROJECTION_TEST_DATABASE_URL` in `services/projection/.env.test.local` or in the shell. The local file is ignored by Git.

From the repo root, run `npm test -w @seatline/projection`. The tests cover listing writes, version ordering, deletion markers, Debezium record validation, and when to commit a Kafka offset.

## Run the local Kafka worker

Start PostgreSQL and Kafka. Apply the Discovery schema to `discovery_db` and set the following in the Git-ignored `services/projection/.env.local` or in the shell:

```dotenv
PROJECTION_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:5432/discovery_db
PROJECTION_KAFKA_BROKERS=localhost:9092
PROJECTION_KAFKA_GROUP_ID=seatline-projection
```

From the repo root:

```powershell
npm run build -w @seatline/projection
npm start -w @seatline/projection
```

The worker resumes from the group's committed offsets. A new group starts at the earliest retained record. Kafka and PostgreSQL are enough to replay retained records. Start Kafka Connect and Ticketing for fresh writes. See the [Ticketing CDC setup](../../infra/cdc/ticketing/README.md).

Projection commits the next offset after PostgreSQL accepts a write or ignores an older version. A malformed record or failed write leaves its offset uncommitted. Check the worker log for the topic, partition, and offset. Press Ctrl+C to stop the worker.

## Verify the complete flow

1. Create an event, add seats, and delete it through Ticketing with Kafka Connect running. Check that `discovery_db.event_listings` advances through the listing versions and retains a deletion marker.
2. Stop Projection, change a second demo event, then restart Projection with the same consumer group. Verify that the missed change reaches the read model and the committed offset advances.

# Projection

Projection maintains `event_listings` in Discovery PostgreSQL from Ticketing's Kafka topic, `ticketing.event-updates`.

## Test the PostgreSQL projection

Apply the Discovery schema from `feature/db-scripts` to `discovery_test`. Set `PROJECTION_TEST_DATABASE_URL` in `services/projection/.env.test.local` or in the shell. The local file is ignored by Git.

From the repo root, run `npm test -w @seatline/projection`. The tests cover new listings, newer versions, duplicate and older snapshots, and a deletion marker arriving before its listing.

## Completion plan

1. **Apply changes in PostgreSQL.** Insert or update the listing only when the incoming version is newer. Retain deletion markers so older messages cannot bring a deleted event back.
2. **Validate Kafka records.** Test the actual Debezium key, headers, and JSON payload. Check that the key matches the event ID and that the listing version and fields are valid before writing.
3. **Run the Kafka worker.** Configure the broker, consumer group, and `discovery_db` connection. Commit the next offset for the partition after the database write succeeds, including when a replay is safely ignored. Keep failed records uncommitted and handle shutdown cleanly.
4. **Verify end to end.** Create an event, add seats, and delete it through Ticketing. Check the corresponding Discovery rows and versions. Restart the worker and verify that replay leaves the latest state intact.
5. **Run the workspace suites and merge.** Verify the build and JUnit reports, document local startup, and merge `feature/projection` into `main`.

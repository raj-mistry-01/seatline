# Seatline Communication Patterns

See the [component diagram](component.md) and [functional requirements](../requirements/functional-requirements.md).

## Discovery and Projection

**Discovery** is the query service. It serves browse and search over REST and GraphQL using read-only access to the Discovery database. Both interfaces use the same query logic and token validation, and return results from the same read model.

**Projection** is a separate deployable service. It consumes Ticketing updates from Kafka and has write access to the Discovery database. Together, the two services use one read model. They can be deployed and scaled independently.

## Synchronous HTTP

The React frontend calls the API gateway. The gateway routes each request to the service responsible for the operation.

| Operation | Destination | Response |
| --- | --- | --- |
| Register or sign in | Identity | Account creation result or signed access token. |
| Browse or search upcoming events over REST (`GET /api/events`, `GET /api/events/search`) or GraphQL | Discovery | Listings from the Discovery read model. Availability can lag behind Ticketing. |
| Create, update, or delete an event, or add seats | Ticketing | Result of the admin operation against the authoritative event record. |
| Book tickets or cancel a booking | Ticketing | Confirmation after the transaction commits, or an error if the operation cannot complete. |
| View My Bookings | Ticketing | The signed-in user's current bookings, including newly confirmed or cancelled bookings. |

The frontend sends a bearer token on protected requests. Ticketing and Discovery validate tokens locally using Identity's public signing key. Ticketing enforces admin permissions and booking ownership using the verified claims and booking record.

For booking retries, the frontend reuses the same idempotency key for the same attempt. If the original request committed, Ticketing returns the original booking. Reusing the key for a different event or quantity returns a conflict.

When an admin deletes an event, Ticketing marks the event as deleted, cancels its confirmed bookings with an event-cancelled reason, and records the listing removal in the outbox in one transaction. The deleted event remains available to Ticketing for booking history. My Bookings uses the cancellation reason to notify affected attendees. Projection applies the listing removal asynchronously.

## Asynchronous updates to Discovery

1. **Ticketing** writes an outbox record in the same PostgreSQL transaction as any change that affects an event listing. This includes event creation, edits, deletion, seat additions, bookings, and cancellations.
2. **Debezium**, running in Kafka Connect, captures committed outbox inserts. The Outbox Event Router publishes them to `ticketing.event-updates`.
3. **Kafka** starts with three partitions. The ticketed event's ID is the message key. With a fixed partition count, updates for the same event go to the same partition. Different partitions can be processed in parallel.
4. **Projection** applies each update to the Discovery database and commits the Kafka offset after the database write succeeds.

Each update carries the event ID and a version that Ticketing increments for every change to that listing. It carries the current listing data or a deletion marker. Projection applies an update only if its version is newer than the last one stored for the event. A deleted listing retains its last version so an older message cannot make it visible again.

## Failure and recovery

| Situation | Expected behavior |
| --- | --- |
| The booking committed but the HTTP response was lost | Retrying with the same idempotency key returns the committed booking. |
| Discovery shows availability that has since changed | Ticketing checks live inventory and returns the booking result based on that inventory. |
| Kafka or Kafka Connect is temporarily unavailable | Ticketing continues to commit requests and outbox records while its database is healthy. Discovery serves the last applied listings. Projection catches up when delivery resumes. |
| Projection fails before its database write commits | The Kafka offset stays uncommitted and the update can be retried. |
| Kafka delivers a duplicate or older update | Projection ignores it using the stored listing version. |

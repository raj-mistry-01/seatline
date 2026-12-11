# Seatline Non-Functional Requirements

## Security

- Hash passwords before storing them. Keep database credentials and token signing keys out of source control and logs.
- Validate token signatures and expiration on protected requests. Enforce admin permissions and booking ownership in the API.
- Use HTTPS for deployed client traffic and give each service database credentials scoped to its own database.

## Scalability

- Allow Discovery API replicas to serve event browse and search traffic independently of Ticketing API replicas.
- Preserve the event’s ticket count and booking consistency when concurrent requests reach different Ticketing replicas.

## Fault tolerance

- Commit each booking or cancellation, its inventory change, and its outbox entry atomically. Retrying a booking with the same idempotency key must preserve the original outcome without deducting tickets again.
- Keep booking and cancellation available during a temporary Kafka outage while Ticketing and its database are healthy. After delivery resumes, Discovery must catch up and safely handle duplicate events.
- Return a clear service error if authoritative ticket inventory is unavailable. Confirm a booking only after it has committed.

## Deferred observability

Observability is deferred. Centralized logging with a Docker sidecar is an option to evaluate when this work resumes.

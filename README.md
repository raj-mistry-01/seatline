# Seatline

Seatline is an event ticket booking app with an attendee catalog, an admin dashboard, and a Kafka-backed Discovery read model.

## Run with Docker Compose

Install Docker with the Compose plugin and use a Linux container engine. From the repository root, run:

```sh
node scripts/setup-compose.mjs
docker compose --env-file .env.docker config --quiet
docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps -a
docker compose --env-file .env.docker logs debezium-register
```

The setup script generates separate PostgreSQL and Redis passwords, an RSA signing key pair, and a Kafka cluster ID in the ignored `.env.docker` file. It keeps an existing file intact. Keep it with the matching volumes. To run the setup script without installing Node on the host, use `docker run --rm --mount "type=bind,source=$PWD,target=/app" -w /app node:22-bookworm-slim node scripts/setup-compose.mjs` from a POSIX shell.

Open [Seatline on port 8088](http://127.0.0.1:8088/). Change `SEATLINE_PORT` in `.env.docker` if 8088 is already in use. The Compose stack uses separate volumes and ports from the native development setup.

### Sign in and verify the pipeline

Register an attendee from the sign-in page. To provision a demo admin as the local stack operator, run:

```sh
docker compose --env-file .env.docker exec identity node provision-admin.cjs admin@example.test
```

Use the generated password printed by the command. The command refuses to overwrite an existing account. For the email-based invitation flow, set `SEATLINE_APPROVED_ADMIN_EMAIL` and the `IDENTITY_SMTP_HOST`, `IDENTITY_SMTP_PORT`, `IDENTITY_SMTP_USER`, `IDENTITY_SMTP_PASSWORD`, and `IDENTITY_SMTP_FROM` values in `.env.docker` before the first startup. The Identity database initializer adds the approved address with an expired placeholder, and Identity issues an actual code when the approved address requests one. On an existing volume, add the approved address in the Identity database before requesting an invitation.

Check that `kafka-init` and `debezium-register` exited with code 0. Sign in as admin and create a future event. Sign in as an attendee in a separate browser tab or profile, find the event, book a ticket, and cancel it. Check My Bookings and allow up to 15 seconds for the cached upcoming list to refresh.

## Containers and persistence

| Container | Responsibility |
| --- | --- |
| Frontend | Nginx serves the React build and proxies same-origin REST and GraphQL requests to the Gateway. |
| Gateway | Routes requests to Identity, Ticketing, and Discovery. |
| Identity, Ticketing, Discovery | Each service runs from its own Dockerfile and uses its own PostgreSQL instance. Discovery uses a read-only database role and a Redis cache. |
| Projection | Consumes `ticketing.event-updates` and writes to Discovery with a separate role. |
| Kafka and Connect | Kafka runs as a single KRaft broker. The Debezium Connect image includes the PostgreSQL connector. |
| Initialization containers | `kafka-init` creates the three-partition topic. `debezium-register` verifies the plugin, registers or reconciles the connector, and waits for the connector and task to report `RUNNING`. |

The database images apply the [schema and index files](db/db_scripts) and scoped runtime grants on empty volumes. Ticketing alone enables logical WAL and defines the outbox publication. The connector reads its replication password from the Connect environment, uses the existing outbox router configuration, and snapshots the outbox on its first start so it can pick up writes committed before the connector was ready. Later starts resume from Kafka-stored offsets.

The three PostgreSQL volumes and the Kafka volume persist across container replacement and ordinary `docker compose down`. Kafka also stores the Connect configuration, status, and offsets. Redis is a disposable cache. Use `docker compose --env-file .env.docker down` to stop the stack and preserve data. Removing volumes erases their databases, Kafka data, and offsets.

## Network boundaries

Only Nginx publishes a host port, bound to loopback. The Gateway reaches application APIs on the private API network. Each PostgreSQL instance has a separate internal network for its clients. Kafka, Connect registration, and Projection use the internal CDC network. Discovery and Redis share a separate cache network. Identity has its own outbound network for external SMTP.

## Tests

Run `npm ci` and `npm test` from the repository root for the existing workspace test suites. Integration tests use dedicated test databases. See the [testing workflow](docs/testing/tdd-workflow.md) and the service READMEs for test database configuration.

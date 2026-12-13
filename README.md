# Seatline

Seatline is an event ticket booking app with an attendee catalog, an admin dashboard, and a Kafka-backed Discovery read model.

## Tech Stack

| Area | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Node.js and TypeScript, NestJS for Identity, Ticketing, and Discovery, and a Node.js HTTP gateway |
| APIs | REST and GraphQL for Discovery, REST for Identity and Ticketing |
| Data | PostgreSQL for service data and Redis for the Discovery cache |
| Event pipeline | Apache Kafka, Kafka Connect, Debezium, and a KafkaJS projection worker |
| Testing and CI | Vitest, Docker Compose smoke tests, GitHub Actions, and Trivy |
| Deployment | Docker Compose, GitHub Container Registry, Nginx, and Google Compute Engine |

## Demo Screenshots

### Account registration

![Seatline account registration form](demo/ss/singup.png)

### Admin dashboard and event creation

![Admin dashboard with event listings, ticket counts, and management actions](demo/ss/admin_ui.png)

![Create event form with venue, date, price, and ticket availability fields](demo/ss/create_event.png)

### Attendee discovery and booking

![Attendee event search filters and upcoming event listings](demo/ss/attende_ui.png)

![Event details showing price, availability, and ticket quantity](demo/ss/book_ticket.png)

### Booking history and cancellation notices

![My Bookings with confirmed tickets, totals, and cancellation controls](demo/ss/my_bookings.png)

![In-app notification that an organiser cancelled an event](demo/ss/app_notification.png)

### Account management

![My Account with email and password settings](demo/ss/profile_manage.png)

## Architecture

![Seatline architecture diagram](docs/hld/component.png)

### Distributed Systems

- **Microservice boundaries.** Identity manages accounts and tokens. Ticketing owns events, bookings, and inventory. Discovery serves event queries, and Projection updates its read model from Kafka. The API Gateway gives clients one entry point.
- **Independent deployment.** Each service has its own package and Docker image. A service can be redeployed independently when its API, event, and database contracts remain compatible. The demo uses a single release tag for the full stack.
- **Scalability.** Discovery queries can scale separately from booking writes. Redis reduces repeat reads for upcoming listings, and Kafka partitions let Projection process work in parallel across consumers. The demo runs on one VM with one Kafka broker.
- **SOLID principles.** Controllers handle HTTP, services implement business rules, and database access stays in dedicated providers. Dependency injection lets tests substitute collaborators such as Discovery's cache.

## Database Design

### Identity

![Identity database schema](docs/db/users_db.png)

### Ticketing

![Ticketing database schema](docs/db/ticketing_db.png)

### Discovery

![Discovery database schema](docs/db/events_listing_db.png)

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

Seatline uses **Vitest** for unit and integration tests. Each service owns its suite, and `npm test` runs all workspace suites from the repository root. Integration tests run against dedicated PostgreSQL databases initialized from the project's SQL scripts.

For changes such as role checks, the last-ticket race, and booking retries, we followed **Red → Green → Refactor**:

1. **Red.** Write a test for the expected behavior and check that it fails for the intended reason.
2. **Green.** Implement the smallest change that makes the test pass, then run the service suite.
3. **Refactor.** Improve the code or tests where needed, then rerun the suite to verify the behavior.

Run `npm ci` to install dependencies, then `npm test` for all suites or `npm test -w @seatline/ticketing` for Ticketing alone. Vitest writes JUnit XML, and GitHub Actions uploads the reports even when tests fail. See the [testing workflow](docs/testing/tdd-workflow.md) for local database setup.

## Continuous integration

[GitHub Actions](.github/workflows/ci.yml) runs on pull requests targeting `main` and pushes to `main`. It builds the workspaces, runs Vitest against fresh PostgreSQL databases, and uploads JUnit reports.

A Compose smoke test creates an event, finds it in attendee search, and checks that booking and cancellation update availability. On a successful push to `main`, CI publishes the tested images to private GitHub Container Registry (GHCR) packages tagged with the commit SHA.

### Security checks in CI

- **Trivy** scans the repository for secrets, vulnerable dependencies, and configuration issues. It also scans the built images for vulnerabilities. Detected secrets fail CI. High and critical vulnerability and configuration findings are reported for review.
- **Workflow permissions** default to read-only repository access. Only the Compose job gets package-write access, and its publish step runs on successful pushes to `main`. GitHub Actions are pinned to commit SHAs, and the Trivy image is pinned to a digest.
- **Test credentials** are scoped to disposable environments. The Compose smoke test generates fresh database passwords and signing keys. Local and deployment credentials are kept in Git-ignored environment files.

## Google Cloud demo deployment

I first rehearsed the deployment locally, then ran the same published `linux/amd64` images on a Google Compute Engine `e2-standard-2` VM with Ubuntu 24.04 LTS, 8 GB RAM, and a 40 GB persistent boot disk.

On the VM, Docker Compose combined [compose.yaml](compose.yaml) with [compose.deploy.yaml](compose.deploy.yaml). I set `SEATLINE_IMAGE_TAG` to the published commit SHA, signed in to GHCR with a read-only package token, and generated fresh VM credentials. Compose pulled the images and started the stack with `--no-build`. A Cloudflare Quick Tunnel forwarded a temporary HTTPS URL to the frontend on the VM's loopback port `8088`. I stopped the VM after recording the demo.

## My AI Usage

I used **OpenAI Codex** as a coding collaborator. I reviewed the architecture and tested the admin and attendee flows in the browser.

- **Requirements and architecture.** I used Codex to turn the assessment into user flows, requirements, and edge cases. We discussed separating Ticketing writes from Discovery reads, publishing changes through a PostgreSQL outbox with Debezium and Kafka, and using Redis to cache upcoming listings.
- **Test-driven development.** I used Codex to write Vitest integration tests before implementing selected features in Identity, Ticketing, and Discovery. Those tests cover role enforcement, two people competing for the last ticket, retries with the same idempotency key, and repeat cancellations.
- **Implementation and delivery.** Codex helped build the React and TypeScript UI, containerize the stack, and set up GitHub Actions with Trivy, a Compose smoke test, and private image publishing to GHCR. I rehearsed the deployment locally and tested the demo on Google Cloud.

Writing down the booking edge cases early helped me decide what PostgreSQL had to guarantee. Ticketing uses transactions and row locks to protect inventory, and a unique idempotency key per user keeps retries from creating duplicate bookings. The smoke test checks that bookings and cancellations update availability in attendee search.

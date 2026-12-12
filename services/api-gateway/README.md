# API Gateway

The gateway accepts public Seatline requests and forwards them to Identity, Ticketing, or Discovery. Services continue to validate credentials and enforce roles. The gateway preserves query parameters, streamed request bodies, bearer tokens, booking idempotency keys, and upstream responses.

| Upstream | Gateway routes |
| --- | --- |
| Identity | `POST /api/auth/register`, `/api/auth/login`, `/api/auth/admin-invitations`, and `/api/auth/register/admin` |
| Discovery | `GET /api/events`, `GET /api/events/search`, and `POST /graphql` |
| Ticketing | Event creation, update, deletion, seat additions and bookings under `/api/events`, plus My Bookings and cancellation under `/api/bookings` |

Unknown routes return `404`. A failed upstream connection returns `502`. An upstream timeout returns `504`.

## Local setup

Start Identity, Ticketing, and Discovery. Then run from the repository root:

```powershell
npm run build -w @seatline/api-gateway
npm start -w @seatline/api-gateway
```

The gateway listens on `http://127.0.0.1:3000`. Override these defaults through the shell or `services/api-gateway/.env.local`:

```dotenv
GATEWAY_HOST=127.0.0.1
GATEWAY_PORT=3000
IDENTITY_UPSTREAM_URL=http://127.0.0.1:3001
TICKETING_UPSTREAM_URL=http://127.0.0.1:3002
DISCOVERY_UPSTREAM_URL=http://127.0.0.1:3003
GATEWAY_UPSTREAM_TIMEOUT_MS=30000
```

Run `npm test -w @seatline/api-gateway` for the routing and proxy integration tests. These tests start their own HTTP servers on ephemeral ports. The JUnit report is saved under `services/api-gateway/.vitest/`.

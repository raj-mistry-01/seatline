# Discovery

Discovery serves event listings from the PostgreSQL read model that Projection maintains.

## Implementation plan

1. **Scaffold Discovery.** Create the NestJS workspace, configure separate runtime and test connections, and verify read-only access to the projection table.
2. **Build authenticated REST listing.** Verify Identity tokens and test that `GET /api/events` returns upcoming, non-deleted listings in a stable order.
3. **Add REST search.** Test name, venue, category, date, and price filters, including combinations and invalid values.
4. **Cache upcoming listings with Redis.** Cache repeated listing requests with a short TTL. Verify cache misses, expiry, and PostgreSQL fallback when Redis is unavailable.
5. **Expose GraphQL.** Reuse the query logic and authorization rules. Verify corresponding REST and GraphQL results match.
6. **Verify the complete flow and merge.** Create, update, and delete an event through Ticketing. Check Discovery after Projection and the cache catch up, run the workspace suites, and merge into `main`.

## Local setup

Apply the Discovery schema and index scripts from `feature/db-scripts` to `discovery_db` and `discovery_test`. In pgAdmin, create a login role for Discovery with a password, then grant it access in `discovery_db`:

```sql
GRANT CONNECT ON DATABASE discovery_db TO seatline_discovery_reader;
GRANT USAGE ON SCHEMA public TO seatline_discovery_reader;
GRANT SELECT ON public.event_listings TO seatline_discovery_reader;
```

Set the following variables in the shell or in the indicated Git-ignored files:

| File | Setting | Database |
| --- | --- | --- |
| `services/discovery/.env.local` | `DISCOVERY_DATABASE_URL` | `discovery_db` with the read-only login |
| `services/discovery/.env.local` | `DISCOVERY_JWT_PUBLIC_KEY` | Identity's RSA public key in SPKI DER format, Base64-encoded |
| `services/discovery/.env.local` | `DISCOVERY_REDIS_URL` | Optional Redis URL, such as `redis://127.0.0.1:6379` |
| `services/discovery/.env.test.local` | `DISCOVERY_TEST_DATABASE_URL` | `discovery_test` |

The database settings accept a PostgreSQL URL such as `postgresql://USER:PASSWORD@127.0.0.1:5432/discovery_db`. Projection keeps its own database connection for writes.

From the repo root:

```powershell
npm ci
npm run build -w @seatline/discovery
npm test -w @seatline/discovery
npm start -w @seatline/discovery
```

Discovery listens on port `3003` by default. Its JUnit reports are saved under `services/discovery/.vitest/`.

## Query listings

Send an Identity access token in the `Authorization: Bearer` header for both interfaces.

| REST | GraphQL at `POST /graphql` | Behavior |
| --- | --- | --- |
| `GET /api/events` | `events(limit, offset)` | Upcoming, non-deleted events ordered by start time and ID. |
| `GET /api/events/search` | `searchEvents(...)` | Supports `name`, `venue`, `category`, `startsFrom`, `startsTo`, `minPricePaise`, and `maxPricePaise`. Filters combine with AND. |

Both queries default to `limit=50` and `offset=0`, with a maximum limit of `100`. Name and venue are case-insensitive substring searches, and category is a case-insensitive exact match. Date and price ranges are inclusive. A date without a time uses the UTC day boundary. Prices are in paise.

When Redis is configured, the upcoming-list query caches pages for up to 15 seconds and reads PostgreSQL if Redis is unavailable. Search queries read PostgreSQL. Cache expiry is in addition to any delay in Projection applying the latest Ticketing change.

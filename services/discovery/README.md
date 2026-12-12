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
| `services/discovery/.env.test.local` | `DISCOVERY_TEST_DATABASE_URL` | `discovery_test` |

Both settings accept a PostgreSQL URL such as `postgresql://USER:PASSWORD@127.0.0.1:5432/discovery_db`. Projection keeps its own database connection for writes.

From the repo root:

```powershell
npm ci
npm run build -w @seatline/discovery
npm test -w @seatline/discovery
npm start -w @seatline/discovery
```

Discovery listens on port `3003` by default. Its JUnit reports are saved under `services/discovery/.vitest/`.

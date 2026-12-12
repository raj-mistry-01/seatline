# Ticketing

Apply `db/db_scripts/ticketing/01_schema.sql` and `02_indexes.sql` from `feature/db-scripts` to `ticketing_db` and `ticketing_test`. Ticketing checks the schema at startup.

Set these values in the shell or in the indicated Git-ignored files:

| Local file | Setting | Database |
| --- | --- | --- |
| `services/ticketing/.env.local` | `TICKETING_DATABASE_URL` | `ticketing_db` |
| `services/ticketing/.env.test.local` | `TICKETING_TEST_DATABASE_URL` | `ticketing_test` |

Use a PostgreSQL URL such as `postgresql://USER:PASSWORD@127.0.0.1:5432/ticketing_db`.

From the repository root, run:

```powershell
npm ci
npm run build -w @seatline/ticketing
npm start -w @seatline/ticketing
```

The default service port is `3002`. Run `npm test -w @seatline/ticketing` for the Ticketing suite. JUnit reports are saved under `services/ticketing/.vitest/`.

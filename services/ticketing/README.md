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

## Create an event

Set `TICKETING_JWT_PUBLIC_KEY` in `.env.local` to Identity's RSA public key in SPKI DER format, encoded as Base64. Ticketing verifies Identity's `RS256` tokens using issuer `seatline-identity` and audience `seatline-api`.

Send `POST /api/events` with an admin access token in the `Authorization: Bearer` header:

```json
{
  "code": "CONCERT-01",
  "name": "Evening concert",
  "venue": "City Hall",
  "category": "Music",
  "startsAt": "2030-10-01T18:30:00.000Z",
  "ticketPricePaise": 50000,
  "availableSeats": 80
}
```

Success returns `201` with the created event, including its ID and listing version. A missing, invalid, or expired token returns `401`, an attendee token returns `403`, and a duplicate event code returns `409`.

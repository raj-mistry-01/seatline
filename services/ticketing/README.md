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

## Manage events

All three operations require an admin token.

| Endpoint | Behavior |
| --- | --- |
| `PUT /api/events/:id` | Replaces `code`, `name`, `venue`, `category`, `startsAt`, and `ticketPricePaise`. Returns the updated listing with its current seat inventory. Duplicate codes return `409`. |
| `POST /api/events/:id/add-seats` | Accepts a positive integer in `seats` and returns the listing with its updated availability. |
| `DELETE /api/events/:id` | Archives the event, cancels confirmed bookings with reason `event_cancelled`, and preserves booking history. Returns `204`. |

An unknown or archived event returns `404` for these operations. Each successful change increases the listing version and writes an outbox record. Event deletion writes the removal record and cancels confirmed bookings in the same transaction.

## Book and cancel tickets

| Endpoint | Behavior |
| --- | --- |
| `POST /api/events/:id/book` | Attendees send `{ "tickets": 2 }` and an `Idempotency-Key` header. Success returns `201` with the booking. Reuse the same key to retry the same request. Reusing the key with another event or quantity returns `409`. |
| `GET /api/bookings/me` | Returns the signed-in user's bookings newest first, including cancelled bookings, event name, start time, and `canCancel`. |
| `POST /api/bookings/:id/cancel` | The attendee who booked can cancel before the event starts. Returns `200` with the cancelled booking. A missing or unowned booking returns `404`. A repeat or ineligible cancellation returns `409`. |

Bookings store the total in paise at the time of booking. The booking, inventory change, and outbox record commit together. A booking that cannot proceed because the event has started or too few seats remain returns `409`.

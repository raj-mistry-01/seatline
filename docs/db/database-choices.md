| Instance | Database | Why PostgreSQL fits |
|---|---|---|
| Identity | `identity` | Users and roles have a stable structure. A unique constraint can enforce one account per email even when two registrations arrive at the same time. |
| Ticketing | [`ticketing`](ticketing-schema.md) | Booking must update availability, save the confirmed booking, and insert the outbox record in one transaction. PostgreSQL can make concurrent requests wait on the same event row and recheck availability before updating it. |
| Discovery | `discovery` | The read model can use one row per event. SQL makes it straightforward to combine filters such as category, venue, date range, and maximum price, then sort and paginate the results. |

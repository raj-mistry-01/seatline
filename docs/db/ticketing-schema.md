# Ticketing Database Schema

```mermaid
erDiagram
    EVENTS ||--o{ BOOKINGS : has

    EVENTS {
        uuid id PK
        text code UK
        text name
        text venue
        text category
        timestamptz starts_at
        bigint ticket_price_paise
        integer available_seats
        bigint listing_version
        timestamptz deleted_at "Nullable"
    }

    BOOKINGS {
        uuid id PK
        uuid event_id FK
        uuid user_id "From Identity"
        integer ticket_count
        bigint total_price_paise
        text status "confirmed or cancelled"
        timestamptz booked_at
        timestamptz cancelled_at "Nullable"
        text cancellation_reason "attendee_cancelled or event_cancelled, nullable"
        text idempotency_key "Unique per user"
    }

    OUTBOX_EVENTS {
        uuid id PK
        uuid aggregate_id "Event ID used as Kafka key"
        text event_type
        jsonb payload "Includes listing version"
        timestamptz created_at
    }
```

`listing_version` advances with each change published to Discovery. On event deletion, `deleted_at` closes the event to booking while preserving the event and its booking history. The `event_cancelled` reason lets My Bookings tell attendees why their bookings were cancelled.

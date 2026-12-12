CREATE UNIQUE INDEX IF NOT EXISTS events_code_idx
    ON events (code);

CREATE INDEX IF NOT EXISTS events_active_starts_at_idx
    ON events (starts_at, id)
    WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS bookings_user_idempotency_key_idx
    ON bookings (user_id, idempotency_key);

CREATE INDEX IF NOT EXISTS bookings_user_history_idx
    ON bookings (user_id, booked_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS bookings_event_status_idx
    ON bookings (event_id, status);

-- PostgreSQL's primary key index covers the outbox ID. Debezium reads
-- committed inserts from the write-ahead log.

CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    venue TEXT NOT NULL,
    category TEXT NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ticket_price_paise BIGINT NOT NULL,
    available_seats INTEGER NOT NULL,
    listing_version BIGINT NOT NULL DEFAULT 1,
    deleted_at TIMESTAMPTZ,
    CONSTRAINT events_code_not_blank CHECK (btrim(code) <> ''),
    CONSTRAINT events_ticket_price_check CHECK (ticket_price_paise >= 0),
    CONSTRAINT events_available_seats_check CHECK (available_seats >= 0),
    CONSTRAINT events_listing_version_check CHECK (listing_version >= 1)
);

CREATE TABLE IF NOT EXISTS bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES events (id) ON DELETE RESTRICT,
    -- Identity owns this UUID in a separate database.
    user_id UUID NOT NULL,
    ticket_count INTEGER NOT NULL,
    total_price_paise BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed',
    booked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    idempotency_key TEXT NOT NULL,
    CONSTRAINT bookings_ticket_count_check CHECK (ticket_count >= 1),
    CONSTRAINT bookings_total_price_check CHECK (total_price_paise >= 0),
    CONSTRAINT bookings_idempotency_key_not_blank CHECK (btrim(idempotency_key) <> ''),
    CONSTRAINT bookings_cancellation_state_check CHECK (
        (status = 'confirmed' AND cancelled_at IS NULL AND cancellation_reason IS NULL)
        OR (
            status = 'cancelled'
            AND cancelled_at IS NOT NULL
            AND cancellation_reason IS NOT NULL
            AND cancellation_reason IN ('attendee_cancelled', 'event_cancelled')
        )
    )
);

CREATE TABLE IF NOT EXISTS outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Ticketing event ID used as the Kafka message key.
    aggregate_id UUID NOT NULL,
    event_type TEXT NOT NULL,
    -- The listing snapshot or deletion marker includes the listing version.
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT outbox_events_event_type_not_blank CHECK (btrim(event_type) <> ''),
    CONSTRAINT outbox_events_payload_object_check CHECK (jsonb_typeof(payload) = 'object')
);

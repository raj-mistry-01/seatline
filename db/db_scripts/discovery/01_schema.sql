CREATE TABLE IF NOT EXISTS event_listings (
    event_id UUID PRIMARY KEY,
    event_code TEXT,
    name TEXT,
    venue TEXT,
    category TEXT,
    starts_at TIMESTAMPTZ,
    ticket_price_paise BIGINT,
    available_seats INTEGER,
    source_version BIGINT NOT NULL,
    deleted_at TIMESTAMPTZ,
    CONSTRAINT event_listings_source_version_check CHECK (source_version >= 1),
    CONSTRAINT event_listings_ticket_price_check CHECK (ticket_price_paise >= 0),
    CONSTRAINT event_listings_available_seats_check CHECK (available_seats >= 0),
    -- A deletion may arrive before any snapshot. Keep its ID and version
    -- so an older message cannot make the event visible again.
    CONSTRAINT event_listings_active_fields_check CHECK (
        deleted_at IS NOT NULL OR (
            event_code IS NOT NULL AND name IS NOT NULL AND venue IS NOT NULL
            AND category IS NOT NULL AND starts_at IS NOT NULL
            AND ticket_price_paise IS NOT NULL AND available_seats IS NOT NULL
        )
    )
);

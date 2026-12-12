CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS event_listings_active_start_idx
    ON event_listings (starts_at, event_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS event_listings_active_category_start_idx
    ON event_listings (lower(category), starts_at, event_id)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS event_listings_active_price_idx
    ON event_listings (ticket_price_paise)
    WHERE deleted_at IS NULL;

-- Use lower(name) or lower(venue) with LIKE for case-insensitive substring search.
CREATE INDEX IF NOT EXISTS event_listings_active_name_trgm_idx
    ON event_listings USING GIN (lower(name) gin_trgm_ops)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS event_listings_active_venue_trgm_idx
    ON event_listings USING GIN (lower(venue) gin_trgm_ops)
    WHERE deleted_at IS NULL;

export const eventListingPayload = `jsonb_build_object(
  'id', id, 'code', code, 'name', name, 'venue', venue, 'category', category,
  'startsAt', to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'ticketPricePaise', ticket_price_paise,
  'availableSeats', available_seats, 'listingVersion', listing_version
)`;

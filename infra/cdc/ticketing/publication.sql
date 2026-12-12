-- Run once in ticketing_db after applying the Ticketing schema.
CREATE PUBLICATION seatline_ticketing_outbox_pub
FOR TABLE public.outbox_events
WITH (publish = 'insert');

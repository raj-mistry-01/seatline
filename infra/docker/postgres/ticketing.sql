\getenv app_password SEATLINE_TICKETING_PASSWORD
\getenv cdc_password SEATLINE_CDC_PASSWORD
CREATE ROLE seatline_ticketing LOGIN PASSWORD :'app_password';
CREATE ROLE seatline_cdc LOGIN REPLICATION PASSWORD :'cdc_password';
GRANT USAGE ON SCHEMA public TO seatline_ticketing, seatline_cdc;
GRANT SELECT, INSERT, UPDATE ON public.events, public.bookings TO seatline_ticketing;
GRANT SELECT, INSERT ON public.outbox_events TO seatline_ticketing;
GRANT SELECT ON public.outbox_events TO seatline_cdc;
\ir publication.sql

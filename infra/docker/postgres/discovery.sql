\getenv reader_password SEATLINE_DISCOVERY_PASSWORD
\getenv writer_password SEATLINE_PROJECTION_PASSWORD
CREATE ROLE seatline_discovery LOGIN PASSWORD :'reader_password';
CREATE ROLE seatline_projection LOGIN PASSWORD :'writer_password';
GRANT USAGE ON SCHEMA public TO seatline_discovery, seatline_projection;
GRANT SELECT ON public.event_listings TO seatline_discovery;
GRANT SELECT, INSERT, UPDATE ON public.event_listings TO seatline_projection;

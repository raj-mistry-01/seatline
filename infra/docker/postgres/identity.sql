\getenv app_password SEATLINE_IDENTITY_PASSWORD
CREATE ROLE seatline_identity LOGIN PASSWORD :'app_password';
GRANT USAGE ON SCHEMA public TO seatline_identity;
GRANT SELECT, INSERT, UPDATE ON public.users, public.admin_invitations TO seatline_identity;

\getenv approved_email SEATLINE_APPROVED_ADMIN_EMAIL
INSERT INTO public.admin_invitations (email, code_hash, created_at, expires_at)
SELECT lower(btrim(:'approved_email')), decode(repeat('00', 32), 'hex'),
       CURRENT_TIMESTAMP - INTERVAL '2 minutes', CURRENT_TIMESTAMP - INTERVAL '1 minute'
WHERE btrim(:'approved_email') <> ''
ON CONFLICT ((lower(email))) DO NOTHING;

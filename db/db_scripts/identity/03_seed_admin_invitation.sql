-- Local development only. This invitation uses a publicly known demo code.
-- Email: admin@example.test
-- Demo code: seatline-local-admin-demo
INSERT INTO admin_invitations (email, code_hash, expires_at)
VALUES (
    'admin@example.test',
    sha256(convert_to('seatline-local-admin-demo', 'UTF8')),
    CURRENT_TIMESTAMP + INTERVAL '24 hours'
)
ON CONFLICT ((lower(email))) DO NOTHING;

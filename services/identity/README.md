# Identity

`POST /api/auth/register` creates an attendee account. `POST /api/auth/login` accepts the email and password and returns an access token, its `Bearer` type, and its lifetime in seconds. Both unknown emails and incorrect passwords return `401` with the same message.

## Local configuration

Use `services/identity/.env.local` for local runtime settings:

```dotenv
IDENTITY_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:5432/identity_db
IDENTITY_JWT_PRIVATE_KEY=BASE64_PKCS8_RSA_PRIVATE_KEY
```

Use an RSA key of at least 2048 bits in PKCS#8 DER format, encoded as Base64. Keep the private key in Identity's runtime environment. The access token uses `RS256`, issuer `seatline-identity`, audience `seatline-api`, and a 15-minute lifetime. Its subject is the Identity user ID, and its `role` claim comes from the stored account.

The integration suite uses the separate `identity_test` database and generates its own signing key. Run it from the repo root with `npm test -w @seatline/identity`.

## Admin invitation emails

Apply the Identity scripts from `db/db_scripts/identity/` on `feature/db-scripts`. A row in `admin_invitations` is the manual approval for that address. Use the demo row for SQL development and add your own approved address to try delivery to a real mailbox.

To approve an address in `identity_db`, replace the example here and run it in pgAdmin. The placeholder code is expired so the user must request a fresh code by email.

```sql
INSERT INTO admin_invitations (email, code_hash, created_at, expires_at)
VALUES (
    'your-approved-address@example.com',
    sha256(convert_to(gen_random_uuid()::text, 'UTF8')),
    CURRENT_TIMESTAMP - INTERVAL '2 minutes',
    CURRENT_TIMESTAMP - INTERVAL '1 minute'
)
ON CONFLICT ((lower(email))) DO NOTHING;
```

Configure Nodemailer in the ignored `services/identity/.env.local` file:

```dotenv
IDENTITY_SMTP_HOST=smtp.example.com
IDENTITY_SMTP_PORT=587
IDENTITY_SMTP_USER=YOUR_SMTP_USER
IDENTITY_SMTP_PASSWORD=YOUR_SMTP_PASSWORD
IDENTITY_SMTP_FROM=seatline@example.com
```

The admin signup form can send `POST /api/auth/admin-invitations` with an `email` field. Identity sends the code to the approved address and returns the same `202` message for every valid email. The code expires after 15 minutes. Requests within a minute of provisioning or the previous issue are accepted without sending another email.

Submit the email, password, and code to `POST /api/auth/register/admin`. The code is bound to the approved email and is locked after five wrong attempts. A successful request creates the admin account and consumes the code in one database statement. The new admin uses the regular login endpoint.

Apply `01_schema.sql` and `02_indexes.sql` to `identity_test` for the integration tests. The tests provision their own invitations and exercise redemption without SMTP.

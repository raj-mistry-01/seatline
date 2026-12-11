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

-- Use lower(email) in sign-in queries to match this index.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_case_insensitive_idx ON users (lower(email));

CREATE UNIQUE INDEX IF NOT EXISTS admin_invitations_email_case_insensitive_idx
    ON admin_invitations (lower(email));

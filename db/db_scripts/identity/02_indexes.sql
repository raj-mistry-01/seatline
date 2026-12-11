-- Use lower(email) in sign-in queries to match this index.
CREATE UNIQUE INDEX users_email_case_insensitive_idx ON users (lower(email));

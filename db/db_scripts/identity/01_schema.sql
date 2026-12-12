CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'attendee',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT users_role_check CHECK (role IN ('attendee', 'admin'))
);

CREATE TABLE IF NOT EXISTS admin_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    code_hash BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT admin_invitations_code_hash_check CHECK (octet_length(code_hash) = 32),
    CONSTRAINT admin_invitations_expiry_check CHECK (expires_at > created_at),
    CONSTRAINT admin_invitations_used_at_check CHECK (used_at IS NULL OR used_at >= created_at),
    CONSTRAINT admin_invitations_attempts_check CHECK (failed_attempts >= 0)
);

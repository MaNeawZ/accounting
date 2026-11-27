CREATE TABLE IF NOT EXISTS accounting_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(100) NOT NULL,
  email varchar(254) NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'USER' CHECK (role IN ('ADMIN', 'USER')),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES accounting_users(id),
  reviewed_at timestamptz
);
CREATE TABLE IF NOT EXISTS accounting_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS accounting_sessions_user_idx ON accounting_sessions(user_id);
CREATE INDEX IF NOT EXISTS accounting_sessions_expiry_idx ON accounting_sessions(expires_at);
CREATE TABLE IF NOT EXISTS accounting_rate_limits (
  key text PRIMARY KEY,
  attempts integer NOT NULL,
  window_start timestamptz NOT NULL
);

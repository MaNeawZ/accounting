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
CREATE TABLE IF NOT EXISTS accounting_expense_categories (
  id text PRIMARY KEY DEFAULT ('CUSTOM_' || gen_random_uuid()::text),
  user_id uuid REFERENCES accounting_users(id) ON DELETE CASCADE,
  name varchar(60) NOT NULL CHECK (length(trim(name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS accounting_expense_categories_owner_name_idx ON accounting_expense_categories (user_id, lower(name));
INSERT INTO accounting_expense_categories (id, name) VALUES ('FOOD', 'ของกิน'), ('DEBT', 'หนี้'), ('SUPPLIES', 'ของใช้'), ('FUEL', 'ค่าน้ำมัน') ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS accounting_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  description varchar(160) NOT NULL,
  amount numeric(10, 2) NOT NULL CHECK (amount > 0),
  expense_date date NOT NULL,
  category text NOT NULL,
  notes varchar(1000) NOT NULL DEFAULT '',
  ocr_text text NOT NULL DEFAULT '' CHECK (length(ocr_text) <= 20000),
  slip_image bytea NOT NULL CHECK (octet_length(slip_image) <= 1048576),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, submission_id)
);
CREATE INDEX IF NOT EXISTS accounting_expenses_owner_date_idx ON accounting_expenses(user_id, expense_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS accounting_expenses_date_idx ON accounting_expenses(expense_date DESC, created_at DESC);
ALTER TABLE accounting_expenses DROP CONSTRAINT IF EXISTS accounting_expenses_category_check;
ALTER TABLE accounting_expenses DROP CONSTRAINT IF EXISTS accounting_expenses_category_fkey;
ALTER TABLE accounting_expenses ADD CONSTRAINT accounting_expenses_category_fkey FOREIGN KEY (category) REFERENCES accounting_expense_categories(id);

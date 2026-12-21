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
  slip_image bytea CHECK (octet_length(slip_image) <= 1048576),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, submission_id)
);
CREATE INDEX IF NOT EXISTS accounting_expenses_owner_date_idx ON accounting_expenses(user_id, expense_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS accounting_expenses_date_idx ON accounting_expenses(expense_date DESC, created_at DESC);
ALTER TABLE accounting_expenses DROP CONSTRAINT IF EXISTS accounting_expenses_category_check;
ALTER TABLE accounting_expenses DROP CONSTRAINT IF EXISTS accounting_expenses_category_fkey;
ALTER TABLE accounting_expenses ADD CONSTRAINT accounting_expenses_category_fkey FOREIGN KEY (category) REFERENCES accounting_expense_categories(id);
CREATE TABLE IF NOT EXISTS accounting_couples (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'DECLINED', 'ENDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  CHECK (requester_id <> partner_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS accounting_couples_pending_idx ON accounting_couples(requester_id, partner_id) WHERE status = 'PENDING';
CREATE TABLE IF NOT EXISTS accounting_couple_members (
  user_id uuid PRIMARY KEY REFERENCES accounting_users(id) ON DELETE CASCADE,
  couple_id uuid NOT NULL REFERENCES accounting_couples(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS accounting_couple_members_pair_idx ON accounting_couple_members(couple_id);
CREATE TABLE IF NOT EXISTS accounting_couple_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES accounting_couples(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('SPLIT', 'LOAN', 'SETTLEMENT', 'SAVING_IN', 'SAVING_OUT', 'INVEST', 'RETURN')),
  description varchar(160) NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  partner_share numeric(10,2) NOT NULL DEFAULT 0 CHECK (partner_share >= 0 AND partner_share <= amount),
  expense_id uuid REFERENCES accounting_expenses(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (couple_id, submission_id),
  UNIQUE (couple_id, expense_id),
  CHECK ((kind = 'SPLIT' AND expense_id IS NOT NULL) OR (kind <> 'SPLIT' AND expense_id IS NULL))
);
CREATE INDEX IF NOT EXISTS accounting_couple_entries_pair_idx ON accounting_couple_entries(couple_id, entry_date DESC, created_at DESC);
ALTER TABLE accounting_couple_entries ADD COLUMN IF NOT EXISTS partner_percent numeric(5,2) CHECK (partner_percent >= 0 AND partner_percent <= 100);
ALTER TABLE accounting_expenses ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'BANK_TRANSFER' CHECK (payment_method IN ('CASH', 'BANK_TRANSFER'));
ALTER TABLE accounting_expenses ALTER COLUMN slip_image DROP NOT NULL;
ALTER TABLE accounting_expenses DROP CONSTRAINT IF EXISTS accounting_expenses_payment_slip_check;
ALTER TABLE accounting_expenses ADD CONSTRAINT accounting_expenses_payment_slip_check CHECK (payment_method = 'CASH' OR slip_image IS NOT NULL);
CREATE TABLE IF NOT EXISTS accounting_incomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  description varchar(160) NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  income_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, submission_id)
);
CREATE INDEX IF NOT EXISTS accounting_incomes_owner_date_idx ON accounting_incomes(user_id, income_date DESC, created_at DESC);
CREATE TABLE IF NOT EXISTS accounting_monthly_budgets (
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (user_id, month)
);
CREATE TABLE IF NOT EXISTS accounting_saving_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  name varchar(100) NOT NULL,
  target numeric(10,2) NOT NULL CHECK (target > 0),
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, submission_id)
);
CREATE TABLE IF NOT EXISTS accounting_goal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES accounting_saving_goals(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('ADD','WITHDRAW')),
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (goal_id, submission_id)
);
CREATE TABLE IF NOT EXISTS accounting_notification_settings (
  user_id uuid PRIMARY KEY REFERENCES accounting_users(id) ON DELETE CASCADE,
  partner_expense boolean NOT NULL DEFAULT true,
  budget_alert boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS accounting_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('PARTNER_EXPENSE','BUDGET_ALERT')),
  event_key text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  href text NOT NULL,
  couple_id uuid REFERENCES accounting_couples(id) ON DELETE CASCADE,
  expense_id uuid REFERENCES accounting_expenses(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (user_id, event_key)
);
CREATE INDEX IF NOT EXISTS accounting_notifications_owner_idx ON accounting_notifications(user_id, created_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS accounting_food_budgets (
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  daily_amount numeric(10,2) NOT NULL CHECK (daily_amount > 0),
  PRIMARY KEY (user_id, month)
);
CREATE TABLE IF NOT EXISTS accounting_push_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  public_key text NOT NULL,
  private_key text NOT NULL
);
CREATE TABLE IF NOT EXISTS accounting_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  session_hash text NOT NULL REFERENCES accounting_sessions(token_hash) ON DELETE CASCADE,
  endpoint_hash text NOT NULL UNIQUE,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounting_push_owner_idx ON accounting_push_subscriptions(user_id);
ALTER TABLE accounting_notification_settings ADD COLUMN IF NOT EXISTS push_since timestamptz NOT NULL DEFAULT now();
CREATE TABLE IF NOT EXISTS accounting_push_deliveries (
  notification_id uuid NOT NULL REFERENCES accounting_notifications(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES accounting_push_subscriptions(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('sending','sent','failed')),
  attempts integer NOT NULL DEFAULT 1,
  last_attempt timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id,subscription_id)
);
CREATE TABLE IF NOT EXISTS accounting_couple_repayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES accounting_couples(id) ON DELETE CASCADE,
  source_entry_id uuid NOT NULL REFERENCES accounting_couple_entries(id) ON DELETE CASCADE,
  payer_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('CASH','BANK_TRANSFER')),
  slip_image bytea,
  paid_date date NOT NULL,
  notes varchar(500) NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES accounting_users(id) ON DELETE SET NULL,
  review_note varchar(300) NOT NULL DEFAULT '',
  UNIQUE (couple_id,payer_id,submission_id),
  CHECK (payer_id<>recipient_id),
  CHECK (payment_method='CASH' OR slip_image IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS accounting_repayments_source_idx ON accounting_couple_repayments(source_entry_id,created_at DESC,id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS accounting_repayments_pending_idx ON accounting_couple_repayments(source_entry_id) WHERE status='PENDING';
ALTER TABLE accounting_couple_entries ADD COLUMN IF NOT EXISTS repayment_id uuid UNIQUE REFERENCES accounting_couple_repayments(id) ON DELETE CASCADE;
CREATE TABLE IF NOT EXISTS accounting_repayment_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id uuid NOT NULL REFERENCES accounting_couples(id) ON DELETE CASCADE,
  payer_id uuid NOT NULL REFERENCES accounting_users(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL,
  item_count integer NOT NULL CHECK (item_count > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('CASH','BANK_TRANSFER')),
  slip_image bytea CHECK (octet_length(slip_image) <= 1048576),
  CHECK (payment_method='CASH' OR slip_image IS NOT NULL),
  UNIQUE(couple_id,payer_id,submission_id),
  UNIQUE(id,couple_id,payer_id,payment_method)
);
ALTER TABLE accounting_couple_repayments ADD COLUMN IF NOT EXISTS batch_id uuid;
ALTER TABLE accounting_couple_repayments DROP CONSTRAINT IF EXISTS accounting_couple_repayments_check1;
ALTER TABLE accounting_couple_repayments DROP CONSTRAINT IF EXISTS accounting_repayment_proof_check;
ALTER TABLE accounting_couple_repayments ADD CONSTRAINT accounting_repayment_proof_check CHECK (payment_method='CASH' OR slip_image IS NOT NULL OR batch_id IS NOT NULL);
ALTER TABLE accounting_couple_repayments DROP CONSTRAINT IF EXISTS accounting_repayments_batch_fk;
ALTER TABLE accounting_couple_repayments ADD CONSTRAINT accounting_repayments_batch_fk
  FOREIGN KEY(batch_id,couple_id,payer_id,payment_method) REFERENCES accounting_repayment_batches(id,couple_id,payer_id,payment_method) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS accounting_repayments_batch_idx ON accounting_couple_repayments(batch_id) WHERE batch_id IS NOT NULL;

CREATE OR REPLACE VIEW accounting_repayment_balances AS
SELECT e.id,e.couple_id,e.description,e.entry_date,e.kind,e.created_by AS recipient_id,payer.id AS payer_id,
  (CASE WHEN e.kind='SPLIT' THEN e.partner_share ELSE e.amount END)-paid.approved AS remaining,
  paid.pending
FROM accounting_couple_entries e
JOIN accounting_couples p ON p.id=e.couple_id AND p.status='ACTIVE'
JOIN accounting_couple_members m ON m.couple_id=p.id AND m.user_id<>e.created_by
JOIN accounting_users payer ON payer.id=m.user_id AND payer.status='APPROVED'
JOIN accounting_couple_members other ON other.couple_id=p.id AND other.user_id=e.created_by
JOIN accounting_users recipient ON recipient.id=other.user_id AND recipient.status='APPROVED'
CROSS JOIN LATERAL (
  SELECT coalesce(sum(r.amount) FILTER (WHERE r.status='APPROVED'),0) AS approved,
    coalesce(sum(r.amount) FILTER (WHERE r.status='PENDING'),0) AS pending
  FROM accounting_couple_repayments r WHERE r.source_entry_id=e.id
) paid
WHERE e.kind IN ('SPLIT','LOAN');

CREATE OR REPLACE VIEW accounting_repayment_limits AS
SELECT m.couple_id,m.user_id AS payer_id,
  bool_or(e.kind='SETTLEMENT' AND e.repayment_id IS NULL AND e.created_by=m.user_id) AS legacy,
  sum((CASE WHEN e.kind='SPLIT' THEN e.partner_share ELSE e.amount END) *
    (CASE WHEN e.created_by=m.user_id THEN -1 ELSE 1 END)) AS owed,
  coalesce((SELECT sum(r.amount) FROM accounting_couple_repayments r
    WHERE r.couple_id=m.couple_id AND r.payer_id=m.user_id AND r.status='PENDING'),0) AS pending
FROM accounting_couple_members m JOIN accounting_couple_entries e ON e.couple_id=m.couple_id
WHERE e.kind IN ('SPLIT','LOAN','SETTLEMENT')
GROUP BY m.couple_id,m.user_id;
ALTER TABLE accounting_notification_settings ADD COLUMN IF NOT EXISTS repayment_alert boolean NOT NULL DEFAULT true;
ALTER TABLE accounting_notifications DROP CONSTRAINT IF EXISTS accounting_notifications_type_check;
ALTER TABLE accounting_notifications ADD CONSTRAINT accounting_notifications_type_check CHECK (type IN ('PARTNER_EXPENSE','BUDGET_ALERT','REPAYMENT_REQUEST','REPAYMENT_STATUS'));
ALTER TABLE accounting_incomes ADD COLUMN IF NOT EXISTS budget_month date CHECK (extract(day FROM budget_month)=1);

CREATE INDEX IF NOT EXISTS accounting_incomes_budget_cycle_idx ON accounting_incomes(user_id,budget_month,income_date);

-- Early income assigned to a future month starts that month's spending period.
-- Each expense belongs to one budget month and keeps its actual payment date.
CREATE OR REPLACE VIEW accounting_budget_expenses AS
SELECT e.*, coalesce((
  SELECT max(i.budget_month) FROM accounting_incomes i
  WHERE i.user_id=e.user_id AND i.income_date<=e.expense_date
    AND i.budget_month>date_trunc('month',e.expense_date::timestamp)::date
),date_trunc('month',e.expense_date::timestamp)::date) AS budget_month
FROM accounting_expenses e;

-- Confirmed transfers are separate from earned income and original expenses.
-- Personal history remains part of each participant's cash flow after unlinking.
CREATE OR REPLACE VIEW accounting_repayment_flows AS
SELECT r.id, flow.user_id, flow.kind, r.amount, r.paid_date AS flow_date,
  e.description, e.expense_id, e.id AS source_entry_id, r.reviewed_at AS created_at,
  coalesce((SELECT max(i.budget_month) FROM accounting_incomes i
    WHERE i.user_id=flow.user_id AND i.income_date<=r.paid_date
      AND i.budget_month>date_trunc('month',r.paid_date::timestamp)::date
  ),date_trunc('month',r.paid_date::timestamp)::date) AS budget_month
FROM accounting_couple_repayments r
JOIN accounting_couple_entries e ON e.id=r.source_entry_id
CROSS JOIN LATERAL (VALUES (r.recipient_id,'REPAYMENT_IN'),(r.payer_id,'REPAYMENT_OUT')) flow(user_id,kind)
WHERE r.status='APPROVED';

CREATE TABLE IF NOT EXISTS accounting_password_resets (
  user_id uuid PRIMARY KEY REFERENCES accounting_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  otp_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL,
  delivered boolean NOT NULL DEFAULT false,
  requested_at timestamptz NOT NULL DEFAULT now()
);

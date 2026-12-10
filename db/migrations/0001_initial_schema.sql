-- Kabana (Caabana) Initial PostgreSQL Schema
-- Requires PostgreSQL 16+ with pgcrypto and btree_gist extensions.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Single Administrator Account (enforced via singleton_guard = TRUE)
CREATE TABLE IF NOT EXISTS admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_guard BOOLEAN NOT NULL DEFAULT TRUE UNIQUE CHECK (singleton_guard = TRUE),
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ADMIN' CHECK (role = 'ADMIN'),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  recovery_codes_hashes JSONB NOT NULL DEFAULT '[]'::jsonb,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TIMESTAMPTZ,
  password_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Server-managed Admin Sessions
CREATE TABLE IF NOT EXISTS admin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_secret TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  mfa_pending BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_hash
  ON admin_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_active
  ON admin_sessions (admin_id, expires_at)
  WHERE revoked_at IS NULL;

-- Login Attempt Tracking for Rate Limiting & Lockouts
CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGSERIAL PRIMARY KEY,
  identifier TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  succeeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_lookup
  ON login_attempts (identifier, ip_address, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_recent
  ON login_attempts (ip_address, created_at DESC);

-- Password Reset Recovery Tokens (single-use, hashed)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cabins
CREATE TABLE IF NOT EXISTS cabins (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  day_price_lkr INTEGER NOT NULL CHECK (day_price_lkr > 0),
  night_price_lkr INTEGER NOT NULL CHECK (night_price_lkr > 0),
  max_guests INTEGER NOT NULL DEFAULT 2 CHECK (max_guests BETWEEN 1 AND 10),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Singleton Application Settings
CREATE TABLE IF NOT EXISTS app_settings (
  singleton_guard BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton_guard = TRUE),
  bank_name TEXT NOT NULL,
  account_holder TEXT NOT NULL,
  account_number TEXT NOT NULL,
  bank_branch TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL,
  check_in_time TEXT NOT NULL DEFAULT '14:00',
  check_out_time TEXT NOT NULL DEFAULT '11:00',
  day_start_time TEXT NOT NULL DEFAULT '10:00',
  day_end_time TEXT NOT NULL DEFAULT '17:00',
  default_deposit_percent INTEGER NOT NULL DEFAULT 50 CHECK (default_deposit_percent BETWEEN 1 AND 100),
  hold_expiration_minutes INTEGER NOT NULL DEFAULT 180 CHECK (hold_expiration_minutes BETWEEN 15 AND 10080),
  allow_same_day_turnaround BOOLEAN NOT NULL DEFAULT TRUE,
  booking_restrictions TEXT NOT NULL DEFAULT 'Maximum 2 guests per cabin. Valid NIC/Passport required at check-in.',
  booking_instructions TEXT NOT NULL DEFAULT 'Transfer the required deposit to the bank account below using your booking reference, then send your payment slip via WhatsApp.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bookings & Holds
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference TEXT NOT NULL UNIQUE,
  cabin_id INTEGER NOT NULL REFERENCES cabins(id) ON DELETE RESTRICT,
  stay_type TEXT NOT NULL CHECK (stay_type IN ('day', 'overnight')),
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  effective_end_date DATE NOT NULL,
  nights INTEGER NOT NULL CHECK (nights >= 0),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_phone_normalized TEXT NOT NULL,
  customer_email TEXT,
  guests_count INTEGER NOT NULL CHECK (guests_count BETWEEN 1 AND 10),
  special_requests TEXT,
  total_amount_lkr INTEGER NOT NULL CHECK (total_amount_lkr >= 0),
  required_deposit_lkr INTEGER NOT NULL CHECK (required_deposit_lkr >= 0 AND required_deposit_lkr <= total_amount_lkr),
  verified_paid_lkr INTEGER NOT NULL DEFAULT 0 CHECK (verified_paid_lkr >= 0),
  booking_status TEXT NOT NULL CHECK (booking_status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED')),
  hold_expires_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  internal_notes TEXT,
  source TEXT NOT NULL DEFAULT 'PUBLIC' CHECK (source IN ('PUBLIC', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_booking_dates_valid CHECK (
    (stay_type = 'overnight' AND check_out > check_in AND effective_end_date = check_out AND nights = (check_out - check_in))
    OR
    (stay_type = 'day' AND check_out = check_in AND effective_end_date = (check_in + 1) AND nights = 0)
  ),
  CONSTRAINT excl_confirmed_cabin_dates EXCLUDE USING gist (
    cabin_id WITH =,
    daterange(check_in, effective_end_date, '[)') WITH &&
  ) WHERE (booking_status = 'CONFIRMED')
);

CREATE INDEX IF NOT EXISTS idx_bookings_cabin_dates
  ON bookings (cabin_id, check_in, effective_end_date);
CREATE INDEX IF NOT EXISTS idx_bookings_status_hold
  ON bookings (booking_status, hold_expires_at);
CREATE INDEX IF NOT EXISTS idx_bookings_phone_ref
  ON bookings (booking_reference, customer_phone_normalized);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at
  ON bookings (created_at DESC);

-- Immutable Payment Verification Ledger
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  amount_lkr INTEGER NOT NULL CHECK (amount_lkr > 0),
  payment_date DATE NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('BANK_DEPOSIT', 'BANK_TRANSFER', 'CASH')),
  reference_note TEXT,
  internal_note TEXT,
  recorded_by_admin_id UUID NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_booking_created
  ON payments (booking_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_date
  ON payments (payment_date DESC);

-- Immutable Audit Trail
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  action TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ADMIN', 'PUBLIC', 'SYSTEM')),
  actor_id TEXT,
  target_type TEXT,
  target_id TEXT,
  ip_address TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
  ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action
  ON audit_logs (action, created_at DESC);

-- Enforce immutability of payments and audit_logs at the database trigger level
CREATE OR REPLACE FUNCTION prevent_immutable_row_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; % operations are prohibited.', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_payments_immutable ON payments;
CREATE TRIGGER trg_payments_immutable
  BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_row_mutation();

-- Least-privilege grants for the runtime application role (caabana_app)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'caabana_app') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM caabana_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      admins,
      admin_sessions,
      login_attempts,
      password_reset_tokens,
      cabins,
      app_settings,
      bookings
    TO caabana_app;
    GRANT SELECT ON schema_migrations TO caabana_app;
    GRANT SELECT, INSERT ON payments, audit_logs TO caabana_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO caabana_app;
  END IF;
END
$$;

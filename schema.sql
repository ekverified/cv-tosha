CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT,
  password_hash TEXT NOT NULL, email_verified BOOLEAN DEFAULT FALSE,
  verify_token TEXT, reset_token TEXT, reset_expires TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS cv_profiles(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT, target_country TEXT, target_region TEXT, target_job TEXT,
  data JSONB NOT NULL DEFAULT '{}', template_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_cvp_user ON cv_profiles(user_id);
CREATE TABLE IF NOT EXISTS cv_generations(
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cv_profile_id INT REFERENCES cv_profiles(id) ON DELETE SET NULL,
  generation_type TEXT NOT NULL, country TEXT, template TEXT,
  snapshot JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_gen_user ON cv_generations(user_id);
-- user_id is nulled (not deleted) on account deletion so abuse prevention keeps working; only hashes are kept
CREATE TABLE IF NOT EXISTS free_cv_usage(
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL,
  ip_hash TEXT, device_hash TEXT, fp_hash TEXT, used_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_free_ip ON free_cv_usage(ip_hash);
CREATE INDEX IF NOT EXISTS idx_free_dev ON free_cv_usage(device_hash);
CREATE TABLE IF NOT EXISTS admin_users(
  id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'support');
CREATE TABLE IF NOT EXISTS payments(
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE SET NULL,
  amount INT NOT NULL, currency TEXT NOT NULL DEFAULT 'KES', payment_method TEXT DEFAULT 'MPESA_TILL',
  till_number TEXT, transaction_code TEXT UNIQUE NOT NULL, phone TEXT, note TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING', verified_by INT REFERENCES admin_users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_pay_status ON payments(status);
CREATE TABLE IF NOT EXISTS premium_credits(
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  credits INT NOT NULL DEFAULT 0 CHECK (credits >= 0), updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS countries(
  id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, region TEXT NOT NULL,
  rules_json JSONB NOT NULL DEFAULT '{}', active BOOLEAN DEFAULT TRUE);
CREATE TABLE IF NOT EXISTS templates(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, config JSONB NOT NULL DEFAULT '{}',
  ats_compatible BOOLEAN DEFAULT TRUE, premium_only BOOLEAN DEFAULT FALSE, active BOOLEAN DEFAULT TRUE,
  countries TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS audit_logs(
  id SERIAL PRIMARY KEY, user_id INT, admin_id INT, action TEXT NOT NULL,
  metadata JSONB, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS ai_usage(
  id SERIAL PRIMARY KEY, user_id INT, kind TEXT, provider TEXT, model TEXT, ok BOOLEAN,
  created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS events(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, props JSONB, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_events_name ON events(name);
ALTER TABLE users ADD COLUMN IF NOT EXISTS lifetime BOOLEAN DEFAULT FALSE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS plan TEXT DEFAULT 'starter';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS credits_granted INT DEFAULT 1;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS checkout_request_id TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS auto_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS flag TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_checkout ON payments(checkout_request_id) WHERE checkout_request_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS mpesa_transactions(
  id SERIAL PRIMARY KEY, trans_id TEXT UNIQUE NOT NULL, amount NUMERIC, msisdn TEXT, bill_ref TEXT, shortcode TEXT,
  raw JSONB, claimed_payment_id INT, created_at TIMESTAMPTZ DEFAULT now());

-- Recoverable codes for admin fallback when email delivery fails (expire after 24h)
ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_code TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_code_expires TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_expires TIMESTAMPTZ;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS reset_token TEXT;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS reset_expires TIMESTAMPTZ;

-- Draft versions (last N kept per CV)
CREATE TABLE IF NOT EXISTS cv_versions(
  id SERIAL PRIMARY KEY,
  cv_profile_id INT NOT NULL REFERENCES cv_profiles(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}',
  label TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cv_versions_profile ON cv_versions(cv_profile_id, created_at DESC);

-- View-only share links (watermarked, expire)
CREATE TABLE IF NOT EXISTS cv_shares(
  id SERIAL PRIMARY KEY,
  token TEXT UNIQUE NOT NULL,
  cv_profile_id INT NOT NULL REFERENCES cv_profiles(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  generation_id INT REFERENCES cv_generations(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  views INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cv_shares_token ON cv_shares(token);

-- Admin notes on payments (column may already exist as note)
ALTER TABLE payments ADD COLUMN IF NOT EXISTS admin_note TEXT;

CREATE INDEX IF NOT EXISTS idx_pay_user ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_cvp_updated ON cv_profiles(updated_at DESC);

CREATE TABLE IF NOT EXISTS jobs(
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  organization TEXT,
  location TEXT,
  country TEXT,
  sector TEXT,
  level TEXT,
  description TEXT,
  requirements TEXT,
  url TEXT,
  source TEXT DEFAULT 'manual',
  active BOOLEAN DEFAULT TRUE,
  posted_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_jobs_active ON jobs(active, posted_at DESC);
CREATE TABLE IF NOT EXISTS job_saves(
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id INT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'saved',
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, job_id)
);

CREATE TABLE IF NOT EXISTS job_applications(
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id INT REFERENCES jobs(id) ON DELETE SET NULL,
  external_id TEXT,
  title TEXT,
  organization TEXT,
  apply_url TEXT,
  status TEXT DEFAULT 'opened',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_job_app_user ON job_applications(user_id, created_at DESC);

-- Paystack + subscription support
ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS days_granted INT DEFAULT 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_ref TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_provider_ref ON payments(provider_ref) WHERE provider_ref IS NOT NULL;
-- Paystack references are not 8-12 char M-PESA codes; allow longer unique codes
ALTER TABLE payments ALTER COLUMN transaction_code DROP NOT NULL;

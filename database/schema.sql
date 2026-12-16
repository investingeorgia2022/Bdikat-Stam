-- ============================================================================
-- K'tav Vault Studio — Production PostgreSQL Schema (Supabase Ready + RLS)
-- ============================================================================
-- Run this migration in your Supabase SQL Editor to enable full production
-- multi-tenant persistence with Row Level Security (RLS).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'sofer' CHECK (role IN ('private_owner', 'sofer', 'machon_admin')),
  sofer_license_id TEXT DEFAULT '',
  default_script TEXT NOT NULL DEFAULT 'beis_yosef' CHECK (default_script IN ('beis_yosef', 'arizal', 'vellish')),
  plan_tier TEXT NOT NULL DEFAULT 'starter' CHECK (plan_tier IN ('starter', 'sofer_pro', 'machon_enterprise')),
  credits_balance INTEGER NOT NULL DEFAULT 3 CHECK (credits_balance >= 0),
  stripe_customer_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Subscriptions
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL CHECK (plan_id IN ('starter', 'sofer_pro', 'machon_enterprise')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled')),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Transactions (Subscriptions + Never-Expiring Credit Packs)
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('subscription', 'one_time')),
  item_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  credits_delta INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'failed', 'refunded')),
  provider_ref TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. STAM Vault Items
CREATE TABLE IF NOT EXISTS public.stam_vault_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_name TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('sefer_torah', 'tefillin_yad', 'tefillin_rosh', 'mezuzah', 'megillah')),
  script_style TEXT NOT NULL DEFAULT 'beis_yosef' CHECK (script_style IN ('beis_yosef', 'arizal', 'vellish')),
  room_or_label TEXT NOT NULL DEFAULT '',
  is_public_mezuzah BOOLEAN NOT NULL DEFAULT FALSE,
  columns_checked INTEGER NOT NULL DEFAULT 0,
  total_columns INTEGER NOT NULL DEFAULT 1,
  last_checked_at TIMESTAMPTZ,
  next_check_due TIMESTAMPTZ,
  latest_verdict TEXT NOT NULL DEFAULT 'pending' CHECK (
    latest_verdict IN ('mehadrin', 'bdieved', 'needs_repair', 'rabbi_review', 'pasul', 'pending')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Inspections
CREATE TABLE IF NOT EXISTS public.inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID REFERENCES public.stam_vault_items(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  verdict TEXT NOT NULL CHECK (verdict IN ('mehadrin', 'bdieved', 'needs_repair', 'rabbi_review', 'pasul')),
  optical_blur_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  optical_glare_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_letters INTEGER NOT NULL DEFAULT 0,
  escalated_letters_count INTEGER NOT NULL DEFAULT 0,
  arbitrator_model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  dibuk_count INTEGER NOT NULL DEFAULT 0,
  crack_count INTEGER NOT NULL DEFAULT 0,
  missing_extra_count INTEGER NOT NULL DEFAULT 0,
  kesidran_irreparable BOOLEAN NOT NULL DEFAULT FALSE,
  sacred_name_alerts INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  certificate_code TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Letter Anomalies
CREATE TABLE IF NOT EXISTS public.letter_anomalies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID NOT NULL REFERENCES public.inspections(id) ON DELETE CASCADE,
  letter_index INTEGER NOT NULL,
  expected_char TEXT NOT NULL DEFAULT '',
  detected_char TEXT NOT NULL DEFAULT '',
  bbox_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  anomaly_type TEXT NOT NULL CHECK (
    anomaly_type IN (
      'body_dibuk', 'tagin_contact', 'hefsek_crack', 'internal_touch',
      'confusable_form', 'chaser_missing', 'yeter_extra', 'tagin_missing', 'parchment_hole'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('mehadrin', 'bdieved', 'needs_repair', 'rabbi_review', 'pasul')),
  local_confidence DOUBLE PRECISION NOT NULL DEFAULT 0,
  arbitrator_verdict_json JSONB,
  child_test_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    child_test_status IN ('pending', 'passed', 'failed', 'rabbi_review')
  ),
  is_sacred_name BOOLEAN NOT NULL DEFAULT FALSE,
  resolved BOOLEAN NOT NULL DEFAULT FALSE
);

-- 7. Physical Checks (Tefillin Batim & Retzuot / Parchment)
CREATE TABLE IF NOT EXISTS public.physical_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inspection_id UUID NOT NULL REFERENCES public.inspections(id) ON DELETE CASCADE,
  batim_square BOOLEAN NOT NULL DEFAULT TRUE,
  shin_valid BOOLEAN NOT NULL DEFAULT TRUE,
  titura_valid BOOLEAN NOT NULL DEFAULT TRUE,
  retzuot_black BOOLEAN NOT NULL DEFAULT TRUE,
  retzuot_width_ok BOOLEAN NOT NULL DEFAULT TRUE,
  gidin_intact BOOLEAN NOT NULL DEFAULT TRUE,
  parchment_score INTEGER NOT NULL DEFAULT 95 CHECK (parchment_score BETWEEN 0 AND 100),
  notes TEXT NOT NULL DEFAULT ''
);

-- 8. Active Learning Samples (64x64 ONNX Retraining Dataset)
CREATE TABLE IF NOT EXISTS public.active_learning_samples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  script_style TEXT NOT NULL CHECK (script_style IN ('beis_yosef', 'arizal', 'vellish')),
  verified_class_idx INTEGER NOT NULL CHECK (verified_class_idx BETWEEN 0 AND 27),
  verified_char TEXT NOT NULL,
  defect_tag TEXT NOT NULL DEFAULT 'CLEAN' CHECK (defect_tag IN ('CLEAN', 'DAMAGED', 'DIBUK', 'TAGIN_ONLY')),
  binary_crop_64_b64 TEXT NOT NULL,
  color_crop_b64 TEXT NOT NULL,
  source_inspection_id UUID REFERENCES public.inspections(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON public.transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vault_user_due ON public.stam_vault_items(user_id, next_check_due);
CREATE INDEX IF NOT EXISTS idx_inspections_user_created ON public.inspections(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inspections_item ON public.inspections(item_id);
CREATE INDEX IF NOT EXISTS idx_anomalies_inspection ON public.letter_anomalies(inspection_id);
CREATE INDEX IF NOT EXISTS idx_physical_checks_inspection ON public.physical_checks(inspection_id);
CREATE INDEX IF NOT EXISTS idx_al_samples_user_class ON public.active_learning_samples(user_id, script_style, verified_class_idx);

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stam_vault_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.letter_anomalies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.physical_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_learning_samples ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Users manage own subscriptions" ON public.subscriptions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users read own transactions" ON public.transactions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users manage own vault items" ON public.stam_vault_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own inspections" ON public.inspections
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own inspection anomalies" ON public.letter_anomalies
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.inspections i
      WHERE i.id = letter_anomalies.inspection_id AND i.user_id = auth.uid()
    )
  );

CREATE POLICY "Users manage own physical checks" ON public.physical_checks
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.inspections i
      WHERE i.id = physical_checks.inspection_id AND i.user_id = auth.uid()
    )
  );

CREATE POLICY "Users manage own active learning samples" ON public.active_learning_samples
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

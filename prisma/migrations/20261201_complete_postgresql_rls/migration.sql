-- ============================================================================
-- Moffin PostgreSQL Security Hardening & Complete Row Level Security (RLS)
-- Migration: 20261201_complete_postgresql_rls
-- Target Schema: public (28 application tables)
-- Safe & Repeatable: Idempotent DDL; preserves all data, FKs, and indexes.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Lock Down Future Default Privileges Created by Application Role (postgres)
-- ----------------------------------------------------------------------------
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Non-Recursive Authorization Helper Functions (Verified DB Admin Roles)
--    Always verify auth.uid() against public.admins.supabase_user_id and
--    trusted DB columns (never JWT user_metadata).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins a
    WHERE auth.uid() IS NOT NULL
      AND a.supabase_user_id = auth.uid()::text
      AND a.is_active = true
      AND a.role IN (
        'admin'::public."AdminAccountRole",
        'super_admin'::public."AdminAccountRole"
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins a
    WHERE auth.uid() IS NOT NULL
      AND a.supabase_user_id = auth.uid()::text
      AND a.is_active = true
      AND a.role = 'super_admin'::public."AdminAccountRole"
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_super_admin() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Enable Row Level Security Across All 28 Public Tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.admins                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blog_posts                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blogger_accounts           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_bank_accounts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_payment_wallets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_transactions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_withdrawals         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fcfs_queues                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_client_payments     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_confirmations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_destinations       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tier_movement_logs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.top_up_requests            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_bank_accounts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_documents           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_monthly_tiers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_payment_wallets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_tiers               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_wallets             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_withdrawals         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_inquiries          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_reviews            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_settings           ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. Least-Privilege SQL Table & Column Grants
--    Revoke default blanket grants (DELETE, TRUNCATE, TRIGGER, REFERENCES, etc.)
--    from PUBLIC, anon, and authenticated; keep service_role/postgres intact.
-- ----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- 4a. Anonymous (`anon`): read-only access strictly on public website content
GRANT SELECT ON public.website_settings TO anon;
GRANT SELECT ON public.blog_posts       TO anon;
GRANT SELECT ON public.website_reviews  TO anon;

-- 4b. Authenticated (`authenticated`): public reads + admin-gated access
GRANT SELECT ON public.website_settings, public.blog_posts, public.website_reviews TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.website_settings, public.blog_posts, public.website_reviews TO authenticated;

-- Secret-bearing auth tables: strip password_hash & OTP hashes from authenticated
GRANT SELECT (id, name, email, supabase_user_id, role, is_active, last_login_at, created_at, updated_at),
      INSERT (id, name, email, supabase_user_id, role, is_active, created_at, updated_at),
      UPDATE (name, email, supabase_user_id, role, is_active, last_login_at, updated_at),
      DELETE
  ON public.admins TO authenticated;

GRANT SELECT (id, name, email, bio, is_active, last_login_at, created_by_admin_id, created_at, updated_at),
      INSERT (id, name, email, password_hash, bio, is_active, created_by_admin_id, created_at, updated_at),
      UPDATE (name, email, bio, is_active, updated_at),
      DELETE
  ON public.blogger_accounts TO authenticated;

GRANT SELECT (
        id, first_name, last_name, email, mobile_number, local_mobile_number,
        country_code, country_iso, country_name, whatsapp_number,
        local_whatsapp_number, whatsapp_country_code, whatsapp_country_iso,
        telegram_id, profile_photo, document, verification_status,
        rejection_reason, is_active, is_email_verified, email_verified_at,
        current_tier_id, current_tier, current_tier_name,
        current_tier_display_name, commission_mode, manual_commission_rate,
        manual_commission_reason, effective_commission_rate,
        created_at, updated_at
      ),
      UPDATE (
        verification_status, rejection_reason, is_active,
        current_tier_id, current_tier, current_tier_name,
        current_tier_display_name, commission_mode, manual_commission_rate,
        manual_commission_reason, effective_commission_rate, updated_at
      )
  ON public.vendors TO authenticated;

GRANT SELECT (
        id, first_name, last_name, email, mobile, whatsapp_number,
        alternative_mobile_number, platform_url, business_type, telegram_ids,
        role, status, is_active, is_blocked, is_verified, balance,
        last_login_at, created_at, updated_at
      ),
      UPDATE (status, is_active, is_blocked, is_verified, updated_at)
  ON public.clients TO authenticated;

-- Immutable audit trail: authenticated admins can read only
GRANT SELECT ON public.audit_logs TO authenticated;

-- Operational / transactional / portal tables (guarded by strict admin RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.website_inquiries,
  public.vendor_bank_accounts,
  public.vendor_payment_wallets,
  public.vendor_documents,
  public.vendor_wallets,
  public.wallet_transactions,
  public.vendor_tiers,
  public.vendor_monthly_tiers,
  public.tier_movement_logs,
  public.payment_destinations,
  public.top_up_requests,
  public.payment_confirmations,
  public.fcfs_queues,
  public.vendor_withdrawals,
  public.client_bank_accounts,
  public.client_payment_wallets,
  public.client_transactions,
  public.client_wallet_transactions,
  public.client_withdrawals,
  public.legacy_client_payments
TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security Policies (Explicit, Least-Privilege, Zero Recursion)
-- ----------------------------------------------------------------------------

-- [1] public.admins (Supabase Auth linked via supabase_user_id)
DROP POLICY IF EXISTS "admins_select_self_or_superadmin" ON public.admins;
DROP POLICY IF EXISTS "admins_superadmin_insert"         ON public.admins;
DROP POLICY IF EXISTS "admins_superadmin_update"         ON public.admins;
DROP POLICY IF EXISTS "admins_superadmin_delete"         ON public.admins;

CREATE POLICY "admins_select_self_or_superadmin"
  ON public.admins FOR SELECT TO authenticated
  USING (
    public.is_active_admin()
    AND (supabase_user_id = auth.uid()::text OR public.is_active_super_admin())
  );

CREATE POLICY "admins_superadmin_insert"
  ON public.admins FOR INSERT TO authenticated
  WITH CHECK (public.is_active_super_admin());

CREATE POLICY "admins_superadmin_update"
  ON public.admins FOR UPDATE TO authenticated
  USING (public.is_active_super_admin())
  WITH CHECK (public.is_active_super_admin());

CREATE POLICY "admins_superadmin_delete"
  ON public.admins FOR DELETE TO authenticated
  USING (
    public.is_active_super_admin()
    AND supabase_user_id IS DISTINCT FROM auth.uid()::text
  );

-- [2] public.blogger_accounts (SuperAdmin only)
DROP POLICY IF EXISTS "blogger_accounts_superadmin_all" ON public.blogger_accounts;

CREATE POLICY "blogger_accounts_superadmin_all"
  ON public.blogger_accounts FOR ALL TO authenticated
  USING (public.is_active_super_admin())
  WITH CHECK (public.is_active_super_admin());

-- [3] public.website_settings (Public footer config read; SuperAdmin write)
DROP POLICY IF EXISTS "website_settings_public_read"       ON public.website_settings;
DROP POLICY IF EXISTS "website_settings_superadmin_insert" ON public.website_settings;
DROP POLICY IF EXISTS "website_settings_superadmin_update" ON public.website_settings;
DROP POLICY IF EXISTS "website_settings_superadmin_delete" ON public.website_settings;

CREATE POLICY "website_settings_public_read"
  ON public.website_settings FOR SELECT TO anon, authenticated
  USING (id = 'default');

CREATE POLICY "website_settings_superadmin_insert"
  ON public.website_settings FOR INSERT TO authenticated
  WITH CHECK (public.is_active_super_admin());

CREATE POLICY "website_settings_superadmin_update"
  ON public.website_settings FOR UPDATE TO authenticated
  USING (public.is_active_super_admin())
  WITH CHECK (public.is_active_super_admin());

CREATE POLICY "website_settings_superadmin_delete"
  ON public.website_settings FOR DELETE TO authenticated
  USING (public.is_active_super_admin());

-- [4] public.blog_posts (Public published read; Admin read/write all)
DROP POLICY IF EXISTS "blog_posts_public_read_published" ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_admin_read_all"        ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_admin_insert"          ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_admin_update"          ON public.blog_posts;
DROP POLICY IF EXISTS "blog_posts_admin_delete"          ON public.blog_posts;

CREATE POLICY "blog_posts_public_read_published"
  ON public.blog_posts FOR SELECT TO anon, authenticated
  USING (status = 'published'::public."BlogPostStatus");

CREATE POLICY "blog_posts_admin_read_all"
  ON public.blog_posts FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "blog_posts_admin_insert"
  ON public.blog_posts FOR INSERT TO authenticated
  WITH CHECK (public.is_active_admin());

CREATE POLICY "blog_posts_admin_update"
  ON public.blog_posts FOR UPDATE TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "blog_posts_admin_delete"
  ON public.blog_posts FOR DELETE TO authenticated
  USING (public.is_active_admin());

-- [5] public.website_reviews (Public approved read; Admin read/moderate all)
DROP POLICY IF EXISTS "website_reviews_public_read_approved" ON public.website_reviews;
DROP POLICY IF EXISTS "website_reviews_admin_read_all"       ON public.website_reviews;
DROP POLICY IF EXISTS "website_reviews_admin_insert"         ON public.website_reviews;
DROP POLICY IF EXISTS "website_reviews_admin_update"         ON public.website_reviews;
DROP POLICY IF EXISTS "website_reviews_admin_delete"         ON public.website_reviews;

CREATE POLICY "website_reviews_public_read_approved"
  ON public.website_reviews FOR SELECT TO anon, authenticated
  USING (status = 'approved'::public."ReviewStatus");

CREATE POLICY "website_reviews_admin_read_all"
  ON public.website_reviews FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "website_reviews_admin_insert"
  ON public.website_reviews FOR INSERT TO authenticated
  WITH CHECK (public.is_active_admin());

CREATE POLICY "website_reviews_admin_update"
  ON public.website_reviews FOR UPDATE TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "website_reviews_admin_delete"
  ON public.website_reviews FOR DELETE TO authenticated
  USING (public.is_active_admin());

-- [6] public.website_inquiries (PII leads: Admin read + SuperAdmin write)
DROP POLICY IF EXISTS "website_inquiries_admin_select"      ON public.website_inquiries;
DROP POLICY IF EXISTS "website_inquiries_superadmin_insert" ON public.website_inquiries;
DROP POLICY IF EXISTS "website_inquiries_superadmin_update" ON public.website_inquiries;
DROP POLICY IF EXISTS "website_inquiries_superadmin_delete" ON public.website_inquiries;

CREATE POLICY "website_inquiries_admin_select"
  ON public.website_inquiries FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "website_inquiries_superadmin_insert"
  ON public.website_inquiries FOR INSERT TO authenticated
  WITH CHECK (public.is_active_super_admin());

CREATE POLICY "website_inquiries_superadmin_update"
  ON public.website_inquiries FOR UPDATE TO authenticated
  USING (public.is_active_super_admin())
  WITH CHECK (public.is_active_super_admin());

CREATE POLICY "website_inquiries_superadmin_delete"
  ON public.website_inquiries FOR DELETE TO authenticated
  USING (public.is_active_super_admin());

-- [7] public.audit_logs (Immutable log: Admin read-only)
DROP POLICY IF EXISTS "audit_logs_admin_select_only" ON public.audit_logs;

CREATE POLICY "audit_logs_admin_select_only"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_active_admin());

-- [8] public.vendors (Admin read; SuperAdmin update)
DROP POLICY IF EXISTS "vendors_admin_select"      ON public.vendors;
DROP POLICY IF EXISTS "vendors_superadmin_update" ON public.vendors;

CREATE POLICY "vendors_admin_select"
  ON public.vendors FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "vendors_superadmin_update"
  ON public.vendors FOR UPDATE TO authenticated
  USING (public.is_active_super_admin())
  WITH CHECK (public.is_active_super_admin());

-- [9] public.clients (Admin read; SuperAdmin status update)
DROP POLICY IF EXISTS "clients_admin_select"      ON public.clients;
DROP POLICY IF EXISTS "clients_superadmin_update" ON public.clients;

CREATE POLICY "clients_admin_select"
  ON public.clients FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "clients_superadmin_update"
  ON public.clients FOR UPDATE TO authenticated
  USING (public.is_active_super_admin())
  WITH CHECK (public.is_active_super_admin());

-- [10-28] Remaining Financial, KYC, Destination, Tier, FCFS & Client Tables
--         Strict Admin SELECT + SuperAdmin INSERT/UPDATE/DELETE
DO $$
DECLARE
  tbl text;
  strict_tables text[] := ARRAY[
    'top_up_requests',
    'vendor_bank_accounts',
    'vendor_payment_wallets',
    'vendor_documents',
    'vendor_wallets',
    'wallet_transactions',
    'vendor_tiers',
    'vendor_monthly_tiers',
    'tier_movement_logs',
    'payment_destinations',
    'payment_confirmations',
    'fcfs_queues',
    'vendor_withdrawals',
    'client_bank_accounts',
    'client_payment_wallets',
    'client_transactions',
    'client_wallet_transactions',
    'client_withdrawals',
    'legacy_client_payments'
  ];
BEGIN
  FOREACH tbl IN ARRAY strict_tables
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_admin_select"      ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_superadmin_insert" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_superadmin_update" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_superadmin_delete" ON public.%I', tbl, tbl);

    EXECUTE format(
      'CREATE POLICY "%s_admin_select" ON public.%I FOR SELECT TO authenticated USING (public.is_active_admin())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_superadmin_insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_active_super_admin())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_superadmin_update" ON public.%I FOR UPDATE TO authenticated USING (public.is_active_super_admin()) WITH CHECK (public.is_active_super_admin())',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_superadmin_delete" ON public.%I FOR DELETE TO authenticated USING (public.is_active_super_admin())',
      tbl, tbl
    );
  END LOOP;
END
$$;

COMMIT;

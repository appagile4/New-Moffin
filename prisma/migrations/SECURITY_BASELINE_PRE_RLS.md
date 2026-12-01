# Pre-RLS Security Audit Baseline (Snapshot: 2026-12-01)

## Database Environment
- Engine: PostgreSQL (Supabase hosted at `aws-1-ap-northeast-1.pooler.supabase.com`)
- Prisma Backend Connection Role: `postgres` (`rolbypassrls = true`, owns all 28 tables in `public`)
- Exposed API Roles Checked: `anon` (`rolbypassrls = false`), `authenticated` (`rolbypassrls = false`), `service_role` (`rolbypassrls = true`)
- Existing `prisma/migrations` files prior to hardening: None (`prisma db push` workflow)

## Observed Schema & Security State Before Migration
- Total tables in `public`: **28 BASE TABLES**, 0 views, 0 user functions, 0 sequences
- Tables with RLS previously enabled: **2** (`admins`, `vendors`) — 0 policies defined on either table
- Tables with RLS DISABLED (`relrowsecurity = false`): **26**
  - `audit_logs`, `blog_posts`, `blogger_accounts`, `client_bank_accounts`, `client_payment_wallets`,
    `client_transactions`, `client_wallet_transactions`, `client_withdrawals`, `clients`, `fcfs_queues`,
    `legacy_client_payments`, `payment_confirmations`, `payment_destinations`, `tier_movement_logs`,
    `top_up_requests`, `vendor_bank_accounts`, `vendor_documents`, `vendor_monthly_tiers`,
    `vendor_payment_wallets`, `vendor_tiers`, `vendor_wallets`, `vendor_withdrawals`,
    `wallet_transactions`, `website_inquiries`, `website_reviews`, `website_settings`
- Pre-migration Table Privileges:
  - Both `anon` and `authenticated` held `DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` across **all 28 tables** in `public`.
  - Default privileges (`pg_default_acl`) for both `postgres` and `supabase_admin` automatically granted `arwdDxtm` on newly created tables to `anon` and `authenticated`.
- Authentication Architecture Observed:
  - **SuperAdmins / Admins (`public.admins`)**: Linked to Supabase Auth via `admins.supabase_user_id -> auth.users.id` (`adminAuth.service.ts`, `vendorAdminMiddleware.ts`), alongside Express JWT. Two records verified in `auth.users`.
  - **Vendors (`public.vendors`)**, **Clients (`public.clients`)**, **Bloggers (`public.blogger_accounts`)**: Authenticated strictly server-side in Express (`Main Backend`) using `bcryptjs` + JWT (`env.jwtSecret`); no `supabase_user_id` column or Supabase Auth records exist for these tables.

-- ============================================================================
-- StreamPlay admin roles — Supabase setup (run once in Supabase SQL Editor)
-- ============================================================================
--
-- Replaces the retired ADMIN_TOKEN system. Administrators authenticate with
-- Supabase Auth (email + password via signInWithPassword); authorization is
-- enforced SERVER-SIDE by looking up this table on every admin API call.
--
-- SECURITY MODEL
--   * RLS is enabled and NO client policy grants anonymous or general
--     authenticated access to the table as a whole. The ONLY client-visible
--     policy is "read your own row" — an authenticated user can learn their
--     own role (needed by the server verification path when the optional
--     service-role key is not configured), nobody else's, and can never
--     write, insert or delete rows.
--   * Row management happens exclusively in the Supabase Dashboard (SQL
--     editor / Table editor), which runs with elevated privileges and
--     bypasses RLS. Regular users cannot grant themselves a role.
--   * The role value is constrained by CHECK — only 'admin' / 'super_admin'.
--
-- ============================================================================

create table if not exists public.admin_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('admin', 'super_admin')),
  granted_at timestamptz not null default now(),
  granted_by text
);

alter table public.admin_roles enable row level security;

-- Read-your-own-row only (used by the server verification path). No write
-- policies exist on purpose: clients can never modify authorization data.
drop policy if exists "admin role self read" on public.admin_roles;
create policy "admin role self read"
  on public.admin_roles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- BOOTSTRAP THE FIRST SUPER ADMIN (no token involved)
-- ============================================================================
-- 1. Supabase Dashboard -> Authentication -> Users -> "Add user"
--    -> create the user with your own email + password (Auto Confirm User).
-- 2. Copy the user's UID (the "User UID" column on the users list).
-- 3. Run exactly ONE of the following, replacing the UUID with yours:
--
--    insert into public.admin_roles (user_id, role, granted_by)
--    values ('00000000-0000-0000-0000-000000000000', 'super_admin', 'manual bootstrap');
--
-- 4. (Optional, additional admins later — same table, role 'admin'):
--
--    insert into public.admin_roles (user_id, role, granted_by)
--    values ('<OTHER-USER-UUID>', 'admin', '<YOUR-EMAIL>');
--
-- 5. Sign in on the site's Admin Login page with that email + password.
--    A Supabase login WITHOUT a row in this table is NOT an administrator —
--    the backend denies dashboard access (403) by design.
--
-- To revoke an administrator:
--    delete from public.admin_roles where user_id = '<UUID>';
-- ============================================================================

-- Verification helper (run after bootstrap — must return exactly one row):
--   select u.email, r.role, r.granted_at
--   from public.admin_roles r join auth.users u on u.id = r.user_id;

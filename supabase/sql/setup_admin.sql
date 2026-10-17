-- StreamPlay — admin authorization setup (Supabase)
-- ═══════════════════════════════════════════════════════════════════
-- Replaces the retired ADMIN_TOKEN system. Admin access = a Supabase
-- account (email + password) with a row in public.admin_roles.
--
-- STATUS: this script was delivered to the owner and executed on the
-- production Supabase project (confirmed "Success. No rows returned").
-- Kept in-repo as the canonical setup record.
--
-- The application enforces authorization SERVER-SIDE on every admin API
-- call (src/lib/admin-auth.ts): it verifies the caller's Supabase access
-- token, then reads this table. There is no client-side role check that
-- grants anything, no shared token, and no backdoor.
--
-- One-time bootstrap (owner):
--   1. Supabase Dashboard → Authentication → Users → "Add user"
--      (email + password, "Auto Confirm User" checked) — this is YOUR
--      super-admin account.
--   2. Copy the new user's UUID.
--   3. Run the INSERT at the bottom with that UUID.
--
-- Role management (grant/revoke) always happens here in the Dashboard —
-- which bypasses RLS by design. There is deliberately NO client-facing
-- API that can read or write other users' roles.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.admin_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('admin', 'super_admin')),
  granted_at timestamptz not null default now(),
  granted_by text
);

-- Row Level Security: each signed-in user may read ONLY their own row.
-- The server uses either the service-role key (bypasses RLS, recommended
-- with schema-seo-lockdown.sql) or the caller's own access token (which
-- this policy authorizes for exactly one row). Nobody can read, insert,
-- update or delete anyone else's role through the client APIs.
alter table public.admin_roles enable row level security;

drop policy if exists "admin role self read" on public.admin_roles;
create policy "admin role self read"
  on public.admin_roles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- ── Bootstrap the first super admin ─────────────────────────────────
-- Replace the UUID with the one from Dashboard → Authentication → Users.
-- (Already performed by the owner; kept commented as the canonical recipe.)
--
-- insert into public.admin_roles (user_id, role, granted_by)
-- values ('<PASTE-USER-UUID-HERE>', 'super_admin', 'manual bootstrap');

-- ── Grant an additional admin later ─────────────────────────────────
-- insert into public.admin_roles (user_id, role, granted_by)
-- values ('<UUID>', 'admin', '<super-admin-uuid-or-name>');

-- ── Revoke access ───────────────────────────────────────────────────
-- delete from public.admin_roles where user_id = '<UUID>';
-- (takes effect on the very next admin API call — nothing is cached)

-- ── Verify: should return exactly your row ──────────────────────────
-- select r.user_id, r.role, r.granted_at, u.email
-- from public.admin_roles r
-- join auth.users u on u.id = r.user_id;

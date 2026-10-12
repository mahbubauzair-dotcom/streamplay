-- ============================================================
-- StreamPlay · Supabase schema PHASE 2
--   • stream_checks  — append-only probe results (cron + admin)
--   • dmca_reports   — public takedown-request form submissions
--   • latest_stream_checks view — newest check per channel
-- ============================================================
-- Run this ONCE in the Supabase dashboard → SQL Editor.
-- Safe to re-run (idempotent). Uses only the anon role + RLS;
-- write access is gated at the API layer (server-only anon key).

-- ------------------------------------------------------------
-- 1) stream_checks — one row per probe outcome (append-only)
-- ------------------------------------------------------------
create table if not exists public.stream_checks (
  id          bigint generated always as identity primary key,
  channel_id  text        not null,
  ok          boolean     not null,
  active      boolean     not null default true,
  reason      text,
  source      text        not null default 'cron',  -- 'cron' | 'admin'
  checked_at  timestamptz not null default now()
);

create index if not exists stream_checks_channel_idx
  on public.stream_checks (channel_id, checked_at desc);

create index if not exists stream_checks_checked_idx
  on public.stream_checks (checked_at desc);

alter table public.stream_checks enable row level security;

drop policy if exists "anon can read checks" on public.stream_checks;
create policy "anon can read checks" on public.stream_checks
  for select to anon using (true);

-- inserts happen only from the server (anon key is server-side env only);
-- the API routes authenticate cron/admin callers before writing.
drop policy if exists "anon can insert checks" on public.stream_checks;
create policy "anon can insert checks" on public.stream_checks
  for insert to anon with check (true);

-- ------------------------------------------------------------
-- 2) latest_stream_checks — newest check per channel (catalog reads this)
-- ------------------------------------------------------------
create or replace view public.latest_stream_checks as
  select distinct on (channel_id)
    channel_id, ok, active, reason, source, checked_at
  from public.stream_checks
  order by channel_id, checked_at desc;

grant select on public.latest_stream_checks to anon;

-- ------------------------------------------------------------
-- 3) dmca_reports — submissions from the public takedown form
-- ------------------------------------------------------------
create table if not exists public.dmca_reports (
  id          uuid primary key default gen_random_uuid(),
  owner_name  text        not null,
  email       text        not null,
  content_ref text        not null,
  proof       text,
  signature   text        not null,
  status      text        not null default 'open',  -- open | actioned | rejected
  user_agent  text,
  ip_hash     text,
  created_at  timestamptz not null default now()
);

create index if not exists dmca_reports_created_idx
  on public.dmca_reports (created_at desc);

alter table public.dmca_reports enable row level security;

-- the public form inserts; reading is only possible with the anon key,
-- which lives in server env vars — never shipped to the browser.
drop policy if exists "anon can insert dmca reports" on public.dmca_reports;
create policy "anon can insert dmca reports" on public.dmca_reports
  for insert to anon with check (true);

drop policy if exists "anon can read dmca reports" on public.dmca_reports;
create policy "anon can read dmca reports" on public.dmca_reports
  for select to anon using (true);

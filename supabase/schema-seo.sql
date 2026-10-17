-- ============================================================
-- StreamPlay · Supabase schema · SEO AUDIT module
--   • seo_scans      — one row per self-origin audit run
--   • seo_issues     — severity-ranked issues found by a scan
--   • seo_pages      — per-URL crawl metrics for a scan
--   • seo_gsc_tokens — server-side OAuth refresh token (Search Console)
--   • seo_gsc_snapshots — cached Search Console snapshots (audit history)
-- Run this ONCE in the Supabase dashboard → SQL Editor.
-- Safe to re-run (idempotent). Same trust model as schema-phase2.sql:
-- RLS + anon role; the anon key lives in server env vars only, and every
-- API route verifies the caller's Supabase session + admin role before touching these tables.
-- ============================================================

-- ------------------------------------------------------------
-- 1) seo_scans
-- ------------------------------------------------------------
create table if not exists public.seo_scans (
  id            uuid primary key,
  origin        text        not null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz not null default now(),
  status        text        not null default 'complete',  -- complete | error
  duration_ms   integer     not null default 0,
  pages_crawled integer     not null default 0,
  truncated     boolean     not null default false,
  counts        jsonb       not null default '{"high":0,"medium":0,"low":0}'::jsonb,
  robots_found  boolean     not null default false,
  sitemap_found boolean     not null default false
);

create index if not exists seo_scans_started_idx
  on public.seo_scans (started_at desc);

alter table public.seo_scans enable row level security;

drop policy if exists "server can write scans" on public.seo_scans;
create policy "server can write scans" on public.seo_scans
  for all to anon using (true) with check (true);

-- ------------------------------------------------------------
-- 2) seo_issues
-- ------------------------------------------------------------
create table if not exists public.seo_issues (
  id       bigint generated always as identity primary key,
  scan_id  uuid   not null references public.seo_scans (id) on delete cascade,
  severity text   not null,                    -- high | medium | low
  category text   not null,                    -- crawl | metadata | content | social | structure
  "check"  text   not null,                    -- NB: quoted — CHECK is a reserved SQL keyword
  url      text   not null,
  detail   text   not null,
  fix      text   not null
);

create index if not exists seo_issues_scan_idx
  on public.seo_issues (scan_id, severity);

alter table public.seo_issues enable row level security;

drop policy if exists "server can write issues" on public.seo_issues;
create policy "server can write issues" on public.seo_issues
  for all to anon using (true) with check (true);

-- ------------------------------------------------------------
-- 3) seo_pages
-- ------------------------------------------------------------
create table if not exists public.seo_pages (
  id              bigint generated always as identity primary key,
  scan_id         uuid    not null references public.seo_scans (id) on delete cascade,
  url             text    not null,
  status          integer not null default 0,
  ok              boolean not null default false,
  load_ms         integer not null default 0,
  title           text    not null default '',
  title_len       integer not null default 0,
  description     text    not null default '',
  description_len integer not null default 0,
  h1_count        integer not null default 0,
  canonical       text    not null default '',
  canonical_self  boolean not null default false,
  meta_robots     text    not null default '',
  indexable       boolean not null default true,
  lang            text    not null default '',
  viewport        boolean not null default false,
  og_tags         integer not null default 0,
  favicon         boolean not null default false,
  links_found     integer not null default 0,
  internal_links  integer not null default 0,
  notes           jsonb   not null default '[]'::jsonb
);

create index if not exists seo_pages_scan_idx
  on public.seo_pages (scan_id);

alter table public.seo_pages enable row level security;

drop policy if exists "server can write pages" on public.seo_pages;
create policy "server can write pages" on public.seo_pages
  for all to anon using (true) with check (true);

-- ------------------------------------------------------------
-- 4) seo_gsc_tokens — Google OAuth refresh token (Search Console).
--    Written only by the server (anon key is server-side env only).
--    Deleting the row = "Disconnect" in the panel.
-- ------------------------------------------------------------
create table if not exists public.seo_gsc_tokens (
  provider      text primary key,             -- 'gsc'
  refresh_token text not null,
  connected_at  timestamptz not null default now()
);

alter table public.seo_gsc_tokens enable row level security;

drop policy if exists "server can manage gsc tokens" on public.seo_gsc_tokens;
create policy "server can manage gsc tokens" on public.seo_gsc_tokens
  for all to anon using (true) with check (true);

-- ------------------------------------------------------------
-- 5) seo_gsc_snapshots — each "Refresh Data" stores a snapshot so the
--    panel can show GSC numbers over time. JSON keeps it schema-light.
-- ------------------------------------------------------------
create table if not exists public.seo_gsc_snapshots (
  id         bigint generated always as identity primary key,
  origin     text        not null,
  property   text        not null,
  fetched_at timestamptz not null default now(),
  data       jsonb       not null
);

create index if not exists seo_gsc_snapshots_time_idx
  on public.seo_gsc_snapshots (fetched_at desc);

alter table public.seo_gsc_snapshots enable row level security;

drop policy if exists "server can write gsc snapshots" on public.seo_gsc_snapshots;
create policy "server can write gsc snapshots" on public.seo_gsc_snapshots
  for all to anon using (true) with check (true);

-- ============================================================
-- StreamPlay SEO — ALL-IN-ONE schema (consolidated, idempotent)
-- ============================================================
-- One paste into Supabase SQL Editor creates/updates everything
-- the /admin/seo module needs. Safe to re-run any number of
-- times — existing tables, columns, indexes and data are kept.
--
-- Consolidates (individual files remain the source of truth):
--   schema-seo.sql              — audit tables
--   schema-seo-metadata.sql     — overrides + settings
--   schema-seo-editor-extras.sql— twitter fields + versions
--   schema-seo-page-columns.sql — x_robots_tag + twitter_tags
--
-- Not touched here: legacy app tables (stream_votes,
-- stream_checks, dmca_reports, latest_stream_checks) — see
-- supabase/schema.sql and supabase/schema-phase2.sql.
--
-- Trust model: RLS enabled everywhere; the anon key lives in
-- SERVER env vars only and never ships to the browser; every
-- /api/admin/seo/* route verifies the caller's Supabase session + admin role
-- before any table access. To fully lock anon out later, run
-- supabase/schema-seo-lockdown.sql (see its header first).
-- ============================================================

-- ------------------------------------------------------------
-- 1) seo_scans — one row per self-origin audit run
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
-- 2) seo_issues — severity-ranked issues found by a scan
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
-- 3) seo_pages — per-URL crawl metrics for a scan
--    (+ x_robots_tag / twitter_tags added later, idempotently)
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

-- Added for the 36-check audit (X-Robots-Tag evidence + Twitter tag count).
-- Older stored scan rows keep default values ('' / 0) — that is honest:
-- those scans did not check these signals, so no evidence is claimed.
alter table public.seo_pages
  add column if not exists x_robots_tag text not null default '';
alter table public.seo_pages
  add column if not exists twitter_tags integer not null default 0;

-- ------------------------------------------------------------
-- 4) seo_gsc_tokens — Google OAuth refresh token (Search Console).
--    Written only by the server. Deleting the row = "Disconnect".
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
-- 5) seo_gsc_snapshots — each "Refresh Data" stores a snapshot so
--    the panel can show GSC numbers over time.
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

-- ------------------------------------------------------------
-- 6) seo_metadata_overrides — per-URL manual SEO metadata.
--    One row per canonical page URL (PK: url). title/description
--    nullable so a row can carry ONLY keywords or ONLY social
--    overrides while the rest keeps coming from the generator.
-- ------------------------------------------------------------
create table if not exists public.seo_metadata_overrides (
  url              text primary key,            -- absolute canonical URL of the page
  title            text,                        -- manual SEO title (null = keep generated)
  description      text,                        -- manual meta description (null = keep generated)
  focus_keyword    text,                        -- editorial focus keyword (no metrics)
  related_keywords jsonb not null default '[]'::jsonb,
  canonical        text,                        -- manual canonical override (validated server-side)
  robots           text,                        -- '' (default) | 'noindex, follow' | 'noindex, nofollow'
  og_title         text,
  og_description   text,
  og_image         text,
  updated_at       timestamptz not null default now(),
  updated_by       text not null default 'admin'
);

create index if not exists seo_metadata_overrides_updated_idx
  on public.seo_metadata_overrides (updated_at desc);

alter table public.seo_metadata_overrides enable row level security;

drop policy if exists "server can manage metadata overrides" on public.seo_metadata_overrides;
create policy "server can manage metadata overrides" on public.seo_metadata_overrides
  for all to anon using (true) with check (true);

-- Twitter card override columns (editor extras).
alter table public.seo_metadata_overrides
  add column if not exists twitter_title text;
alter table public.seo_metadata_overrides
  add column if not exists twitter_description text;
alter table public.seo_metadata_overrides
  add column if not exists twitter_image text;

-- ------------------------------------------------------------
-- 7) seo_settings — tiny key/value store for admin-module state.
--    Known keys: gsc_property, google_site_verification
-- ------------------------------------------------------------
create table if not exists public.seo_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

alter table public.seo_settings enable row level security;

drop policy if exists "server can manage seo settings" on public.seo_settings;
create policy "server can manage seo settings" on public.seo_settings
  for all to anon using (true) with check (true);

-- ------------------------------------------------------------
-- 8) seo_metadata_versions — one row per metadata save (audit trail)
-- ------------------------------------------------------------
create table if not exists public.seo_metadata_versions (
  id bigint generated always as identity primary key,
  url text not null,
  title text,
  description text,
  focus_keyword text,
  changed_fields text[] not null default '{}',
  saved_by text not null default 'admin',
  saved_at timestamptz not null default now()
);

create index if not exists seo_metadata_versions_url_idx
  on public.seo_metadata_versions (url, saved_at desc);

alter table public.seo_metadata_versions enable row level security;

drop policy if exists "server-side full access" on public.seo_metadata_versions;
create policy "server-side full access"
  on public.seo_metadata_versions
  for all
  to anon
  using (true)
  with check (true);

-- ============================================================
-- Done. Verify in Table Editor: 8 tables, all starting with "seo_"
-- ============================================================

-- ============================================================
-- StreamPlay · Supabase schema · SEO METADATA OVERRIDES (additive)
--
--   • seo_metadata_overrides — per-URL manual SEO metadata (title,
--     description, focus/related keywords, canonical, robots, social).
--     Rows override the registry-generated metadata for that exact URL.
--   • seo_settings           — small key/value store for admin-module
--     settings (selected GSC property, Google site-verification token).
--
-- Run this ONCE in the Supabase dashboard → SQL Editor, AFTER (or
-- together with) supabase/schema-seo.sql. Safe to re-run (idempotent).
--
-- Trust model (identical to schema-seo.sql): RLS enabled; the anon key
-- lives in SERVER env vars only and never ships to the browser; every
-- /api/admin/seo/* route verifies the caller's Supabase session + admin role before any
-- table access. Anonymous visitors can never reach these tables through
-- the app because no public route calls them without the admin gate.
--
-- This migration is ADDITIVE: it creates only new tables, touches no
-- existing table, no production record, and no existing RLS policy.
-- ============================================================

-- ------------------------------------------------------------
-- 1) seo_metadata_overrides
--    One row per canonical page URL (PK: url). `title`/`description`
--    nullable so a row can carry ONLY keywords or ONLY social overrides
--    while the rest keeps coming from the generator.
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

-- ------------------------------------------------------------
-- 2) seo_settings — tiny key/value store for admin-module state
--    Known keys:
--      gsc_property            — selected Search Console property URL
--      google_site_verification — token served at /google<token>.html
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

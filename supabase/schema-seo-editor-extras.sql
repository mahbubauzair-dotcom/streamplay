-- StreamPlay SEO — editor extras (ADDITIVE, idempotent)
-- Run in Supabase SQL Editor. Safe to run multiple times.
-- Adds: Twitter card override columns + per-save version history.
-- Companion code: src/components/seo/metadata-panel.tsx (editor), store.ts.

-- 1) Twitter card fields on the existing overrides table
alter table public.seo_metadata_overrides
  add column if not exists twitter_title text;
alter table public.seo_metadata_overrides
  add column if not exists twitter_description text;
alter table public.seo_metadata_overrides
  add column if not exists twitter_image text;

-- 2) Version history: one row per metadata save (audit trail)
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

-- Same access model as schema-seo-metadata.sql: the anon key is server-side
-- only (never shipped to the browser) and every API route requires
-- the admin gate. schema-seo-lockdown.sql tightens this when the owner adds
-- SUPABASE_SERVICE_ROLE_KEY.
drop policy if exists "server-side full access" on public.seo_metadata_versions;
create policy "server-side full access"
  on public.seo_metadata_versions
  for all
  to anon
  using (true)
  with check (true);

-- Note: no destructive statements below this line.

-- StreamPlay SEO — per-page audit extra columns (ADDITIVE, idempotent)
-- Run in Supabase SQL Editor. Safe to run multiple times.
-- Adds: X-Robots-Tag header evidence + Twitter Card tag count to seo_pages.
-- Companion code: src/lib/seo/crawler.ts (captures values), store.ts (persistence),
-- src/app/api/admin/seo/scan/route.ts (insert + duplicate-check mapping).
--
-- Older stored scan rows keep default values ('' / 0) — that is honest:
-- those scans did not check these signals, so no evidence is claimed for them.

alter table public.seo_pages
  add column if not exists x_robots_tag text not null default '';
alter table public.seo_pages
  add column if not exists twitter_tags integer not null default 0;

-- Note: RLS on seo_pages is unchanged (see schema-seo.sql / schema-seo-lockdown.sql).
-- No destructive statements.

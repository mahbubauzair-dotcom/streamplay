-- StreamPlay SEO — RLS LOCKDOWN (REVIEW BEFORE RUNNING)
-- ═══════════════════════════════════════════════════════════════════
-- Purpose (spec Part 12): anonymous users must NOT be able to read or write
-- SEO data. Today the SEO tables carry a wide-open anon policy because the
-- app talks to PostgREST with the anon key from server-side env vars.
--
-- AFTER running this file, the app MUST use the service-role key:
--   1. Supabase Dashboard → Project Settings → API → copy `service_role`
--      secret.
--   2. Add it to Vercel as SUPABASE_SERVICE_ROLE_KEY (production+preview).
--      The code (src/lib/seo/store.ts) already prefers it when present.
--   3. Run THIS file in the Supabase SQL Editor.
--   4. Verify: /admin/seo still works (service role bypasses RLS), and a
--      REST call with the PUBLIC anon key now returns an empty/error result.
--
-- ROLLBACK: re-run supabase/schema-seo-all-in-one.sql to restore the
-- original anon policies (it is idempotent).
-- ═══════════════════════════════════════════════════════════════════

-- Drop EVERY policy on the 8 SEO tables regardless of its name.
-- (The original files use several different policy names —
-- "server can write scans", "server can manage metadata overrides",
-- "server-side full access", … — so dropping one fixed name was not
-- enough. This loop covers all of them, present and future.)
do $$
declare r record;
begin
  for r in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'seo_scans',
        'seo_issues',
        'seo_pages',
        'seo_gsc_tokens',
        'seo_gsc_snapshots',
        'seo_metadata_overrides',
        'seo_settings',
        'seo_metadata_versions'
      )
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- RLS stays enabled; with no policies, anon/authenticated roles get NOTHING.
-- The service_role role bypasses RLS, so the server keeps full access.
-- No destructive statements — data is untouched; only policies change.

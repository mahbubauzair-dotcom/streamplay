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
-- ROLLBACK: re-run the original policy files (schema-seo.sql /
-- schema-seo-metadata.sql / schema-seo-editor-extras.sql) to restore the
-- anon policies.
-- ═══════════════════════════════════════════════════════════════════

do $$
declare t text;
begin
  foreach t in array array[
    'seo_scans',
    'seo_issues',
    'seo_pages',
    'seo_gsc_tokens',
    'seo_gsc_snapshots',
    'seo_metadata_overrides',
    'seo_settings',
    'seo_metadata_versions'
  ]
  loop
    execute format('drop policy if exists "server-side full access" on public.%I', t);
  end loop;
end $$;

-- RLS stays enabled; with no policies, anon/authenticated roles get NOTHING.
-- The service_role role bypasses RLS, so the server keeps full access.
-- No destructive statements — data is untouched; only policies change.

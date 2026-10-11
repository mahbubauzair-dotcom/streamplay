-- ============================================================
-- StreamPlay · Supabase schema — stream-health community votes
-- ============================================================
-- Run this ONCE in the Supabase dashboard → SQL Editor.
-- Safe to re-run (idempotent). Uses only the anon role + RLS,
-- so the public anon key is sufficient for the app to work.

-- 1) Votes: one row per (channel, device) — upserted on re-vote
create table if not exists public.stream_votes (
  id          uuid primary key default gen_random_uuid(),
  channel_id  text        not null,
  device_id   text        not null,
  vote        text        not null check (vote in ('up', 'down')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (channel_id, device_id)
);

create index if not exists stream_votes_channel_idx
  on public.stream_votes (channel_id);

create index if not exists stream_votes_updated_idx
  on public.stream_votes (updated_at desc);

-- 2) Row-level security: anon may insert / read / upsert its votes.
--    (device_id is a random client-generated id — votes are
--    low-stakes, non-personal data by design.)
alter table public.stream_votes enable row level security;

drop policy if exists "anon can insert votes" on public.stream_votes;
create policy "anon can insert votes" on public.stream_votes
  for insert to anon with check (true);

drop policy if exists "anon can read votes" on public.stream_votes;
create policy "anon can read votes" on public.stream_votes
  for select to anon using (true);

drop policy if exists "anon can update votes" on public.stream_votes;
create policy "anon can update votes" on public.stream_votes
  for update to anon using (true) with check (true);

drop policy if exists "anon can delete votes" on public.stream_votes;
create policy "anon can delete votes" on public.stream_votes
  for delete to anon using (true);

-- 3) Housekeeping: keep the table tidy (optional cron via Supabase
--    Dashboard → Database → Cron, or just leave rows — they're tiny)
-- select cron.schedule('stream-votes-prune', '0 3 * * *', $$
--   delete from public.stream_votes where updated_at < now() - interval '180 days';
-- $$);

-- Phase 6: AI Coach structured caching, material-change invalidation, and daily refresh cap

alter table public.coach_cache
  add column if not exists stats_fingerprint text not null default '',
  add column if not exists refresh_date date,
  add column if not exists refresh_count integer not null default 0
    check (refresh_count >= 0);

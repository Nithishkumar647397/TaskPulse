-- Phase 4 Rework: All-or-nothing daily streaks, late-completion tracking,
-- recurring task series, and weekly streaks.

-- ============================================================
-- 1. TASK_SERIES TABLE + RLS
-- ============================================================
create table if not exists public.task_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title_normalized text not null check (char_length(trim(title_normalized)) > 0),
  recurrence text not null check (recurrence in ('daily', 'weekly')),
  created_at timestamptz not null default now(),
  unique (user_id, title_normalized, recurrence)
);

alter table public.task_series enable row level security;

create policy "Users can view own task series"
  on public.task_series for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own task series"
  on public.task_series for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own task series"
  on public.task_series for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own task series"
  on public.task_series for delete
  to authenticated
  using (auth.uid() = user_id);

create index if not exists task_series_user_idx
  on public.task_series (user_id);

-- ============================================================
-- 2. TASKS: completed_on_time & series_id
-- ============================================================
alter table public.tasks
  add column if not exists completed_on_time boolean not null default false;

alter table public.tasks
  add column if not exists series_id uuid references public.task_series(id) on delete set null;

create index if not exists tasks_series_scheduled_idx
  on public.tasks (series_id, scheduled_at)
  where series_id is not null;

-- ============================================================
-- 3. DAILY_STATS: completed_on_time_count
-- ============================================================
alter table public.daily_stats
  add column if not exists completed_on_time_count integer not null default 0
    check (completed_on_time_count >= 0);

-- ============================================================
-- 4. BACKFILL EXISTING ROWS
-- ============================================================

-- 4a. Backfill completed_on_time on existing tasks in each user's profile timezone
update public.tasks t
set completed_on_time = (
  t.status = 'done'
  and t.completed_at is not null
  and (t.completed_at at time zone p.timezone)::date <= (t.scheduled_at at time zone p.timezone)::date
)
from public.profiles p
where p.id = t.user_id;

-- 4b. Backfill task_series for existing daily/weekly tasks
insert into public.task_series (user_id, title_normalized, recurrence)
select distinct
  t.user_id,
  lower(regexp_replace(trim(t.title), '\s+', ' ', 'g')) as title_normalized,
  t.recurrence
from public.tasks t
where t.recurrence in ('daily', 'weekly')
  and char_length(trim(t.title)) > 0
on conflict (user_id, title_normalized, recurrence) do nothing;

update public.tasks t
set series_id = ts.id
from public.task_series ts
where t.series_id is null
  and t.recurrence in ('daily', 'weekly')
  and ts.user_id = t.user_id
  and ts.recurrence = t.recurrence
  and ts.title_normalized = lower(regexp_replace(trim(t.title), '\s+', ' ', 'g'));

-- 4c. Backfill daily_stats completed_on_time_count (and ensure totals match)
insert into public.daily_stats (user_id, date, total_tasks, completed_tasks, completed_on_time_count)
select
  t.user_id,
  (t.scheduled_at at time zone p.timezone)::date as date,
  count(*)::integer as total_tasks,
  count(*) filter (where t.status = 'done')::integer as completed_tasks,
  count(*) filter (where t.status = 'done' and t.completed_on_time)::integer as completed_on_time_count
from public.tasks t
inner join public.profiles p on p.id = t.user_id
group by t.user_id, (t.scheduled_at at time zone p.timezone)::date
on conflict (user_id, date) do update
set
  total_tasks = excluded.total_tasks,
  completed_tasks = excluded.completed_tasks,
  completed_on_time_count = excluded.completed_on_time_count;

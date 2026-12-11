-- TaskPulse Initial Schema & Security Policies
-- Covers: profiles, uploads, tasks, reminders, daily_stats, coach_cache
-- All timestamps stored as timestamptz (UTC); profile timezone defaults to 'Asia/Kolkata'.

create extension if not exists "pgcrypto";

-- ============================================================
-- 1. PROFILES
-- ============================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null,
  timezone text not null default 'Asia/Kolkata',
  reminder_email_enabled boolean not null default true,
  follow_up_reminder_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ============================================================
-- 2. UPLOADS
-- ============================================================
create table public.uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  file_type text not null,
  status text not null default 'pending'
    check (status in ('pending', 'extracted', 'confirmed', 'failed')),
  created_at timestamptz not null default now()
);

alter table public.uploads enable row level security;

create policy "Users can view own uploads"
  on public.uploads for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own uploads"
  on public.uploads for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own uploads"
  on public.uploads for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own uploads"
  on public.uploads for delete
  to authenticated
  using (auth.uid() = user_id);

create index uploads_user_created_idx
  on public.uploads (user_id, created_at desc);

-- ============================================================
-- 3. TASKS
-- ============================================================
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  upload_id uuid references public.uploads(id) on delete set null,
  title text not null check (char_length(trim(title)) > 0),
  notes text,
  scheduled_at timestamptz not null,
  recurrence text not null default 'none'
    check (recurrence in ('none', 'daily', 'weekly')),
  status text not null default 'pending'
    check (status in ('pending', 'done', 'missed')),
  completed_at timestamptz,
  source text not null default 'manual'
    check (source in ('manual', 'upload')),
  created_at timestamptz not null default now()
);

alter table public.tasks enable row level security;

create policy "Users can view own tasks"
  on public.tasks for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own tasks"
  on public.tasks for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own tasks"
  on public.tasks for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own tasks"
  on public.tasks for delete
  to authenticated
  using (auth.uid() = user_id);

create index tasks_user_scheduled_idx
  on public.tasks (user_id, scheduled_at);

create index tasks_user_status_scheduled_idx
  on public.tasks (user_id, status, scheduled_at);

-- ============================================================
-- 4. REMINDERS
-- Security:
--   - RLS enabled on reminders.
--   - Anon has zero access (cannot read or write tokens or rows).
--   - Normal authenticated users cannot insert/update/delete reminders,
--     and cannot select token / token_expires_at columns.
--   - Token completion (/complete/[token]) and cron jobs run strictly
--     server-side using SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'initial'
    check (kind in ('initial', 'follow_up')),
  send_at timestamptz not null,
  sent boolean not null default false,
  sent_at timestamptz,
  token text not null unique default encode(gen_random_bytes(32), 'hex'),
  token_expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.reminders enable row level security;

-- Lock down direct table/column access so tokens cannot be read or forged from client
revoke all on public.reminders from anon;
revoke all on public.reminders from authenticated;
grant select (id, task_id, user_id, kind, send_at, sent, sent_at, created_at)
  on public.reminders to authenticated;

create policy "Users can view own reminder schedules"
  on public.reminders for select
  to authenticated
  using (auth.uid() = user_id);

create index reminders_pending_send_idx
  on public.reminders (send_at)
  where sent = false;

create index reminders_task_idx
  on public.reminders (task_id);

-- ============================================================
-- 5. DAILY STATS
-- ============================================================
create table public.daily_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  total_tasks integer not null default 0 check (total_tasks >= 0),
  completed_tasks integer not null default 0 check (completed_tasks >= 0),
  primary key (user_id, date)
);

-- Explicit composite index on daily_stats(user_id, date) (also backed by PK)
create index daily_stats_user_date_idx
  on public.daily_stats (user_id, date);

alter table public.daily_stats enable row level security;

create policy "Users can view own daily_stats"
  on public.daily_stats for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own daily_stats"
  on public.daily_stats for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own daily_stats"
  on public.daily_stats for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own daily_stats"
  on public.daily_stats for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================
-- 6. AI COACH CACHE
-- ============================================================
create table public.coach_cache (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  message text not null,
  generated_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table public.coach_cache enable row level security;

create policy "Users can view own coach cache"
  on public.coach_cache for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can insert own coach cache"
  on public.coach_cache for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own coach cache"
  on public.coach_cache for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own coach cache"
  on public.coach_cache for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================

-- Keep profiles.updated_at current
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- Auto-create profile row when a user signs up in Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, timezone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'timezone', ''), 'Asia/Kolkata')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Atomic reminder claiming for server-side cron (service_role only)
create or replace function public.claim_due_reminders(batch_limit integer default 50)
returns setof public.reminders
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select r.id
    from public.reminders r
    inner join public.tasks t on t.id = r.task_id
    inner join public.profiles p on p.id = r.user_id
    where r.sent = false
      and r.send_at <= now()
      and t.status = 'pending'
      and p.reminder_email_enabled = true
    order by r.send_at asc
    for update of r skip locked
    limit batch_limit
  )
  update public.reminders r
  set sent = true,
      sent_at = now()
  from due
  where r.id = due.id
  returning r.*;
end;
$$;

revoke all on function public.claim_due_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer) to service_role;

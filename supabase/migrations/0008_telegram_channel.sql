-- Telegram reminder channel, one-time link codes, and multi-channel reminder claiming.

-- ============================================================
-- 1. PROFILES: Telegram connection & reminder channel preference
-- ============================================================
alter table public.profiles
  add column if not exists telegram_chat_id bigint;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_telegram_chat_id_key'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_telegram_chat_id_key unique (telegram_chat_id);
  end if;
end;
$$;

alter table public.profiles
  add column if not exists telegram_enabled boolean not null default true;

alter table public.profiles
  add column if not exists reminder_channel text not null default 'telegram';

alter table public.profiles
  drop constraint if exists profiles_reminder_channel_check;

alter table public.profiles
  add constraint profiles_reminder_channel_check
  check (reminder_channel in ('telegram', 'email', 'both'));

-- ============================================================
-- 2. TELEGRAM_LINK_CODES (service_role only)
-- ============================================================
create table if not exists public.telegram_link_codes (
  code text primary key check (char_length(code) >= 32 and code ~ '^[A-Za-z0-9_-]+$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  used boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists telegram_link_codes_user_idx
  on public.telegram_link_codes (user_id);

create index if not exists telegram_link_codes_expires_idx
  on public.telegram_link_codes (expires_at)
  where used = false;

alter table public.telegram_link_codes enable row level security;

revoke all on public.telegram_link_codes from public, anon, authenticated;
grant all on public.telegram_link_codes to service_role;

-- ============================================================
-- 3. ENSURE UNSENT REMINDER TOKENS FIT TELEGRAM 64-BYTE CALLBACK LIMIT
-- ============================================================
-- Telegram callback_data is capped at 64 bytes ("done:" + token <= 64 -> token <= 59).
-- Earlier migrations used 64-char hex tokens; shorten any unsent legacy tokens.
update public.reminders
set token = encode(gen_random_bytes(24), 'hex')
where sent = false
  and char_length(token) > 58;

-- ============================================================
-- 4. UPDATE claim_due_reminders FOR MULTI-CHANNEL DELIVERY
-- ============================================================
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
      and (
        (
          p.reminder_channel in ('telegram', 'both')
          and p.telegram_enabled = true
          and p.telegram_chat_id is not null
        )
        or (
          p.reminder_channel in ('email', 'both')
          and p.reminder_email_enabled = true
        )
      )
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

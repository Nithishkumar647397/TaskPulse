-- Reminder Timing Rework: lead-time offsets, optional start reminder, and idempotent backfill.

-- ============================================================
-- 1. PROFILES: reminder_offsets_minutes & remind_at_start
-- ============================================================
alter table public.profiles
  add column if not exists reminder_offsets_minutes integer[] not null default '{30,10}';

alter table public.profiles
  add column if not exists remind_at_start boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_reminder_offsets_max_check;

alter table public.profiles
  add constraint profiles_reminder_offsets_max_check
  check (cardinality(reminder_offsets_minutes) <= 3);

-- ============================================================
-- 2. REMINDERS: kind ('lead' | 'start' | 'followup') & offset_minutes
-- ============================================================
alter table public.reminders
  drop constraint if exists reminders_kind_check;

update public.reminders
set kind = case
  when kind = 'initial' then 'start'
  when kind = 'follow_up' then 'followup'
  else kind
end
where kind in ('initial', 'follow_up');

alter table public.reminders
  alter column kind set default 'lead';

alter table public.reminders
  add constraint reminders_kind_check
  check (kind in ('lead', 'start', 'followup'));

alter table public.reminders
  add column if not exists offset_minutes integer
  check (offset_minutes is null or (offset_minutes >= 0 and offset_minutes <= 1440));

-- Preserve strict column-level read permissions (never exposing token or token_expires_at)
revoke all on public.reminders from anon;
revoke all on public.reminders from authenticated;
grant select (id, task_id, user_id, kind, offset_minutes, send_at, sent, sent_at, created_at)
  on public.reminders to authenticated;

-- ============================================================
-- 3. IDEMPOTENT BACKFILL FOR FUTURE PENDING TASKS
-- ============================================================
do $$
declare
  v_task record;
  v_now timestamptz := now();
  v_expiry timestamptz;
  v_sent_count integer;
  v_remaining integer;
  v_lead_added integer;
  v_offset integer;
  v_send_at timestamptz;
  v_imm_offset integer;
begin
  -- Clear unsent reminders for pending tasks before regenerating
  delete from public.reminders r
  using public.tasks t
  where r.task_id = t.id
    and r.sent = false
    and t.status = 'pending';

  for v_task in
    select
      t.id as task_id,
      t.user_id,
      t.scheduled_at,
      p.reminder_offsets_minutes,
      p.remind_at_start,
      p.follow_up_reminder_enabled
    from public.tasks t
    inner join public.profiles p on p.id = t.user_id
    where t.status = 'pending'
      and t.scheduled_at > v_now
  loop
    v_expiry := v_task.scheduled_at + interval '48 hours';

    select count(*)::integer into v_sent_count
    from public.reminders r
    where r.task_id = v_task.task_id
      and r.sent = true;

    v_remaining := greatest(0, 4 - v_sent_count);
    v_lead_added := 0;

    -- Lead-time reminders (descending order)
    for v_offset in
      select distinct val
      from unnest(v_task.reminder_offsets_minutes) as val
      where val >= 1 and val <= 1440
      order by val desc
      limit 3
    loop
      exit when v_remaining <= 0;
      v_send_at := v_task.scheduled_at - make_interval(mins => v_offset);
      if v_send_at > v_now then
        if not exists (
          select 1 from public.reminders r
          where r.task_id = v_task.task_id
            and r.sent = true
            and r.kind = 'lead'
            and r.offset_minutes = v_offset
        ) then
          insert into public.reminders (task_id, user_id, kind, offset_minutes, send_at, sent, token, token_expires_at)
          values (v_task.task_id, v_task.user_id, 'lead', v_offset, v_send_at, false, encode(gen_random_bytes(32), 'hex'), v_expiry);
          v_remaining := v_remaining - 1;
        end if;
        v_lead_added := v_lead_added + 1;
      end if;
    end loop;

    -- Immediate fallback if no lead reminder was usable and > 2 minutes remain
    if v_lead_added = 0
      and coalesce(cardinality(v_task.reminder_offsets_minutes), 0) > 0
      and v_task.scheduled_at > (v_now + interval '2 minutes')
      and v_remaining > 0
    then
      if not exists (
        select 1 from public.reminders r
        where r.task_id = v_task.task_id
          and r.sent = true
          and r.kind = 'lead'
      ) then
        v_imm_offset := greatest(1, floor(extract(epoch from (v_task.scheduled_at - v_now)) / 60)::integer);
        insert into public.reminders (task_id, user_id, kind, offset_minutes, send_at, sent, token, token_expires_at)
        values (v_task.task_id, v_task.user_id, 'lead', v_imm_offset, v_now, false, encode(gen_random_bytes(32), 'hex'), v_expiry);
        v_remaining := v_remaining - 1;
      end if;
    end if;

    -- Optional start-time reminder
    if v_task.remind_at_start and v_task.scheduled_at > v_now and v_remaining > 0 then
      if not exists (
        select 1 from public.reminders r
        where r.task_id = v_task.task_id
          and r.sent = true
          and r.kind = 'start'
      ) then
        insert into public.reminders (task_id, user_id, kind, offset_minutes, send_at, sent, token, token_expires_at)
        values (v_task.task_id, v_task.user_id, 'start', 0, v_task.scheduled_at, false, encode(gen_random_bytes(32), 'hex'), v_expiry);
        v_remaining := v_remaining - 1;
      end if;
    end if;

    -- Optional 2-hour follow-up reminder
    if v_task.follow_up_reminder_enabled and (v_task.scheduled_at + interval '2 hours') > v_now and v_remaining > 0 then
      if not exists (
        select 1 from public.reminders r
        where r.task_id = v_task.task_id
          and r.sent = true
          and r.kind = 'followup'
      ) then
        insert into public.reminders (task_id, user_id, kind, offset_minutes, send_at, sent, token, token_expires_at)
        values (v_task.task_id, v_task.user_id, 'followup', null, v_task.scheduled_at + interval '2 hours', false, encode(gen_random_bytes(32), 'hex'), v_expiry);
        v_remaining := v_remaining - 1;
      end if;
    end if;
  end loop;
end;
$$;

-- Phase 5: Upload status lifecycle & task creation tracking

alter table public.uploads
  drop constraint if exists uploads_status_check;

alter table public.uploads
  add constraint uploads_status_check
  check (status in ('pending', 'processing', 'review', 'extracted', 'confirmed', 'cancelled', 'failed'));

alter table public.uploads
  add column if not exists tasks_created integer not null default 0
  check (tasks_created >= 0);

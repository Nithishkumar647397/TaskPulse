-- Phase 2: Recurrence lineage to guarantee unticking/re-ticking never creates duplicates.
-- A completed task can spawn at most one child task via parent_task_id.

alter table public.tasks
  add column if not exists parent_task_id uuid references public.tasks(id) on delete set null;

create unique index if not exists tasks_unique_parent_idx
  on public.tasks (parent_task_id)
  where parent_task_id is not null;

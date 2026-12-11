alter table public.uploads drop constraint uploads_status_check;
alter table public.uploads add constraint uploads_status_check
  check (status in ('pending','processing','extracted','review','confirmed','cancelled','failed'));

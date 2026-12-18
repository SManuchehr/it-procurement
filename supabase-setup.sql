-- Общая база для приложения «IT-оборудование: закупка и выдача».
-- Выполнить один раз в Supabase: SQL Editor → New query → вставить → Run.

create table if not exists public.docs (
  path       text primary key,          -- например requests/abc123, settings/org
  col        text not null,             -- коллекция: requests, assets, staff, settings, settings/org/templates
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists docs_col_idx on public.docs (col);

-- Доступ только для вошедших пользователей (учётные записи создаёт администратор).
alter table public.docs enable row level security;
drop policy if exists "docs read"   on public.docs;
drop policy if exists "docs insert" on public.docs;
drop policy if exists "docs update" on public.docs;
drop policy if exists "docs delete" on public.docs;
create policy "docs read"   on public.docs for select to authenticated using (true);
create policy "docs insert" on public.docs for insert to authenticated with check (true);
create policy "docs update" on public.docs for update to authenticated using (true) with check (true);
create policy "docs delete" on public.docs for delete to authenticated using (true);

-- Изменения сразу видны у всех открытых пользователей.
alter publication supabase_realtime add table public.docs;

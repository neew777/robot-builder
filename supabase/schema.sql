-- Robot Builder: projects table, row-level security and storage.
-- Run this once in the Supabase SQL editor for the project you point the app at.

create extension if not exists "pgcrypto";

create table if not exists public.projects (
  -- the app's own project id (text), not a generated uuid
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Untitled robot',
  -- the whole RobotProject document: links, joints, units, schemaVersion
  data jsonb not null,
  thumbnail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);

alter table public.projects enable row level security;

-- Tables created from SQL need their API grants; RLS still decides which rows.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant all on public.projects to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

-- Each signed-in user only ever sees and writes their own rows.
drop policy if exists "projects are owned by their user" on public.projects;
create policy "projects are owned by their user"
  on public.projects for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Keep updated_at honest on every write.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_touch_updated_at on public.projects;
create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

-- Storage bucket for meshes referenced by links (used from phase 2 onward).
insert into storage.buckets (id, name, public)
values ('robot-meshes', 'robot-meshes', false)
on conflict (id) do nothing;

drop policy if exists "meshes are owned by their user" on storage.objects;
create policy "meshes are owned by their user"
  on storage.objects for all
  using (bucket_id = 'robot-meshes' and owner = auth.uid())
  with check (bucket_id = 'robot-meshes' and owner = auth.uid());

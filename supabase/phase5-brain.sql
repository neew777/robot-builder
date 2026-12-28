-- Robot Builder phase 5: the robot's memory and its training notes.
-- Run once in the Supabase SQL editor, after supabase/schema.sql.

create table if not exists public.brain_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id text not null,
  role text not null check (role in ('user', 'robot')),
  content text not null,
  actions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists brain_messages_thread_idx
  on public.brain_messages (user_id, project_id, created_at);

create table if not exists public.brain_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id text not null,
  kind text not null check (kind in ('fact', 'correction', 'skill')),
  title text not null,
  detail text not null default '',
  payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists brain_lessons_robot_idx
  on public.brain_lessons (user_id, project_id, created_at desc);

alter table public.brain_messages enable row level security;
alter table public.brain_lessons enable row level security;

grant select, insert, update, delete on public.brain_messages to authenticated;
grant select, insert, update, delete on public.brain_lessons to authenticated;
grant all on public.brain_messages to service_role;
grant all on public.brain_lessons to service_role;

drop policy if exists "brain messages are owned by their user" on public.brain_messages;
create policy "brain messages are owned by their user"
  on public.brain_messages for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "brain lessons are owned by their user" on public.brain_lessons;
create policy "brain lessons are owned by their user"
  on public.brain_lessons for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

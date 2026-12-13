-- PackForge AI: Supabase database setup
-- Paste this whole file into the Supabase SQL editor and press Run.
-- It is safe to run again: it keeps all saved data.

-- 1. Saved designs -----------------------------------------------------------

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  canvas_json jsonb not null,
  thumbnail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Row Level Security: every user can only see and change their own projects.
alter table public.projects enable row level security;

drop policy if exists "Users can view their own projects" on public.projects;
create policy "Users can view their own projects"
  on public.projects for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own projects" on public.projects;
create policy "Users can create their own projects"
  on public.projects for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own projects" on public.projects;
create policy "Users can update their own projects"
  on public.projects for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own projects" on public.projects;
create policy "Users can delete their own projects"
  on public.projects for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

-- 2. Plans: one row per user, free or paid -----------------------------------

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'paid')),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A paid plan must say when it ends, so nobody stays paid by accident.
  check (plan = 'free' or current_period_end is not null)
);

-- A user can read their own plan. There is no insert, update or delete policy,
-- so only the server (service role) or this SQL editor can change a plan.
alter table public.subscriptions enable row level security;

drop policy if exists "Users can view their own plan" on public.subscriptions;
create policy "Users can view their own plan"
  on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert, update, delete on public.subscriptions to service_role;

-- Every new sign-up gets a free plan row automatically.
create or replace function public.create_free_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.subscriptions (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke execute on function public.create_free_plan() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_plan on auth.users;
create trigger on_auth_user_created_plan
  after insert on auth.users
  for each row execute function public.create_free_plan();

-- People who signed up before this file was run also get a free plan.
insert into public.subscriptions (user_id)
select id from auth.users
on conflict (user_id) do nothing;

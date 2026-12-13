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

-- 2. Account types and their limits -------------------------------------------
-- Change a limit any time in the Table Editor (table "plans"). Empty = no limit.

create table if not exists public.plans (
  id text primary key,
  label text not null,
  ai_per_day int check (ai_per_day > 0),
  max_designs int check (max_designs > 0),
  can_post boolean not null default false
);

insert into public.plans (id, label, ai_per_day, max_designs, can_post) values
  ('free',    'Free',    10,   5,    false),
  ('premium', 'Premium', 50,   50,   true),
  ('pro',     'Pro',     200,  null, true),
  ('admin',   'Admin',   null, null, true)
on conflict (id) do nothing;

alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select on public.plans to service_role;

-- 3. One row per user: which account they have --------------------------------

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free',
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions add column if not exists display_name text;

-- The first version of this file had only 'free' and 'paid': paid becomes premium.
alter table public.subscriptions drop constraint if exists subscriptions_plan_check;
alter table public.subscriptions drop constraint if exists subscriptions_check;
update public.subscriptions set plan = 'premium' where plan = 'paid';

alter table public.subscriptions drop constraint if exists subscriptions_plan_fkey;
alter table public.subscriptions add constraint subscriptions_plan_fkey
  foreign key (plan) references public.plans (id);

-- Premium and Pro must say when they end, so nobody stays paid by accident.
alter table public.subscriptions drop constraint if exists subscriptions_end_date;
alter table public.subscriptions add constraint subscriptions_end_date
  check (plan in ('free', 'admin') or current_period_end is not null);

-- A user can read their own row. There is no insert, update or delete policy,
-- so only the server (service role) or this SQL editor can change an account.
alter table public.subscriptions enable row level security;

drop policy if exists "Users can view their own plan" on public.subscriptions;
create policy "Users can view their own plan"
  on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert, update, delete on public.subscriptions to service_role;

-- Every new sign-up gets a Free account automatically.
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

drop trigger if exists on_auth_user_created_plan on auth.users;
create trigger on_auth_user_created_plan
  after insert on auth.users
  for each row execute function public.create_free_plan();

-- People who signed up before this file was run also get a Free account.
insert into public.subscriptions (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- 4. Limits, checked inside the database ---------------------------------------

-- The plan that counts right now. Ended or canceled accounts count as Free.
create or replace function public.active_plan(uid uuid)
returns public.plans
language sql stable security definer
set search_path = ''
as $$
  select p from public.plans p
  where p.id = coalesce((
    select s.plan from public.subscriptions s
    where s.user_id = uid and s.status = 'active'
      and (s.plan = 'admin' or s.current_period_end > now())
  ), 'free');
$$;

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  used int not null default 1,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- The logged-in user's account, limits and use today.
create or replace function public.my_plan()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(p) || jsonb_build_object(
    'name', (select display_name from public.subscriptions where user_id = auth.uid()),
    'ai_used', coalesce((select used from public.ai_usage
                         where user_id = auth.uid() and day = (now() at time zone 'utc')::date), 0))
  from public.active_plan(auth.uid()) p;
$$;

-- Counts one AI design for the logged-in user. False when today's limit is used up.
create or replace function public.use_ai()
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  max_use int := (public.active_plan(auth.uid())).ai_per_day;
begin
  insert into public.ai_usage as u (user_id, day)
  values (auth.uid(), (now() at time zone 'utc')::date)
  on conflict (user_id, day) do update set used = u.used + 1
    where max_use is null or u.used < max_use;
  return found;
end;
$$;

-- Stops a new saved design when the account is full. Old designs always stay.
create or replace function public.check_design_limit()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  p public.plans := public.active_plan(new.user_id);
begin
  if (select count(*) from public.projects where user_id = new.user_id) >= p.max_designs then
    raise exception 'Your % account can save up to % designs. Delete one to save a new one.', p.label, p.max_designs;
  end if;
  return new;
end;
$$;

drop trigger if exists check_design_limit on public.projects;
create trigger check_design_limit
  before insert on public.projects
  for each row execute function public.check_design_limit();

-- 5. Scheduled Facebook posts ---------------------------------------------------
-- Facebook keeps and publishes the post. This is only the user's own list.

create table if not exists public.scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  facebook_post_id text,
  caption text not null default '',
  post_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.scheduled_posts enable row level security;

drop policy if exists "Users can view their own scheduled posts" on public.scheduled_posts;
create policy "Users can view their own scheduled posts"
  on public.scheduled_posts for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own scheduled posts" on public.scheduled_posts;
create policy "Users can add their own scheduled posts"
  on public.scheduled_posts for insert to authenticated
  with check ((select auth.uid()) = user_id);

revoke all on public.scheduled_posts from anon, authenticated;
grant select, insert on public.scheduled_posts to authenticated;

-- 6. The account linked to the Facebook Page -----------------------------------
-- One row: the login email of the only account that may post. To switch
-- accounts, run supabase/switch-facebook-account.sql. No row = the server
-- falls back to META_PAGE_OWNER_EMAIL.

create table if not exists public.facebook_owner (
  id int primary key default 1 check (id = 1),
  email text not null
);
alter table public.facebook_owner enable row level security;
revoke all on public.facebook_owner from anon, authenticated;

-- true / false for the logged-in user, null when no account is set yet
create or replace function public.is_facebook_owner()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when not exists (select 1 from public.facebook_owner) then null
    else exists (
      select 1 from public.facebook_owner f join auth.users u on lower(u.email) = lower(trim(f.email))
      where u.id = auth.uid()
    ) end;
$$;

-- 7. Who may call the functions -------------------------------------------------

revoke execute on function public.create_free_plan(), public.check_design_limit(), public.active_plan(uuid),
  public.my_plan(), public.use_ai() from public, anon, authenticated;
revoke execute on function public.is_facebook_owner() from public, anon;
grant execute on function public.my_plan(), public.use_ai(), public.is_facebook_owner() to authenticated;

-- 8. AI credits (Free 5 in total, Premium and Pro monthly) ------------------------
-- Run supabase/credits.sql after this file. It replaces my_plan() and use_ai()
-- above with credit-based versions.

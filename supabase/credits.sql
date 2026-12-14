-- PackForge AI: AI credits for Free, Premium and Pro
-- Run this once in the Supabase SQL editor, AFTER supabase/schema.sql.
-- It is safe to run again: it keeps all saved data.
--
-- Free:    5 AI credits in total (they do not come back), no posters/posts,
--          no AI product photo enhancement, up to 5 saved designs.
-- Premium: 120 credits every month, everything on.
-- Pro:     300 credits every month, everything on (only the credits differ).
-- Admin:   no limits.
-- 1 credit = 1 AI design, 1 AI poster or 1 AI photo enhancement.
-- Change the numbers any time in the Table Editor (table "plans").
-- Keep lib/plans.js the same, so the pricing page shows the right numbers.

-- 1. New columns on the plans table ---------------------------------------------

alter table public.plans add column if not exists credits int check (credits > 0);
alter table public.plans add column if not exists credit_period text not null default 'month'
  check (credit_period in ('once', 'month'));
alter table public.plans add column if not exists can_enhance boolean not null default false;

insert into public.plans (id, label, ai_per_day, max_designs, can_post) values
  ('free', 'Free', null, 5, false), ('premium', 'Premium', null, null, true),
  ('pro', 'Pro', null, null, true), ('admin', 'Admin', null, null, true)
on conflict (id) do nothing;

update public.plans set credits = 5,    credit_period = 'once',  can_post = false, can_enhance = false, max_designs = 5,    ai_per_day = null where id = 'free';
update public.plans set credits = 120,  credit_period = 'month', can_post = true,  can_enhance = true,  max_designs = null, ai_per_day = null where id = 'premium';
update public.plans set credits = 300,  credit_period = 'month', can_post = true,  can_enhance = true,  max_designs = null, ai_per_day = null where id = 'pro';
update public.plans set credits = null, credit_period = 'month', can_post = true,  can_enhance = true,  max_designs = null, ai_per_day = null where id = 'admin';

-- 2. Credits used, one row per user and period -----------------------------------
-- period: the first day of the month, or 1970-01-01 for credits that never
-- come back (Free).

create table if not exists public.ai_credits (
  user_id uuid not null references auth.users (id) on delete cascade,
  period date not null,
  used int not null default 0 check (used >= 0),
  primary key (user_id, period)
);
alter table public.ai_credits enable row level security;
revoke all on public.ai_credits from anon, authenticated;

create or replace function public.credit_period_start(p public.plans)
returns date
language sql stable
set search_path = ''
as $$
  select case when p.credit_period = 'once' then date '1970-01-01'
    else date_trunc('month', now() at time zone 'utc')::date end;
$$;

-- 3. The logged-in user's plan, credits used and credits left ---------------------

create or replace function public.my_plan()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with p as (select * from public.active_plan(auth.uid())),
  u as (
    select coalesce((select c.used from public.ai_credits c, p
                     where c.user_id = auth.uid() and c.period = public.credit_period_start(p)), 0) as used
  )
  select to_jsonb(p) || jsonb_build_object(
    'name', (select display_name from public.subscriptions where user_id = auth.uid()),
    'credits_used', u.used,
    'credits_left', case when p.credits is null then null else greatest(p.credits - u.used, 0) end,
    'renews_at', case when p.credit_period = 'month'
      then (date_trunc('month', now() at time zone 'utc') + interval '1 month')::date end,
    -- old name, still read by older pages
    'ai_used', u.used
  )
  from p, u;
$$;

-- 4. Use one credit. False when none are left. -------------------------------------

create or replace function public.use_ai()
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  p public.plans := public.active_plan(auth.uid());
  start date := public.credit_period_start(p);
begin
  if auth.uid() is null then return false; end if;
  insert into public.ai_credits as c (user_id, period, used)
  values (auth.uid(), start, 1)
  on conflict (user_id, period) do update set used = c.used + 1
    where p.credits is null or c.used < p.credits;
  return found;
end;
$$;

-- Give one credit back (an AI call that failed on our side). Never below zero.
create or replace function public.refund_ai()
returns void
language sql security definer
set search_path = ''
as $$
  update public.ai_credits c set used = greatest(c.used - 1, 0)
  from public.active_plan(auth.uid()) p
  where c.user_id = auth.uid() and c.period = public.credit_period_start(p);
$$;

-- 5. Who may call the functions -----------------------------------------------------

revoke execute on function public.credit_period_start(public.plans), public.my_plan(), public.use_ai(), public.refund_ai()
  from public, anon;
grant execute on function public.my_plan(), public.use_ai() to authenticated;
-- refund_ai() gives a credit back, so a logged-in user must never call it
-- themselves (they could refund every credit they use). The app does not call
-- it. To give a user credits back, lower "used" in the ai_credits table.
revoke execute on function public.refund_ai() from authenticated;
grant execute on function public.refund_ai() to service_role;

-- 6. To give someone a paid plan (example, change the email):
-- update public.subscriptions set plan = 'premium', status = 'active',
--   current_period_end = now() + interval '1 month'
-- where user_id = (select id from auth.users where email = 'someone@example.com');

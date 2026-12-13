-- Change which PackForge account may post to the Facebook Page.
-- Paste in Supabase > SQL Editor, put the account's login email, press Run.
-- (Needs section 6 of schema.sql once; it is included below so this file runs on its own.)

create table if not exists public.facebook_owner (
  id int primary key default 1 check (id = 1),
  email text not null
);
alter table public.facebook_owner enable row level security;
revoke all on public.facebook_owner from anon, authenticated;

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
revoke execute on function public.is_facebook_owner() from public, anon;
grant execute on function public.is_facebook_owner() to authenticated;

-- The switch itself: change the email and run again any time.
insert into public.facebook_owner (id, email) values (1, 'owner@example.com')
on conflict (id) do update set email = excluded.email;

-- Check: shows the linked account and whether it exists.
select f.email, exists (select 1 from auth.users u where lower(u.email) = lower(f.email)) as account_exists
from public.facebook_owner f;

-- Wise Heads database schema for Supabase.
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste > Run.

-- ---------- People ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'veteran', 'admin')),
  full_name text,
  cover_active boolean not null default false,
  stripe_customer text,
  created_at timestamptz not null default now()
);

-- A profile is created automatically for every new sign-in.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_staff()
returns boolean language sql stable as $$ select coalesce(public.my_role() in ('veteran', 'admin'), false) $$;

create or replace function public.is_admin()
returns boolean language sql stable as $$ select coalesce(public.my_role() = 'admin', false) $$;

alter table public.profiles enable row level security;

-- Everyone sees their own profile and veterans' names; veterans and admins see everyone's names.
drop policy if exists "profiles readable by signed-in users" on public.profiles;
drop policy if exists "read own, veterans, or all if staff" on public.profiles;
create policy "read own, veterans, or all if staff" on public.profiles
  for select to authenticated using (id = auth.uid() or role in ('veteran', 'admin') or public.is_staff());

drop policy if exists "update own profile or admin" on public.profiles;
create policy "update own profile or admin" on public.profiles
  for update to authenticated using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Only admins (or the server) may change roles and billing fields.
create or replace function public.guard_profile_update()
returns trigger language plpgsql as $$
begin
  -- The server, the SQL editor and admins may change anything.
  if auth.uid() is null or auth.role() = 'service_role' or public.is_admin() then return new; end if;
  if new.role is distinct from old.role
     or new.cover_active is distinct from old.cover_active
     or new.stripe_customer is distinct from old.stripe_customer then
    raise exception 'Only an admin can change this';
  end if;
  return new;
end $$;

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Admin-only list of everyone who has signed in, with email addresses.
create or replace function public.admin_team()
returns table (id uuid, email text, full_name text, role text, cover_active boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query select p.id, u.email::text, p.full_name, p.role, p.cover_active, p.created_at
    from public.profiles p join auth.users u on u.id = p.id order by p.created_at desc;
end $$;
revoke all on function public.admin_team() from public, anon;
grant execute on function public.admin_team() to authenticated;

-- ---------- Cases ----------
create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  trade text not null check (trade in ('plumbing', 'electrics', 'mechanical', 'ac')),
  property text,
  area text,
  descr text not null,
  plan text not null default 'check' check (plan in ('check', 'cover')),
  media jsonb not null default '[]',
  status text not null default 'new' check (status in ('new', 'brief', 'claimed', 'scheduled', 'verdict')),
  paid boolean not null default false,
  brief jsonb,
  veteran_id uuid references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  slot timestamptz,
  call_link text,
  scheduled_at timestamptz,
  prep_minutes numeric not null default 0,
  prep_start timestamptz,
  verdict jsonb,
  verdict_at timestamptz,
  follow_up_quote numeric,
  follow_up_at timestamptz,
  cover_interest boolean not null default false,
  converted boolean not null default false,
  converted_at timestamptz,
  demo boolean not null default false
);

create index if not exists cases_created_by on public.cases (created_by);
create index if not exists cases_veteran on public.cases (veteran_id);

alter table public.cases enable row level security;

drop policy if exists "read own cases, staff read all, everyone reads examples" on public.cases;
create policy "read own cases, staff read all, everyone reads examples" on public.cases
  for select to authenticated using (created_by = auth.uid() or public.is_staff() or demo);

drop policy if exists "owners create their own cases" on public.cases;
create policy "owners create their own cases" on public.cases
  for insert to authenticated with check (
    created_by = auth.uid() and status = 'new' and veteran_id is null
    and brief is null and verdict is null and paid = false and demo = false and converted = false
  );

drop policy if exists "owners update own, veterans update unclaimed or theirs, admin all" on public.cases;
create policy "owners update own, veterans update unclaimed or theirs, admin all" on public.cases
  for update to authenticated
  using (
    public.is_admin()
    or (public.is_staff() and (veteran_id is null or veteran_id = auth.uid()))
    or created_by = auth.uid()
  )
  with check (
    public.is_admin()
    or (public.is_staff() and veteran_id = auth.uid())
    or created_by = auth.uid()
  );

drop policy if exists "admins delete cases" on public.cases;
create policy "admins delete cases" on public.cases
  for delete to authenticated using (public.is_admin());

-- Homeowners may only change their follow-up quote and cover interest.
create or replace function public.guard_case_update()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null or auth.role() = 'service_role' or public.is_staff() then return new; end if;
  if (to_jsonb(new) - array['follow_up_quote', 'follow_up_at', 'cover_interest'])
     is distinct from (to_jsonb(old) - array['follow_up_quote', 'follow_up_at', 'cover_interest']) then
    raise exception 'Homeowners can only update their follow-up quote and cover interest';
  end if;
  return new;
end $$;

drop trigger if exists guard_case_update on public.cases;
create trigger guard_case_update before update on public.cases
  for each row execute function public.guard_case_update();

-- Live updates in the app.
do $$ begin
  alter publication supabase_realtime add table public.cases;
exception when duplicate_object then null; end $$;

-- ---------- Table access ----------
-- New Supabase projects don't expose tables to signed-in users automatically.
-- These grants let the app reach the tables; the row-level security above still decides which rows.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.cases to authenticated;
grant execute on function public.my_role(), public.is_staff(), public.is_admin(), public.admin_team() to authenticated;
grant select, insert, update, delete on public.profiles, public.cases to service_role;

-- ---------- Photo and video storage ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('case-media', 'case-media', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "upload into own folder" on storage.objects;
create policy "upload into own folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'case-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "read own files, staff read all" on storage.objects;
create policy "read own files, staff read all" on storage.objects
  for select to authenticated
  using (bucket_id = 'case-media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

drop policy if exists "admins delete files" on storage.objects;
create policy "admins delete files" on storage.objects
  for delete to authenticated using (bucket_id = 'case-media' and public.is_admin());

-- ---------- Make yourself the first admin ----------
-- After you have signed in to the app once, run this with your own email address:
-- update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');

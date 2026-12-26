alter table public.profiles
  add column if not exists phone text,
  add column if not exists bio text,
  add column if not exists avatar_url text,
  add column if not exists updated_at timestamptz not null default now();

-- Backfill auth users who do not yet have a profile. Signup metadata is not
-- used to assign roles; every missing profile is created as applicant.
insert into public.profiles (id, role, full_name)
select
  u.id,
  'applicant',
  coalesce(u.raw_user_meta_data->>'full_name', '')
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Role from signup metadata is intentionally ignored. New users are always
  -- applicants; recruiter assignment must be done by a trusted backend role.
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    'applicant',
    coalesce(new.raw_user_meta_data->>'full_name', '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Prevent authenticated/non-service-role callers from changing profile roles.
-- Trusted service-role operations may assign recruiter roles.
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  caller_role text := coalesce(auth.jwt()->>'role', auth.role()::text, '');
begin
  if caller_role <> 'service_role' and new.role is distinct from old.role then
    raise exception 'profile role changes require trusted service-role access';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
before update on public.profiles
for each row execute function public.protect_profile_role();

alter table public.profiles enable row level security;

drop policy if exists "profiles_read_own" on public.profiles;
create policy "profiles_read_own"
on public.profiles for select
to authenticated
using (auth.uid() = id);

drop policy if exists "profiles_create_own" on public.profiles;
create policy "profiles_create_own"
on public.profiles for insert
to authenticated
with check (auth.uid() = id and role = 'applicant');

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

notify pgrst, 'reload schema';

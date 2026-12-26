-- SmartHire application schema readiness migration.
-- Existing applications and all security objects are preserved.
-- Only columns confirmed absent from the live applications table are added.

-- Address is absent from profiles and is needed to prefill the applicant form.
alter table public.profiles
  add column if not exists address text;

alter table public.applications
  add column if not exists full_name text,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists address text,
  add column if not exists match_score integer,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.applications
set created_at = coalesce(created_at, now())
where created_at is null;

alter table public.applications
  alter column created_at set default now(),
  alter column created_at set not null;

update public.applications
set updated_at = coalesce(updated_at, created_at, now())
where updated_at is null;

alter table public.applications
  alter column updated_at set default now(),
  alter column updated_at set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'applications_match_score_range'
      and conrelid = 'public.applications'::regclass
  ) then
    alter table public.applications
      add constraint applications_match_score_range
      check (match_score is null or match_score between 0 and 100);
  end if;
end $$;

notify pgrst, 'reload schema';

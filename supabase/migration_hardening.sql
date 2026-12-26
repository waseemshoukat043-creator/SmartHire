-- SmartHire hardening migration for EXISTING Supabase projects.
-- Run after profile_migration.sql and application_details_migration.sql (or instead of
-- setup.sql on a fresh project). Idempotent: safe to run more than once.
--
-- Fixes:
--   1. Application status mismatch: the app writes 'pending', older schema used 'submitted'.
--   2. Job experience column: the canonical column is experience_years.
--   3. Resume uploads are backend-only (direct client uploads removed).
--   4. Applicants can only apply to open jobs (enforced by RLS).

-- 1. Status values -------------------------------------------------------------
update public.applications set status = 'pending' where status = 'submitted';
alter table public.applications drop constraint if exists applications_status_check;
alter table public.applications
  add constraint applications_status_check
  check (status in ('pending','shortlisted','held','rejected','hired'));
alter table public.applications alter column status set default 'pending';

-- 2. Job columns -----------------------------------------------------------------
alter table public.jobs
  add column if not exists experience_years integer not null default 0,
  add column if not exists employment_type text;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'jobs' and column_name = 'experience_required'
  ) then
    execute 'update public.jobs set experience_years = coalesce(experience_required, 0)
             where experience_years = 0 and experience_required is not null';
  end if;
end $$;

-- 3. Private resume bucket: backend service role only -------------------------
update storage.buckets set public = false where id = 'resumes';
drop policy if exists "resume_owner_upload" on storage.objects;
drop policy if exists "resume_owner_read" on storage.objects;

-- 4. Applicants may only apply to open jobs ------------------------------------
drop policy if exists "applications_applicant_create" on public.applications;
create policy "applications_applicant_create" on public.applications for insert to authenticated
  with check (
    applicant_id = auth.uid()
    and exists (select 1 from public.jobs j where j.id = job_id and j.status = 'open')
  );

notify pgrst, 'reload schema';

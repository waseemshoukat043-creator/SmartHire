-- SmartHire complete baseline schema for a NEW Supabase project.
-- Run once in the Supabase SQL editor. Safe to re-run (idempotent).
-- Existing projects: run supabase/migration_hardening.sql instead (see README).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'applicant' check (role in ('recruiter','applicant')),
  full_name text,
  phone text,
  bio text,
  address text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  recruiter_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  location text,
  employment_type text,
  required_skills text[] not null default '{}',
  experience_years integer not null default 0 check (experience_years between 0 and 60),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id) on delete cascade,
  resume_path text not null,
  status text not null default 'pending'
    constraint applications_status_check check (status in ('pending','shortlisted','held','rejected','hired')),
  match_score integer constraint applications_match_score_range check (match_score is null or match_score between 0 and 100),
  full_name text,
  email text,
  phone text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(job_id, applicant_id)
);

create table if not exists public.resume_analyses (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  extracted_json jsonb not null default '{}'::jsonb,
  strengths text[],
  missing_skills text[],
  match_score integer check (match_score between 0 and 100),
  feedback text,
  created_at timestamptz not null default now()
);

create table if not exists public.interview_questions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  question_type text not null check (question_type in ('technical','behavioral')),
  question text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  recipient text not null,
  subject text not null,
  body text,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  error text,
  created_at timestamptz not null default now()
);

create table if not exists public.application_status_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  status text not null,
  changed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists jobs_recruiter_idx on public.jobs(recruiter_id);
create index if not exists jobs_status_idx on public.jobs(status);
create index if not exists applications_job_idx on public.applications(job_id);
create index if not exists applications_applicant_idx on public.applications(applicant_id);
create index if not exists applications_status_idx on public.applications(status);
create index if not exists resume_application_idx on public.resume_analyses(application_id);
create index if not exists interview_application_idx on public.interview_questions(application_id);
create index if not exists history_application_idx on public.application_status_history(application_id);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.applications enable row level security;
alter table public.resume_analyses enable row level security;
alter table public.interview_questions enable row level security;
alter table public.email_logs enable row level security;
alter table public.application_status_history enable row level security;

-- Profiles: users manage their own row; the role column is protected by a trigger below.
drop policy if exists "profiles_read_own" on public.profiles;
drop policy if exists "profiles_create_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_recruiter_candidate_read" on public.profiles;
create policy "profiles_read_own" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "profiles_create_own" on public.profiles for insert to authenticated
  with check (auth.uid() = id and role = 'applicant');
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles_recruiter_candidate_read" on public.profiles for select to authenticated using (
  exists (
    select 1 from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.applicant_id = profiles.id and j.recruiter_id = auth.uid()
  )
);

-- Jobs: anyone can read open jobs; recruiters manage their own jobs.
drop policy if exists "jobs_public_read" on public.jobs;
drop policy if exists "jobs_recruiter_write" on public.jobs;
create policy "jobs_public_read" on public.jobs for select using (status = 'open' or recruiter_id = auth.uid());
create policy "jobs_recruiter_write" on public.jobs for all to authenticated
  using (recruiter_id = auth.uid()) with check (recruiter_id = auth.uid());

-- Applications: applicants see and create their own, only for open jobs; recruiters see their jobs' applications.
drop policy if exists "applications_applicant_read" on public.applications;
drop policy if exists "applications_applicant_create" on public.applications;
drop policy if exists "applications_recruiter_read" on public.applications;
drop policy if exists "applications_recruiter_update" on public.applications;
create policy "applications_applicant_read" on public.applications for select to authenticated
  using (applicant_id = auth.uid());
create policy "applications_applicant_create" on public.applications for insert to authenticated
  with check (
    applicant_id = auth.uid()
    and exists (select 1 from public.jobs j where j.id = job_id and j.status = 'open')
  );
create policy "applications_recruiter_read" on public.applications for select to authenticated using (
  exists (select 1 from public.jobs j where j.id = job_id and j.recruiter_id = auth.uid())
);
create policy "applications_recruiter_update" on public.applications for update to authenticated using (
  exists (select 1 from public.jobs j where j.id = job_id and j.recruiter_id = auth.uid())
);

drop policy if exists "resume_analyses_applicant_read" on public.resume_analyses;
drop policy if exists "resume_analyses_recruiter_read" on public.resume_analyses;
create policy "resume_analyses_applicant_read" on public.resume_analyses for select to authenticated using (
  exists (select 1 from public.applications a where a.id = application_id and a.applicant_id = auth.uid())
);
create policy "resume_analyses_recruiter_read" on public.resume_analyses for select to authenticated using (
  exists (
    select 1 from public.applications a join public.jobs j on j.id = a.job_id
    where a.id = application_id and j.recruiter_id = auth.uid()
  )
);

drop policy if exists "interview_questions_applicant_read" on public.interview_questions;
drop policy if exists "interview_questions_recruiter_all" on public.interview_questions;
create policy "interview_questions_applicant_read" on public.interview_questions for select to authenticated using (
  exists (select 1 from public.applications a where a.id = application_id and a.applicant_id = auth.uid())
);
create policy "interview_questions_recruiter_all" on public.interview_questions for all to authenticated using (
  exists (
    select 1 from public.applications a join public.jobs j on j.id = a.job_id
    where a.id = application_id and j.recruiter_id = auth.uid()
  )
) with check (
  exists (
    select 1 from public.applications a join public.jobs j on j.id = a.job_id
    where a.id = application_id and j.recruiter_id = auth.uid()
  )
);

drop policy if exists "status_history_participants_read" on public.application_status_history;
create policy "status_history_participants_read" on public.application_status_history for select to authenticated using (
  exists (
    select 1 from public.applications a
    left join public.jobs j on j.id = a.job_id
    where a.id = application_id and (a.applicant_id = auth.uid() or j.recruiter_id = auth.uid())
  )
);

drop policy if exists "email_logs_own_recipient_read" on public.email_logs;
create policy "email_logs_own_recipient_read" on public.email_logs for select to authenticated
  using (recipient = coalesce(auth.jwt()->>'email', ''));

-- ---------------------------------------------------------------------------
-- Private resume bucket. Uploads go only through the backend service role,
-- which validates type and size first. Clients can never write to it directly.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('resumes', 'resumes', false)
on conflict (id) do update set public = false;

drop policy if exists "resume_owner_upload" on storage.objects;
drop policy if exists "resume_owner_read" on storage.objects;
drop policy if exists "resume_recruiter_read" on storage.objects;
create policy "resume_recruiter_read" on storage.objects for select to authenticated using (
  bucket_id = 'resumes'
  and exists (
    select 1 from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.applicant_id::text = (storage.foldername(storage.objects.name))[1]
      and j.recruiter_id = auth.uid()
  )
);

-- ---------------------------------------------------------------------------
-- Profile creation and role protection
-- ---------------------------------------------------------------------------
-- Signup metadata is ignored for roles: every new account is an applicant.
-- Recruiters are promoted only by the backend CLI (backend/promote_recruiter.py).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (new.id, 'applicant', coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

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

notify pgrst, 'reload schema';

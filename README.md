# SmartHire

SmartHire is an AI-assisted recruitment platform. Applicants upload a PDF or DOCX resume and get a
match score with strengths, missing skills and feedback. Recruiters get ranked candidates, a
candidate detail view with interview questions, status workflow, analytics, and CSV/PDF exports.
AI suggests; recruiters decide.

Stack: React + Vite + TypeScript (frontend), Flask (backend API), Supabase (Auth, PostgreSQL with
Row Level Security, private Storage), Google Gemini with Groq as fallback, and a rules-based
analysis when no AI provider is available. Everything runs on free tiers.

Commands below are for Windows Command Prompt (cmd.exe). Adjust the path if you do not use `D:\SmartHire`.

## 1. Prerequisites
- Node.js 20 or newer (`node --version`)
- Python 3.11 or newer (`py --version`)
- A Supabase project (free tier)

## 2. Supabase setup (run once per project)

Fresh project: open the Supabase SQL editor and run `supabase\setup.sql` once. It creates every table,
the RLS policies, the private `resumes` bucket and the profile triggers.

Existing project that already has data: run these in order, each is idempotent:
1. `supabase\profile_migration.sql`
2. `supabase\application_details_migration.sql`
3. `supabase\migration_hardening.sql`

The hardening migration normalises application statuses (`submitted` becomes `pending`), adds the
`experience_years` column used by the API, removes direct client uploads to Storage, and restricts
applications to open jobs.

In Supabase Authentication settings, enable Email sign-in and set the Site URL to
`http://localhost:5173` for local development.

## 3. Create recruiter accounts
Public signup always creates applicant accounts, and the database refuses role changes from the
browser. To make an existing account a recruiter, register it first in the app, then run:

```cmd
cd /d D:\SmartHire\backend
.venv\Scripts\activate
python promote_recruiter.py "person@example.com" --confirm
```

## 4. Backend setup and run

```cmd
cd /d D:\SmartHire\backend
py -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
copy .env.example .env
notepad .env
python run.py
```

Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally
`GEMINI_API_KEY`, `GROQ_API_KEY` and the SMTP settings. Leave optional values blank: the app then
reports them as not configured and keeps working.

The API runs at `http://127.0.0.1:5000`. Health checks: `http://127.0.0.1:5000/api/health` and
`http://127.0.0.1:5000/api/health/services` (shows which optional services are configured, no secrets).

## 5. Frontend setup and run

```cmd
cd /d D:\SmartHire\frontend
copy .env.example .env
notepad .env
npm ci
npm run dev
```

Open `http://localhost:5173`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `frontend\.env`.
Only public values belong in `frontend\.env`.

Production build and lint:

```cmd
cd /d D:\SmartHire\frontend
npm run build
npm run lint
```

## 6. Tests

Backend API and logic tests (39 tests). They run against an in-memory fake of Supabase, so no
live project, keys or network access is needed:

```cmd
cd /d D:\SmartHire\backend
.venv\Scripts\activate
python -m unittest discover -s tests -t . -v
python -m compileall -q app run.py promote_recruiter.py
```

Frontend type-check, build and lint:

```cmd
cd /d D:\SmartHire\frontend
npm run build
npm run lint
```

For a live smoke test, start both servers, register an applicant, promote a second account to recruiter,
create a job as the recruiter, apply with a PDF or DOCX, shortlist the candidate, and open the resume.

## 7. Features

Applicants: register and sign in, edit profile, browse and filter open roles by keyword, location,
skill and experience, read job details, apply with resume upload and validation, see match score,
strengths, missing skills and feedback, track status history, view interview questions after
shortlisting, and open their resume.

Recruiters: dashboard with live counts, status chart and per-role performance, create, edit, close,
reopen and delete roles, ranked candidates with filters and sorting, status changes (pending,
shortlisted, held, rejected, hired), full candidate detail with AI analysis and history, secure
5-minute resume links, daily pipeline summary by email, and CSV/PDF export.

Security: role checks on every protected route; applicants and recruiters only see their own data;
resumes live in a private bucket and are reached only through short-lived signed links; uploads are
checked for extension, size and file signature; role changes are blocked for non-service callers;
AI routes require sign-in and are rate limited; security headers are set on every response.

## 8. Remaining external configuration

These need your accounts and cannot be completed in code:
- Supabase project, URL and keys, and running the SQL above.
- A Gemini API key (and optionally Groq) for AI analysis. Without them the rules-based estimate is used and labelled as such.
- SMTP credentials for application, shortlist, rejection and daily-summary emails, and for the contact form.
- A recruiter account promoted with `promote_recruiter.py`.
- Production hosting with HTTPS, and the matching `FRONTEND_URL` and Supabase redirect URLs.

## 9. Security notes
- Never put `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY` or SMTP passwords in any `VITE_` variable or frontend code.
- `.env` files are not part of the distribution. Rotate any key that was ever shared in a file or chat.
- The in-app rate limiter is per process. Put a proxy or Supabase rate limits in front for public deployment.
- `FLASK_DEBUG` stays off unless you set it to `1` locally.

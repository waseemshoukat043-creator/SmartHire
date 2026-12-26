# SmartHire testing report

Environment used for these results: Python 3.12.3, Node.js 22.24.0, npm 10.9.9, headless Chromium 131.
Every result below was produced by a command that was actually executed. Nothing is marked as passed without a run.

## Summary

| Area | Check | Result |
|---|---|---|
| Backend | Pyflakes static analysis (app, run.py, promote_recruiter.py, tests) | PASS, no findings |
| Backend | Byte-compile of all modules | PASS |
| Backend | Unit and API tests (`unittest discover`) | PASS, 39 of 39 |
| Frontend | TypeScript project check (`tsc -b`) | PASS |
| Frontend | Production build (`npm run build`) | PASS |
| Frontend | ESLint (`npm run lint`) | PASS, 0 errors, 1 warning (pre-existing, see below) |
| Database | PostgreSQL grammar parse of all four SQL files | PASS (syntax only) |
| UI | Headless browser checks across 3 viewports and 20+ routes | PASS, 45 of 45 checks |
| Live | Supabase, Gemini, Groq, SMTP, real logins, real uploads | NOT EXECUTED (no live credentials in the test environment) |

## Backend: 39 tests, all passing

The tests run the real Flask app through its test client. Supabase REST, Auth and Storage are replaced by an
in-memory fake that enforces the same unique constraints (one application per job and applicant), the same status
check as the database, and the same known-column rules. That catches schema drift, but it is not a live Postgres.

- Health and configuration: service status reports booleans only, never secret values; security headers present.
- Authentication: protected routes reject missing and forged tokens with 401.
- Authorisation: an applicant cannot list recruiter applications with `?role=recruiter` (403, no candidate data
  returned); a recruiter cannot list another recruiter's job; a recruiter cannot edit another recruiter's job;
  a non-owner cannot read a resume or change a status; an applicant cannot read another applicant's application.
- Role protection: a profile update that tries to set `role` is rejected; the stored role is unchanged.
- Profile: allowed fields update; non-HTTPS avatar URLs are rejected.
- Jobs: validation errors for title, description, status and experience; applicants cannot create jobs; public
  listing shows open jobs only; closed job details are hidden from guests; search, skill, location and
  experience filters; recruiter edit and delete on own jobs only.
- Applications: successful apply stores `pending` status and an analysis; closed jobs reject applications (409);
  duplicates rejected (409); unknown jobs (404); wrong extension (400); fake PDF content (400); oversized file
  (400 or 413); missing contact fields (400); recruiters cannot apply (403); no storage object is left behind after
  a rejected upload.
- Status workflow: shortlisting creates interview questions once (re-shortlisting does not duplicate them); every
  status value is accepted by the schema; an invalid status (including the old `submitted` value) is rejected.
- Email: with SMTP unset, status changes report "not configured" instead of failing; a failed send is logged.
- AI: every AI route requires sign-in; with no provider keys, generation returns a clear 503; analysis falls back
  to the rules-based estimate and labels it; per-user rate limiting returns 429 after 20 requests per minute.
- Reports: recruiter summary counts real data and is forbidden to applicants; daily summary reports missing SMTP.
- Contact form: validation errors return 400; missing SMTP returns a clear 503 with `configured: false`.
- Helpers: JSON extraction tolerates markdown fences and surrounding prose; out-of-range model scores are clamped;
  resume signature checks accept a real PDF header and reject plain text.

## Frontend

- `tsc -b`: no type errors.
- `vite build`: succeeds. Main bundle 554 KB (gzip 157 KB), down from 1.4 MB, because the PDF library and the
  charts are loaded only when needed. The main bundle still exceeds Vite's 500 KB advisory limit, which is a warning only.
- ESLint: 0 errors. One warning, `react-refresh/only-export-components` on `useAuth` in `AuthContext.tsx`. This
  was in the original code and is unchanged.

## Browser checks (headless Chromium)

The checks served the production build and drove it at 390, 820 and 1366 px. Public routes ran without a
backend. Signed-in routes ran against mocked API and Supabase responses, so they test the interface, not live data.

- 45 of 45 checks passed. Each route reported zero horizontal overflow and a visible `h1`.
- Routes covered: home, jobs, job detail, features, about, contact, login, register, 404, recruiter dashboard,
  recruiter jobs, recruiter candidates, candidate detail, applicant dashboard, applicant applications, profile.
- No uncaught page errors and no console errors during the run.
- Mobile navigation: the menu toggle opens the navigation panel at 390 px.
- Role guard: a recruiter opening an applicant route is redirected to `/recruiter/dashboard`.
- Screenshots were reviewed at desktop and mobile widths for the landing page, recruiter dashboard and candidate
  detail. Problems the review found and that are now fixed: header links wrapping onto two rows on desktop, and
  low-contrast helper text on the purple statistic card.

Defects these browser checks found and that are now fixed:
1. Recruiter dashboard overflowed the phone width by 156 px: the single-column stack used an auto track that grew
   to fit its widest child. Fixed with explicit `minmax(0, 1fr)` columns.
2. Candidates table overflowed by 502 px: a screen-reader-only label was positioned against the whole page. Fixed
   by containing it inside the scrolling table wrapper.
3. Candidates filter bar: an inline five-column style overrode the responsive rules. Removed.

## Not executed (and why)

- Live Supabase: sign-up, email confirmation, sign-in, Row Level Security behaviour, Storage upload and signed URLs.
  The SQL was parsed for syntax, not executed against PostgreSQL. Two items need confirming on your project:
  the `public` column used on `storage.buckets` and the existing constraint names in `migration_hardening.sql`.
- Gemini and Groq: the model names (`gemini-2.5-flash`, `llama-3.1-8b-instant`) are configurable but were not
  called live.
- SMTP: no email was sent. The "not configured" and "failed send" paths were tested; a successful send was not.
- Google Fonts: blocked in the test sandbox, so screenshots show a fallback serif. Real browsers load Fraunces and Manrope.

## Known limitations

- The in-app rate limiter is per process. Use a proxy or Supabase limits for public deployment.
- The analysis is an estimate for recruiters to review, not a hiring decision. The UI states this on candidate pages.
- The frontend has no automated unit-test suite. Its coverage is type checking, the production build, lint and the
  browser checks above.

import { Link } from 'react-router-dom'

const applicant = [
  'Upload a PDF or DOCX resume with validation for type, size and file contents.',
  'See a match score from 0 to 100 with strengths and missing skills spelled out.',
  'Read concrete feedback on how to strengthen the resume for each role.',
  'Track every application, its status changes and the questions you may be asked.',
]
const recruiter = [
  'A dashboard with real counts, status breakdown and per-role performance.',
  'Create, edit, close and reopen roles with validated requirements.',
  'Rank and filter candidates by role, status, search and minimum score.',
  'Open full candidate profiles, including analysis, history and a secure resume link.',
  'Shortlist, hold, reject or hire, with email notifications sent when configured.',
  'Export the filtered pipeline to CSV or PDF for hiring-panel reviews.',
]
const principles = [
  { title: 'AI supports, people decide', body: 'Scores and suggestions are advisory. SmartHire never rejects or hires anyone automatically.' },
  { title: 'Fail gracefully', body: 'If an AI provider is rate-limited or missing, a transparent rules-based estimate takes over and says so.' },
  { title: 'Private resumes', body: 'Files are stored privately and downloaded only through short-lived links for the applicant or the job owner.' },
]

export function FeaturesPage() {
  return (
    <div className="container page">
      <div className="page-header">
        <h1>Features</h1>
        <p>What SmartHire does today for applicants and recruiters, and the principles behind it.</p>
      </div>
      <div className="grid grid-2">
        <section className="card card-pad-lg">
          <h2 className="h3">For applicants</h2>
          <ul className="stack" style={{ gap: '0.75rem', paddingLeft: '1.1rem' }}>
            {applicant.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
        <section className="card card-pad-lg">
          <h2 className="h3">For recruiters</h2>
          <ul className="stack" style={{ gap: '0.75rem', paddingLeft: '1.1rem' }}>
            {recruiter.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      </div>
      <section className="section" style={{ paddingBottom: 0 }}>
        <div className="section-head"><h2>Principles</h2></div>
        <div className="grid grid-3">
          {principles.map((principle) => (
            <article key={principle.title} className="tile tile-pista">
              <h3>{principle.title}</h3>
              <p>{principle.body}</p>
            </article>
          ))}
        </div>
      </section>
      <div className="row mt-3">
        <Link className="btn btn-primary" to="/register">Create an account</Link>
        <Link className="btn btn-outline" to="/jobs">Browse open roles</Link>
      </div>
    </div>
  )
}

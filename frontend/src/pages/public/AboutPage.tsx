import { Link } from 'react-router-dom'

export function AboutPage() {
  return (
    <div className="container page">
      <div className="page-header">
        <h1>About SmartHire</h1>
        <p>An AI-assisted recruitment platform built to make hiring clearer for candidates and easier for teams.</p>
      </div>
      <div className="grid grid-2">
        <section className="card card-pad-lg">
          <h2 className="h3">Why it exists</h2>
          <p>
            Hiring often feels like a black box. Candidates rarely learn why they were passed over, and recruiters spend
            hours reading resumes that do not match the role. SmartHire keeps the work human while removing the guesswork.
          </p>
          <p>
            The platform uses large language models where they help most, such as extracting experience and drafting
            interview questions, and falls back to transparent rules when no AI provider is available.
          </p>
        </section>
        <section className="card card-pad-lg">
          <h2 className="h3">How we build</h2>
          <p>
            SmartHire runs on free-tier services: React and Vite on the front end, Flask for the API, Supabase for
            authentication, PostgreSQL, private file storage, and Google Gemini with Groq as an optional fallback.
          </p>
          <p>
            Security is designed in: row-level security on every table, role changes restricted to trusted operations,
            and API routes that check ownership before returning any candidate data.
          </p>
        </section>
      </div>
      <section className="band mt-3">
        <div>
          <h2 style={{ marginBottom: '0.4rem' }}>Questions or a demo request?</h2>
          <p>Send us a message and the team will reply by email.</p>
        </div>
        <Link className="btn btn-primary" to="/contact">Contact us</Link>
      </section>
    </div>
  )
}

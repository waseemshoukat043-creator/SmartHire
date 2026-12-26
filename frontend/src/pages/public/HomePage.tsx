import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../../services/api'
import type { Job } from '../../types'
import { EmptyState, Loading, Notice } from '../../components/common/ui'
import { formatDate } from '../../lib/format'

const pipeline = [
  { title: 'Apply with your resume', body: 'Upload a PDF or DOCX once. Your details and resume are stored privately.' },
  { title: 'Get instant feedback', body: 'Skills, experience and education are extracted, then compared with the role.' },
  { title: 'Recruiters decide', body: 'Ranked candidates, explainable scores and interview prompts support, never replace, human judgement.' },
]

const features = [
  { title: 'Explainable match scores', body: 'Every score comes with strengths, missing skills and concrete next steps.', tone: 'tile-pista' },
  { title: 'Ranked candidate pipeline', body: 'Filter by role, status and minimum score, then move candidates forward in one click.', tone: 'tile-lavender' },
  { title: 'Interview preparation', body: 'Technical and behavioural questions are generated from each candidate’s own resume.', tone: 'tile-gold' },
  { title: 'Private by default', body: 'Resumes live in a private bucket and are shared only through short-lived secure links.', tone: '' },
]

export function HomePage() {
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    apiRequest<Job[]>('/api/jobs?status=open')
      .then((data) => active && setJobs(Array.isArray(data) ? data.slice(0, 3) : []))
      .catch((reason: Error) => active && setError(reason.message))
    return () => { active = false }
  }, [])

  return (
    <>
      <section className="hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="container hero-grid">
          <div>
            <h1>Hire with clarity. Apply with confidence.</h1>
            <p>
              SmartHire turns every resume into an honest, explainable picture of fit. Candidates learn where they stand;
              recruiters get a ranked, transparent shortlist and keep the final call.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-accent" to="/jobs">Browse open roles</Link>
              <Link className="btn btn-light" to="/register">Create an account</Link>
            </div>
          </div>
          <div className="pipeline" aria-label="How SmartHire works">
            {pipeline.map((step, index) => (
              <div className="pipeline-step" key={step.title}>
                <span className="num" aria-hidden="true">{index + 1}</span>
                <div>
                  <h4>{step.title}</h4>
                  <p>{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section container">
        <div className="section-head">
          <div>
            <h2>Built for fair, faster hiring</h2>
            <p>Every feature supports a decision a person makes, so the reasoning stays visible to everyone involved.</p>
          </div>
        </div>
        <div className="grid grid-4">
          {features.map((feature) => (
            <article key={feature.title} className={`tile card-lift ${feature.tone}`}>
              <div className="tile-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l4 4L19 7" /></svg>
              </div>
              <h3>{feature.title}</h3>
              <p>{feature.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section container" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div>
            <h2>Open roles</h2>
            <p>The latest roles accepting applications right now.</p>
          </div>
          <Link className="btn btn-outline" to="/jobs">See all roles</Link>
        </div>
        {!jobs && !error && <Loading label="Loading roles" />}
        {error && <Notice tone="error" title="Roles could not be loaded">{error}</Notice>}
        {jobs && jobs.length === 0 && (
          <EmptyState title="No open roles yet">Check back soon, or create an account to be notified when roles are posted.</EmptyState>
        )}
        {jobs && jobs.length > 0 && (
          <div className="grid grid-3">
            {jobs.map((job) => (
              <article key={job.id} className="card job-card card-lift">
                <h3>{job.title}</h3>
                <div className="job-meta">
                  <span>{job.location || 'Location flexible'}</span>
                  <span>{job.experience_years ?? 0}+ yrs experience</span>
                  <span>Posted {formatDate(job.created_at)}</span>
                </div>
                <p className="clamp-3">{job.description}</p>
                <div className="footer-row">
                  <Link className="btn btn-primary btn-sm" to={`/jobs/${job.id}`}>View role</Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="section container" style={{ paddingTop: 0 }}>
        <div className="band">
          <div>
            <h2 style={{ marginBottom: '0.4rem' }}>Ready to see where you stand?</h2>
            <p>Create a free applicant account in under a minute. Recruiters are set up by the SmartHire team.</p>
          </div>
          <Link className="btn btn-primary" to="/register">Get started</Link>
        </div>
      </section>
    </>
  )
}

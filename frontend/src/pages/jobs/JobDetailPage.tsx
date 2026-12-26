import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest } from '../../services/api'
import { supabase } from '../../services/supabase'
import { useAuth } from '../../contexts/AuthContext'
import type { Job } from '../../types'
import { ApplyForm, type ApplyResult } from '../../components/applications/ApplyForm'
import { Loading, Notice, ScoreMeter } from '../../components/common/ui'
import { formatDate } from '../../lib/format'

interface ExistingApplication {
  id: string
  created_at: string
  status: string
}

export function JobDetailPage() {
  const { jobId } = useParams()
  const { session, role } = useAuth()
  const [job, setJob] = useState<Job | null>(null)
  const [loadError, setLoadError] = useState('')
  const [existing, setExisting] = useState<ExistingApplication | null>(null)
  const [result, setResult] = useState<ApplyResult | null>(null)

  useEffect(() => {
    if (!jobId) return
    let active = true
    apiRequest<{ job: Job }>(`/api/jobs/${jobId}`)
      .then((data) => active && setJob(data.job))
      .catch((reason: Error) => active && setLoadError(reason.message))
    return () => { active = false }
  }, [jobId])

  useEffect(() => {
    if (!jobId || !session || role !== 'applicant') return
    let active = true
    supabase
      .from('applications')
      .select('id,created_at,status')
      .eq('job_id', jobId)
      .eq('applicant_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => active && setExisting(data as ExistingApplication | null))
    return () => { active = false }
  }, [jobId, session, role])

  if (loadError) {
    return (
      <div className="container page">
        <Notice tone="error" title="This role is not available">{loadError}</Notice>
        <p className="mt-2"><Link to="/jobs">Back to open roles</Link></p>
      </div>
    )
  }
  if (!job) return <div className="container page"><Loading label="Loading role" /></div>

  const isOpen = job.status === 'open'
  const skills = job.required_skills ?? []

  return (
    <div className="container page">
      <p className="small mb-0"><Link to="/jobs">← All open roles</Link></p>
      <div className="split mt-2">
        <article className="card card-pad-lg">
          <div className="detail-title">
            <div>
              <h1 style={{ fontSize: 'clamp(1.8rem, 3.6vw, 2.5rem)' }}>{job.title}</h1>
              <div className="job-meta">
                <span>{job.location || 'Location flexible'}</span>
                <span>{job.experience_years ?? 0}+ years experience</span>
                <span>Posted {formatDate(job.created_at)}</span>
              </div>
            </div>
            <span className={`badge badge-${job.status}`}>{isOpen ? 'Accepting applications' : 'Closed'}</span>
          </div>
          <h2 className="h4 mt-3" style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>About the role</h2>
          <div className="detail-body">{job.description}</div>
          {skills.length > 0 && (
            <>
              <h2 className="h4 mt-3" style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>Skills we look for</h2>
              <div className="chips">{skills.map((skill) => <span key={skill} className="chip">{skill}</span>)}</div>
            </>
          )}
        </article>

        <aside className="card card-pad sticky" aria-labelledby="apply-heading">
          <h2 id="apply-heading" className="h4" style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>Apply for this role</h2>
          {!session && (
            <>
              <p className="muted">Sign in as an applicant to apply and receive an instant match analysis.</p>
              <div className="row">
                <Link className="btn btn-primary" to="/login" state={{ from: `/jobs/${job.id}` }}>Sign in</Link>
                <Link className="btn btn-outline" to="/register">Create account</Link>
              </div>
            </>
          )}
          {session && role === 'recruiter' && (
            <>
              <p className="muted">Recruiter accounts manage roles rather than apply to them.</p>
              <Link className="btn btn-outline" to="/recruiter/jobs">Manage roles</Link>
            </>
          )}
          {session && role === 'applicant' && !isOpen && (
            <Notice tone="warning" title="Applications are closed">This role is no longer accepting new applications.</Notice>
          )}
          {session && role === 'applicant' && isOpen && result && (
            <div className="stack mt-2">
              <Notice tone="success" title="Application submitted">
                <p>Thanks for applying. Your resume has been analysed against this role.</p>
                {!result.emailSent && result.emailError && (
                  <p className="small">Email confirmation was not sent: {result.emailError}</p>
                )}
              </Notice>
              <div className="card card-pad" style={{ boxShadow: 'none' }}>
                <span className="stat-label">Match score</span>
                <ScoreMeter score={result.match_score} />
                {result.strengths.length > 0 && (
                  <>
                    <h3 className="h4 mt-2">Strengths</h3>
                    <div className="chips">{result.strengths.map((item) => <span key={item} className="chip chip-good">{item}</span>)}</div>
                  </>
                )}
                {result.missing_skills.length > 0 && (
                  <>
                    <h3 className="h4 mt-2">Skills to strengthen</h3>
                    <div className="chips">{result.missing_skills.map((item) => <span key={item} className="chip chip-gap">{item}</span>)}</div>
                  </>
                )}
                {result.feedback && <p className="mt-2 small">{result.feedback}</p>}
              </div>
              <Link className="btn btn-primary" to="/applicant/applications">View my applications</Link>
            </div>
          )}
          {session && role === 'applicant' && isOpen && !result && existing && (
            <Notice tone="info" title="You have already applied">
              <p>Applied on {formatDate(existing.created_at)}. Track it in your applications.</p>
              <Link to="/applicant/applications">Open my applications</Link>
            </Notice>
          )}
          {session && role === 'applicant' && isOpen && !result && !existing && (
            <div className="mt-2">
              <ApplyForm job={job} onSubmitted={setResult} />
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

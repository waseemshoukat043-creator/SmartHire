import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../../services/api'
import { useAuth } from '../../contexts/AuthContext'
import type { Application } from '../../types'
import { EmptyState, Loading, Notice, PageHeader, ScoreMeter, StatCard, StatusBadge } from '../../components/common/ui'
import { formatDate } from '../../lib/format'

export function ApplicantDashboardPage() {
  const { user } = useAuth()
  const [applications, setApplications] = useState<Application[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return
    let active = true
    apiRequest<Application[]>('/api/applications?role=applicant')
      .then((data) => active && setApplications(Array.isArray(data) ? data : []))
      .catch((reason: Error) => active && setError(reason.message))
    return () => { active = false }
  }, [user])

  const summary = useMemo(() => {
    const list = applications ?? []
    const scored = list.filter((item) => item.match_score !== null)
    return {
      total: list.length,
      pending: list.filter((item) => item.status === 'pending').length,
      shortlisted: list.filter((item) => item.status === 'shortlisted').length,
      hired: list.filter((item) => item.status === 'hired').length,
      average: scored.length ? Math.round(scored.reduce((sum, item) => sum + (item.match_score ?? 0), 0) / scored.length) : null,
      recent: list.slice(0, 4),
    }
  }, [applications])

  return (
    <div className="container page">
      <PageHeader
        title="Your dashboard"
        description="Track applications, see how your resume matches each role, and find what to improve next."
        actions={<Link className="btn btn-primary" to="/jobs">Find roles</Link>}
      />
      {error && <div className="mb-0"><Notice tone="error" title="Dashboard unavailable">{error}</Notice></div>}
      {!applications && !error && <Loading label="Loading your dashboard" />}
      {applications && (
        <div className="stack">
          <div className="grid grid-4">
            <StatCard label="Applications" value={summary.total} tone="purple" />
            <StatCard label="Pending review" value={summary.pending} />
            <StatCard label="Shortlisted" value={summary.shortlisted} tone="pista" />
            <StatCard label="Average match" value={summary.average ?? '—'} hint={summary.average === null ? 'Appears after your first application' : 'Out of 100'} />
          </div>

          {summary.total === 0 ? (
            <EmptyState
              title="No applications yet"
              action={<Link className="btn btn-primary" to="/jobs">Browse open roles</Link>}
            >
              Apply to a role to receive a match score, strengths and suggestions for your resume.
            </EmptyState>
          ) : (
            <section className="card card-pad-lg" aria-labelledby="recent-heading">
              <div className="row row-between mb-0">
                <h2 id="recent-heading" className="h3">Recent applications</h2>
                <Link to="/applicant/applications">View all</Link>
              </div>
              <div className="stack mt-2">
                {summary.recent.map((item) => (
                  <Link key={item.id} to={`/candidates/${item.id}`} className="card card-lift app-row" style={{ textDecoration: 'none', boxShadow: 'none' }}>
                    <div className="stack-sm">
                      <strong style={{ color: 'var(--purple)' }}>{item.jobs?.title ?? 'Role'}</strong>
                      <span className="small muted">Applied {formatDate(item.created_at)}</span>
                    </div>
                    <ScoreMeter score={item.match_score} />
                    <StatusBadge status={item.status} />
                  </Link>
                ))}
              </div>
              {summary.hired > 0 && <p className="mt-2 muted small">Congratulations on your {summary.hired} offer{summary.hired === 1 ? '' : 's'}.</p>}
            </section>
          )}

          <section className="card card-pad-lg">
            <h2 className="h3">Improve your next application</h2>
            <p className="muted">
              Open any application to see missing skills, resume feedback and the interview questions prepared for that role.
            </p>
          </section>
        </div>
      )}
    </div>
  )
}

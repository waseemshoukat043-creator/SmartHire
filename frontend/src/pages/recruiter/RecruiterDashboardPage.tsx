import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiRequest } from '../../services/api'
import type { RecruiterSummary } from '../../types'
import { STATUS_LABELS, formatDate } from '../../lib/format'
import { EmptyState, Loading, Notice, PageHeader, ScoreMeter, StatCard, StatusBadge } from '../../components/common/ui'

const STATUS_COLORS: Record<string, string> = {
  pending: '#a78bfa',
  shortlisted: '#9ccc6f',
  held: '#d6a85f',
  rejected: '#c0493d',
  hired: '#30204f',
}

export function RecruiterDashboardPage() {
  const [summary, setSummary] = useState<RecruiterSummary | null>(null)
  const [error, setError] = useState('')
  const [digest, setDigest] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let active = true
    apiRequest<RecruiterSummary>('/api/reports/summary')
      .then((data) => active && setSummary(data))
      .catch((reason: Error) => active && setError(reason.message))
    return () => { active = false }
  }, [])

  const chartData = summary
    ? Object.entries(summary.status_counts).map(([status, value]) => ({ status, name: STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? status, value }))
    : []

  async function sendDigest() {
    setSending(true)
    setDigest(null)
    try {
      const result = await apiRequest<{ sent: boolean; configured: boolean; pending_applications: number; error: string | null }>(
        '/api/reports/daily-summary', { method: 'POST' },
      )
      if (result.sent) setDigest({ tone: 'success', text: `Summary sent. ${result.pending_applications} application(s) are pending review.` })
      else setDigest({ tone: 'warning', text: result.error ?? 'Email is not configured on the server.' })
    } catch (reason) {
      setDigest({ tone: 'error', text: reason instanceof Error ? reason.message : 'Summary could not be sent.' })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="container page">
      <PageHeader
        title="Recruiter dashboard"
        description="Live counts from your own roles, plus the candidates who deserve attention first."
        actions={(
          <>
            <Link className="btn btn-outline" to="/recruiter/applications">Review candidates</Link>
            <Link className="btn btn-primary" to="/recruiter/jobs">Post a job</Link>
          </>
        )}
      />
      {error && <div className="mb-0"><Notice tone="error" title="Dashboard unavailable">{error}</Notice></div>}
      {!summary && !error && <Loading label="Loading your dashboard" />}
      {summary && (
        <div className="stack">
          <div className="grid grid-4">
            <StatCard label="Open roles" value={summary.open_jobs} hint={`${summary.jobs} total`} tone="purple" />
            <StatCard label="Applications" value={summary.applications} />
            <StatCard label="Average match" value={summary.average_match_score} hint="Out of 100" tone="pista" />
            <StatCard label="Shortlisted" value={summary.status_counts.shortlisted ?? 0} />
          </div>

          <div className="split">
            <section className="card card-pad-lg" aria-labelledby="status-heading">
              <h2 id="status-heading" className="h3">Pipeline by status</h2>
              {summary.applications === 0 ? (
                <p className="muted">Applications appear here as candidates apply to your roles.</p>
              ) : (
                <div style={{ width: '100%', height: 280 }} role="img" aria-label="Bar chart of applications by status">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="rgba(48,32,79,0.1)" />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5f5870' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#5f5870' }} />
                      <Tooltip cursor={{ fill: 'rgba(217,232,197,0.35)' }} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                        {chartData.map((entry) => <Cell key={entry.status} fill={STATUS_COLORS[entry.status] ?? '#30204f'} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card card-pad" aria-labelledby="digest-heading">
              <h2 id="digest-heading" className="h3">Daily summary</h2>
              <p className="muted small">Email yourself the count of pending applications across your roles.</p>
              {!summary.email_configured && (
                <Notice tone="warning">Email is not configured. Add SMTP settings in backend/.env to enable summaries and candidate emails.</Notice>
              )}
              {digest && <div className="mt-1"><Notice tone={digest.tone}>{digest.text}</Notice></div>}
              <button className="btn btn-primary btn-block mt-2" type="button" onClick={sendDigest} disabled={sending}>
                {sending ? 'Sending…' : 'Send today’s summary'}
              </button>
            </section>
          </div>

          <section className="card card-pad-lg" aria-labelledby="top-heading">
            <div className="row row-between mb-0">
              <h2 id="top-heading" className="h3">Strongest matches</h2>
              <Link to="/recruiter/applications">Full ranked list</Link>
            </div>
            {summary.top_candidates.length === 0 ? (
              <div className="mt-2"><EmptyState title="No scored candidates yet">Scores appear after candidates apply.</EmptyState></div>
            ) : (
              <div className="stack mt-2">
                {summary.top_candidates.map((candidate) => (
                  <Link key={candidate.id} to={`/candidates/${candidate.id}`} className="card app-row card-lift" style={{ textDecoration: 'none', boxShadow: 'none' }}>
                    <div className="stack-sm">
                      <strong style={{ color: 'var(--purple)' }}>{candidate.full_name}</strong>
                      <span className="small muted">{candidate.job_title} · {formatDate(candidate.created_at)}</span>
                    </div>
                    <ScoreMeter score={candidate.match_score} />
                    <StatusBadge status={candidate.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card card-pad-lg" aria-labelledby="breakdown-heading">
            <h2 id="breakdown-heading" className="h3">Performance by role</h2>
            {summary.jobs_breakdown.length === 0 ? (
              <p className="muted">Create a role to see its applications and match quality here.</p>
            ) : (
              <div className="table-wrap mt-2">
                <table className="table">
                  <caption className="visually-hidden">Applications and match quality for each role</caption>
                  <thead>
                    <tr><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Applications</th><th scope="col">Shortlisted</th><th scope="col">Avg. match</th></tr>
                  </thead>
                  <tbody>
                    {summary.jobs_breakdown.map((row) => (
                      <tr key={row.job_id}>
                        <td><strong>{row.title}</strong></td>
                        <td><span className={`badge badge-${row.status}`}>{row.status}</span></td>
                        <td>{row.applications}</td>
                        <td>{row.shortlisted}</td>
                        <td>{row.average_match_score || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

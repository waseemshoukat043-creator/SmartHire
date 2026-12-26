import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../../services/api'
import type { Application } from '../../types'
import { APPLICATION_STATUSES, STATUS_LABELS, formatDate, type ApplicationStatus } from '../../lib/format'
import { EmptyState, Loading, Notice, PageHeader, ScoreMeter, StatusBadge } from '../../components/common/ui'

export function ApplicantApplicationsPage() {
  const [applications, setApplications] = useState<Application[] | null>(null)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [openingId, setOpeningId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    apiRequest<Application[]>('/api/applications?role=applicant')
      .then((data) => active && setApplications(Array.isArray(data) ? data : []))
      .catch((reason: Error) => active && setError(reason.message))
    return () => { active = false }
  }, [])

  const visible = useMemo(
    () => (applications ?? []).filter((item) => statusFilter === 'all' || item.status === statusFilter),
    [applications, statusFilter],
  )

  async function openResume(id: string) {
    setOpeningId(id)
    try {
      const result = await apiRequest<{ url: string }>(`/api/applications/${id}/resume`)
      window.open(result.url, '_blank', 'noopener,noreferrer')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Resume could not be opened.')
    } finally {
      setOpeningId(null)
    }
  }

  return (
    <div className="container page">
      <PageHeader title="My applications" description="Every role you applied to, with its match score and current status." />
      {error && <div className="mb-0"><Notice tone="error">{error}</Notice></div>}
      {!applications && !error && <Loading label="Loading applications" />}
      {applications && applications.length > 0 && (
        <div className="row mb-0" style={{ marginBottom: '1.25rem' }}>
          <label className="label" htmlFor="status-filter">Status</label>
          <select id="status-filter" className="select" style={{ maxWidth: 240 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ApplicationStatus)}>
            <option value="all">All statuses</option>
            {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
        </div>
      )}
      {applications && applications.length === 0 && (
        <EmptyState title="You have not applied yet" action={<Link className="btn btn-primary" to="/jobs">Browse open roles</Link>}>
          Once you apply, each application shows its match score and progress here.
        </EmptyState>
      )}
      {applications && applications.length > 0 && visible.length === 0 && (
        <EmptyState title="No applications with this status">Choose another status to see your applications.</EmptyState>
      )}
      <div className="stack">
        {visible.map((item) => (
          <article key={item.id} className="card app-row card-lift">
            <div className="stack-sm">
              <h3 style={{ fontSize: '1.15rem', margin: 0 }}>{item.jobs?.title ?? 'Role'}</h3>
              <span className="small muted">{item.jobs?.location || 'Location flexible'} · Applied {formatDate(item.created_at)}</span>
            </div>
            <ScoreMeter score={item.match_score} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <StatusBadge status={item.status} />
              <Link className="btn btn-outline btn-sm" to={`/candidates/${item.id}`}>Details</Link>
              <button className="btn btn-soft btn-sm" type="button" disabled={openingId === item.id} onClick={() => openResume(item.id)}>
                {openingId === item.id ? 'Opening…' : 'Resume'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

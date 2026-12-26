import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest, jsonBody } from '../../services/api'
import type { Application, Job } from '../../types'
import { APPLICATION_STATUSES, STATUS_LABELS, formatDate, isApplicationStatus, type ApplicationStatus } from '../../lib/format'
import { downloadCsv, downloadPdf } from '../../lib/download'
import { EmptyState, Loading, Notice, PageHeader, ScoreMeter, StatusBadge } from '../../components/common/ui'

type SortKey = 'score' | 'newest' | 'name'

export function RecruiterApplicationsPage() {
  const [applications, setApplications] = useState<Application[] | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [jobFilter, setJobFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [search, setSearch] = useState('')
  const [minimumScore, setMinimumScore] = useState('0')
  const [sort, setSort] = useState<SortKey>('score')
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  async function loadApplications(jobId: string) {
    const query = jobId ? `&job_id=${encodeURIComponent(jobId)}` : ''
    try {
      const data = await apiRequest<Application[]>(`/api/applications?role=recruiter${query}`)
      setApplications(Array.isArray(data) ? data : [])
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Applications could not be loaded.' })
      setApplications([])
    }
  }

  useEffect(() => {
    let active = true
    apiRequest<Job[]>('/api/jobs?status=all')
      .then((data) => active && setJobs(Array.isArray(data) ? data : []))
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const query = jobFilter ? `&job_id=${encodeURIComponent(jobFilter)}` : ''
    apiRequest<Application[]>(`/api/applications?role=recruiter${query}`)
      .then((data) => active && setApplications(Array.isArray(data) ? data : []))
      .catch((reason: Error) => {
        if (!active) return
        setNotice({ tone: 'error', text: reason.message })
        setApplications([])
      })
    return () => { active = false }
  }, [jobFilter])

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const floor = Number(minimumScore) || 0
    const list = (applications ?? []).filter((item) =>
      (statusFilter === 'all' || item.status === statusFilter) &&
      (item.match_score ?? 0) >= floor &&
      (!needle || (item.full_name ?? '').toLowerCase().includes(needle) || (item.jobs?.title ?? '').toLowerCase().includes(needle)),
    )
    if (sort === 'name') list.sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? ''))
    else if (sort === 'newest') list.sort((a, b) => b.created_at.localeCompare(a.created_at))
    else list.sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1))
    return list
  }, [applications, statusFilter, search, minimumScore, sort])

  async function changeStatus(item: Application, status: string) {
    if (!isApplicationStatus(status) || status === item.status) return
    setUpdatingId(item.id)
    setNotice(null)
    try {
      const response = await apiRequest<{ email: { sent: boolean; error: string | null } }>(
        `/api/applications/${item.id}/status`, { method: 'PATCH', body: jsonBody({ status }) },
      )
      setApplications((current) => (current ?? []).map((row) => (row.id === item.id ? { ...row, status } : row)))
      if ((status === 'shortlisted' || status === 'rejected') && !response.email.sent) {
        setNotice({ tone: 'warning', text: `${STATUS_LABELS[status]}. The candidate was not emailed: ${response.email.error ?? 'email is not configured'}` })
      } else {
        setNotice({ tone: 'success', text: `${item.full_name ?? 'Candidate'} is now ${STATUS_LABELS[status].toLowerCase()}.` })
      }
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Status could not be updated.' })
    } finally {
      setUpdatingId(null)
    }
  }

  async function openResume(id: string) {
    try {
      const result = await apiRequest<{ url: string }>(`/api/applications/${id}/resume`)
      window.open(result.url, '_blank', 'noopener,noreferrer')
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Resume could not be opened.' })
    }
  }

  function exportRows() {
    return visible.map((row) => [row.full_name || 'Unknown', row.jobs?.title || '', String(row.match_score ?? ''), STATUS_LABELS[row.status], formatDate(row.created_at)])
  }

  const head = ['Candidate', 'Role', 'Score', 'Status', 'Applied']
  const hasFilters = jobFilter || statusFilter !== 'all' || search || minimumScore !== '0'

  return (
    <div className="container page">
      <PageHeader
        title="Candidates"
        description="Ranked applications across your roles. Open a candidate for the full analysis and decision."
        actions={(
          <>
            <button className="btn btn-outline btn-sm" type="button" disabled={!visible.length} onClick={() => downloadCsv('smarthire-candidates.csv', [head, ...exportRows()])}>Export CSV</button>
            <button className="btn btn-outline btn-sm" type="button" disabled={!visible.length} onClick={() => void downloadPdf('smarthire-candidates.pdf', 'SmartHire ranked candidates', head, exportRows())}>Export PDF</button>
          </>
        )}
      />

      <form className="card filters" role="search" aria-label="Filter candidates" onSubmit={(e) => e.preventDefault()}>
        <div className="field">
          <label className="label" htmlFor="cand-search">Name or role</label>
          <input id="cand-search" className="input" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="cand-job">Role</label>
          <select id="cand-job" className="select" value={jobFilter} onChange={(e) => setJobFilter(e.target.value)}>
            <option value="">All roles</option>
            {jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="cand-status">Status</label>
          <select id="cand-status" className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ApplicationStatus)}>
            <option value="all">All statuses</option>
            {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="cand-score">Minimum score</label>
          <input id="cand-score" type="number" min={0} max={100} className="input" value={minimumScore} onChange={(e) => setMinimumScore(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="cand-sort">Sort</label>
          <select id="cand-sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="score">Highest score</option>
            <option value="newest">Newest</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      </form>

      {notice && <div className="mb-0" style={{ marginBottom: '1rem' }}><Notice tone={notice.tone}>{notice.text}</Notice></div>}
      {!applications && <Loading label="Loading candidates" />}
      {applications && (
        <div className="row row-between" style={{ marginBottom: '0.75rem' }}>
          <span className="muted small">{visible.length} of {applications.length} candidate{applications.length === 1 ? '' : 's'}</span>
          {hasFilters && (
            <button className="link-button" type="button" onClick={() => { setJobFilter(''); setStatusFilter('all'); setSearch(''); setMinimumScore('0'); void loadApplications('') }}>
              Reset filters
            </button>
          )}
        </div>
      )}
      {applications && applications.length === 0 && (
        <EmptyState title="No applications yet">Candidates appear here as they apply to your open roles.</EmptyState>
      )}
      {applications && applications.length > 0 && visible.length === 0 && (
        <EmptyState title="No candidates match these filters">Lower the minimum score or clear the status filter.</EmptyState>
      )}
      {visible.length > 0 && (
        <div className="table-wrap">
          <table className="table">
            <caption className="visually-hidden">Ranked candidates with match score and status</caption>
            <thead>
              <tr>
                <th scope="col">Candidate</th>
                <th scope="col">Role</th>
                <th scope="col">Match</th>
                <th scope="col">Status</th>
                <th scope="col">Applied</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td><strong>{row.full_name || 'Unknown candidate'}</strong><div className="small muted">{row.email}</div></td>
                  <td>{row.jobs?.title ?? '—'}</td>
                  <td style={{ minWidth: 160 }}><ScoreMeter score={row.match_score} /></td>
                  <td>
                    <label className="visually-hidden" htmlFor={`status-${row.id}`}>Status for {row.full_name || 'candidate'}</label>
                    <div className="row" style={{ flexWrap: 'nowrap' }}>
                      <StatusBadge status={row.status} />
                      <select id={`status-${row.id}`} className="select" style={{ width: 'auto', minHeight: 36, padding: '0.3rem 0.6rem' }} value={row.status} disabled={updatingId === row.id} onChange={(e) => changeStatus(row, e.target.value)}>
                        {APPLICATION_STATUSES.map((status) => <option key={status} value={status}>{STATUS_LABELS[status]}</option>)}
                      </select>
                    </div>
                  </td>
                  <td className="small">{formatDate(row.created_at)}</td>
                  <td>
                    <div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end' }}>
                      <Link className="btn btn-outline btn-sm" to={`/candidates/${row.id}`}>Open</Link>
                      <button className="btn btn-soft btn-sm" type="button" onClick={() => openResume(row.id)}>Resume</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

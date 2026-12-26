import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../../services/api'
import { useAuth } from '../../contexts/AuthContext'
import type { Job } from '../../types'
import { EmptyState, Loading, Notice, PageHeader } from '../../components/common/ui'
import { formatDate } from '../../lib/format'

type SortKey = 'newest' | 'title' | 'experience'

const EXPERIENCE_OPTIONS = ['', '0', '1', '2', '3', '5', '8']

export function JobsPage() {
  const { role } = useAuth()
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const [skill, setSkill] = useState('')
  const [maxExperience, setMaxExperience] = useState('')
  const [sort, setSort] = useState<SortKey>('newest')
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const params = new URLSearchParams({ status: 'open' })
    if (search.trim()) params.set('search', search.trim())
    if (location.trim()) params.set('location', location.trim())
    if (skill.trim()) params.set('skill', skill.trim())
    if (maxExperience) params.set('max_experience', maxExperience)
    const timer = window.setTimeout(() => {
      apiRequest<Job[]>(`/api/jobs?${params.toString()}`)
        .then((data) => {
          if (!active) return
          setJobs(Array.isArray(data) ? data : [])
          setError('')
        })
        .catch((reason: Error) => {
          if (!active) return
          setError(reason.message)
        })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [search, location, skill, maxExperience])

  const sorted = useMemo(() => {
    const list = [...(jobs ?? [])]
    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title))
    else if (sort === 'experience') list.sort((a, b) => (a.experience_years ?? 0) - (b.experience_years ?? 0))
    else list.sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    return list
  }, [jobs, sort])

  const hasFilters = Boolean(search || location || skill || maxExperience)

  function clearFilters() {
    setSearch('')
    setLocation('')
    setSkill('')
    setMaxExperience('')
  }

  return (
    <div className="container page">
      <PageHeader
        title="Open roles"
        description="Search active opportunities, filter by skills and experience, then open a role to apply."
        actions={role === 'recruiter' ? <Link className="btn btn-outline" to="/recruiter/jobs">Manage my jobs</Link> : null}
      />

      <form className="card filters" role="search" onSubmit={(event) => event.preventDefault()} aria-label="Filter jobs">
        <div className="field">
          <label className="label" htmlFor="job-search">Keyword</label>
          <input id="job-search" className="input" placeholder="Title, description or skill" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="job-location">Location</label>
          <input id="job-location" className="input" placeholder="City or remote" value={location} onChange={(e) => setLocation(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="job-skill">Skill</label>
          <input id="job-skill" className="input" placeholder="e.g. React" value={skill} onChange={(e) => setSkill(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="job-experience">Max experience</label>
          <select id="job-experience" className="select" value={maxExperience} onChange={(e) => setMaxExperience(e.target.value)}>
            {EXPERIENCE_OPTIONS.map((value) => (
              <option key={value} value={value}>{value === '' ? 'Any' : `${value} year${value === '1' ? '' : 's'} or less`}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="job-sort">Sort by</label>
          <select id="job-sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="newest">Newest</option>
            <option value="title">Title A–Z</option>
            <option value="experience">Least experience</option>
          </select>
        </div>
      </form>

      {error && <div className="mb-0"><Notice tone="error" title="Jobs could not be loaded">{error}</Notice></div>}
      {!jobs && !error && <Loading label="Loading roles" />}
      {jobs && (
        <div className="row row-between mb-0" style={{ marginBottom: '1rem' }}>
          <span className="muted">{sorted.length} open role{sorted.length === 1 ? '' : 's'}</span>
          {hasFilters && <button className="link-button" type="button" onClick={clearFilters}>Clear filters</button>}
        </div>
      )}
      {jobs && sorted.length === 0 && (
        <EmptyState
          title={hasFilters ? 'No roles match these filters' : 'No open roles right now'}
          action={hasFilters ? <button className="btn btn-outline" type="button" onClick={clearFilters}>Clear filters</button> : undefined}
        >
          {hasFilters ? 'Try a broader keyword or remove a filter.' : 'New roles appear here as recruiters publish them.'}
        </EmptyState>
      )}
      <div className="grid grid-2">
        {sorted.map((job) => (
          <article key={job.id} className="card job-card card-lift">
            <div className="row row-between" style={{ alignItems: 'start' }}>
              <h3>{job.title}</h3>
              <span className="badge badge-open">Open</span>
            </div>
            <div className="job-meta">
              <span>{job.location || 'Location flexible'}</span>
              <span>{job.experience_years ?? 0}+ yrs experience</span>
              <span>Posted {formatDate(job.created_at)}</span>
            </div>
            <p className="clamp-3">{job.description}</p>
            {(job.required_skills ?? []).length > 0 && (
              <div className="chips" aria-label="Required skills">
                {(job.required_skills ?? []).map((item) => <span key={item} className="chip">{item}</span>)}
              </div>
            )}
            <div className="footer-row">
              <Link className="btn btn-primary btn-sm" to={`/jobs/${job.id}`}>View and apply</Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

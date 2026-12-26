import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { apiRequest, jsonBody } from '../../services/api'
import type { Job } from '../../types'
import { splitSkills, formatDate } from '../../lib/format'
import { EmptyState, Loading, Notice, PageHeader } from '../../components/common/ui'

interface JobForm {
  title: string
  description: string
  location: string
  required_skills: string
  experience_years: string
}

const emptyForm: JobForm = { title: '', description: '', location: '', required_skills: '', experience_years: '0' }
type Errors = Partial<Record<keyof JobForm, string>>

export function RecruiterJobsPage() {
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [form, setForm] = useState<JobForm>(emptyForm)
  const [errors, setErrors] = useState<Errors>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)

  const loadJobs = useCallback(async () => {
    try {
      const data = await apiRequest<Job[]>('/api/jobs?status=all')
      setJobs(Array.isArray(data) ? data : [])
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Jobs could not be loaded.' })
      setJobs([])
    }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest<Job[]>('/api/jobs?status=all')
      .then((data) => active && setJobs(Array.isArray(data) ? data : []))
      .catch((reason: Error) => {
        if (!active) return
        setNotice({ tone: 'error', text: reason.message })
        setJobs([])
      })
    return () => { active = false }
  }, [])

  function update(field: keyof JobForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function validate(): Errors {
    const next: Errors = {}
    if (form.title.trim().length < 3) next.title = 'Use at least 3 characters for the job title.'
    if (form.description.trim().length < 20) next.description = 'Describe the role in at least 20 characters.'
    const years = Number(form.experience_years)
    if (!Number.isInteger(years) || years < 0 || years > 60) next.experience_years = 'Enter a whole number from 0 to 60.'
    if (form.location.length > 120) next.location = 'Keep the location under 120 characters.'
    return next
  }

  function startEdit(job: Job) {
    setEditingId(job.id)
    setErrors({})
    setNotice(null)
    setForm({
      title: job.title,
      description: job.description,
      location: job.location ?? '',
      required_skills: (job.required_skills ?? []).join(', '),
      experience_years: String(job.experience_years ?? 0),
    })
    document.getElementById('job-form-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function resetForm() {
    setForm(emptyForm)
    setEditingId(null)
    setErrors({})
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const found = validate()
    setErrors(found)
    setNotice(null)
    if (Object.keys(found).length) return

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      location: form.location.trim(),
      required_skills: splitSkills(form.required_skills),
      experience_years: Number(form.experience_years),
    }
    setSaving(true)
    try {
      if (editingId) {
        await apiRequest(`/api/jobs/${editingId}`, { method: 'PATCH', body: jsonBody(payload) })
        setNotice({ tone: 'success', text: 'Job updated.' })
      } else {
        await apiRequest('/api/jobs', { method: 'POST', body: jsonBody({ ...payload, status: 'open' }) })
        setNotice({ tone: 'success', text: 'Job published and open for applications.' })
      }
      resetForm()
      await loadJobs()
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Job could not be saved.' })
    } finally {
      setSaving(false)
    }
  }

  async function toggleStatus(job: Job) {
    setPendingId(job.id)
    setNotice(null)
    try {
      await apiRequest(`/api/jobs/${job.id}`, { method: 'PATCH', body: jsonBody({ status: job.status === 'open' ? 'closed' : 'open' }) })
      await loadJobs()
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Job status could not be changed.' })
    } finally {
      setPendingId(null)
    }
  }

  async function remove(job: Job) {
    if (!window.confirm(`Delete “${job.title}” and its applications? This cannot be undone.`)) return
    setPendingId(job.id)
    setNotice(null)
    try {
      await apiRequest(`/api/jobs/${job.id}`, { method: 'DELETE' })
      if (editingId === job.id) resetForm()
      setNotice({ tone: 'success', text: 'Job deleted.' })
      await loadJobs()
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Job could not be deleted.' })
    } finally {
      setPendingId(null)
    }
  }

  return (
    <div className="container page">
      <PageHeader title="Jobs" description="Publish roles, keep requirements precise, and close roles when hiring is complete." />
      {notice && <div className="mb-0" style={{ marginBottom: '1.25rem' }}><Notice tone={notice.tone}>{notice.text}</Notice></div>}

      <form className="card card-pad-lg form" onSubmit={save} noValidate aria-labelledby="job-form-heading" style={{ marginBottom: '2rem' }}>
        <h2 id="job-form-heading" className="h3">{editingId ? 'Edit role' : 'Publish a new role'}</h2>
        <div className="form-grid">
          <div className="field">
            <label className="label" htmlFor="job-title">Job title<span className="req" aria-hidden="true">*</span></label>
            <input id="job-title" className="input" value={form.title} onChange={(e) => update('title', e.target.value)} aria-invalid={Boolean(errors.title)} />
            {errors.title && <p className="field-error">{errors.title}</p>}
          </div>
          <div className="field">
            <label className="label" htmlFor="job-location-input">Location</label>
            <input id="job-location-input" className="input" value={form.location} onChange={(e) => update('location', e.target.value)} aria-invalid={Boolean(errors.location)} placeholder="City, or Remote" />
            {errors.location && <p className="field-error">{errors.location}</p>}
          </div>
          <div className="field span-2">
            <label className="label" htmlFor="job-description">Description<span className="req" aria-hidden="true">*</span></label>
            <textarea id="job-description" className="textarea" rows={6} value={form.description} onChange={(e) => update('description', e.target.value)} aria-invalid={Boolean(errors.description)} />
            {errors.description ? <p className="field-error">{errors.description}</p> : <p className="field-hint">Responsibilities, must-have skills and what success looks like.</p>}
          </div>
          <div className="field">
            <label className="label" htmlFor="job-skills">Required skills</label>
            <input id="job-skills" className="input" value={form.required_skills} onChange={(e) => update('required_skills', e.target.value)} placeholder="Python, Flask, SQL" />
            <p className="field-hint">Comma separated. Used for matching and filters.</p>
          </div>
          <div className="field">
            <label className="label" htmlFor="job-experience">Experience (years)</label>
            <input id="job-experience" type="number" min={0} max={60} className="input" value={form.experience_years} onChange={(e) => update('experience_years', e.target.value)} aria-invalid={Boolean(errors.experience_years)} />
            {errors.experience_years && <p className="field-error">{errors.experience_years}</p>}
          </div>
        </div>
        <div className="row">
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Publish role'}
          </button>
          {editingId && <button className="btn btn-outline" type="button" onClick={resetForm}>Cancel edit</button>}
        </div>
      </form>

      {!jobs && <Loading label="Loading your roles" />}
      {jobs && jobs.length === 0 && <EmptyState title="No roles yet">Publish your first role above to start receiving applications.</EmptyState>}
      <div className="stack">
        {jobs?.map((job) => (
          <article key={job.id} className="card card-pad">
            <div className="row row-between" style={{ alignItems: 'start' }}>
              <div>
                <h3 style={{ marginBottom: '0.2rem' }}>{job.title}</h3>
                <div className="job-meta">
                  <span className={`badge badge-${job.status}`}>{job.status === 'open' ? 'Open' : 'Closed'}</span>
                  <span>{job.location || 'Location flexible'}</span>
                  <span>{job.experience_years ?? 0}+ years</span>
                  <span>Posted {formatDate(job.created_at)}</span>
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn btn-outline btn-sm" type="button" onClick={() => startEdit(job)}>Edit</button>
                <button className="btn btn-soft btn-sm" type="button" disabled={pendingId === job.id} onClick={() => toggleStatus(job)}>
                  {job.status === 'open' ? 'Close role' : 'Reopen'}
                </button>
                <button className="btn btn-danger btn-sm" type="button" disabled={pendingId === job.id} onClick={() => remove(job)}>Delete</button>
              </div>
            </div>
            <p className="mt-2 clamp-3">{job.description}</p>
            {(job.required_skills ?? []).length > 0 && (
              <div className="chips mt-1">{(job.required_skills ?? []).map((item) => <span key={item} className="chip">{item}</span>)}</div>
            )}
          </article>
        ))}
      </div>
    </div>
  )
}

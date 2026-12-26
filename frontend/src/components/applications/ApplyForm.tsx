import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, ApiError } from '../../services/api'
import { supabase } from '../../services/supabase'
import { isValidEmail } from '../../lib/format'
import type { Job, Profile } from '../../types'
import { Notice } from '../common/ui'

export interface ApplyResult {
  match_score: number
  strengths: string[]
  missing_skills: string[]
  feedback: string
  emailSent: boolean
  emailError: string | null
}

const MAX_BYTES = 5 * 1024 * 1024
const ACCEPTED = ['pdf', 'docx']

export function ApplyForm({ job, onSubmitted }: { job: Job; onSubmitted: (result: ApplyResult) => void }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [resume, setResume] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest<{ user: { email?: string }; profile: Profile | null }>('/api/me').catch(() => null),
      supabase.auth.getSession(),
    ]).then(([me, session]) => {
      if (!active) return
      const profile = me?.profile
      setFullName(profile?.full_name || session.data.session?.user.user_metadata?.full_name || '')
      setEmail(me?.user?.email || session.data.session?.user.email || '')
      setPhone(profile?.phone || '')
      setAddress(profile?.address || '')
      setLoadingProfile(false)
    })
    return () => { active = false }
  }, [])

  function validate() {
    const next: Record<string, string> = {}
    if (fullName.trim().length < 2) next.fullName = 'Enter your full name.'
    if (!isValidEmail(email)) next.email = 'Enter a valid email address.'
    if (phone.replace(/\D/g, '').length < 7) next.phone = 'Enter a phone number with at least 7 digits.'
    if (address.trim().length < 5) next.address = 'Enter your address.'
    if (!resume) {
      next.resume = 'Choose a PDF or DOCX resume.'
    } else {
      const extension = resume.name.split('.').pop()?.toLowerCase() ?? ''
      if (!ACCEPTED.includes(extension)) next.resume = 'Only PDF and DOCX files are accepted.'
      else if (resume.size === 0) next.resume = 'This file is empty.'
      else if (resume.size > MAX_BYTES) next.resume = 'Resume must be 5 MB or smaller.'
    }
    return next
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const found = validate()
    setErrors(found)
    setFormError('')
    if (Object.keys(found).length || !resume) return

    const form = new FormData()
    form.append('job_id', job.id)
    form.append('full_name', fullName.trim())
    form.append('email', email.trim())
    form.append('phone', phone.trim())
    form.append('address', address.trim())
    form.append('resume', resume)

    setSubmitting(true)
    try {
      const response = await apiRequest<{
        analysis: { match_score: number; strengths: string[]; missing_skills: string[]; feedback: string }
        notification: { sent: boolean; error: string | null }
      }>('/api/applications', { method: 'POST', body: form })
      onSubmitted({
        match_score: response.analysis.match_score,
        strengths: response.analysis.strengths,
        missing_skills: response.analysis.missing_skills,
        feedback: response.analysis.feedback,
        emailSent: response.notification.sent,
        emailError: response.notification.error,
      })
    } catch (reason) {
      setFormError(reason instanceof ApiError || reason instanceof Error ? reason.message : 'Unable to submit application.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loadingProfile) return <p className="muted">Loading your details…</p>

  return (
    <form className="form" onSubmit={submit} noValidate aria-busy={submitting}>
      {formError && <Notice tone="error">{formError}</Notice>}
      <div className="field">
        <label className="label" htmlFor="apply-name">Full name<span className="req" aria-hidden="true">*</span></label>
        <input id="apply-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} aria-invalid={Boolean(errors.fullName)} autoComplete="name" />
        {errors.fullName && <p className="field-error">{errors.fullName}</p>}
      </div>
      <div className="field">
        <label className="label" htmlFor="apply-email">Email<span className="req" aria-hidden="true">*</span></label>
        <input id="apply-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} autoComplete="email" />
        {errors.email && <p className="field-error">{errors.email}</p>}
      </div>
      <div className="form-grid">
        <div className="field">
          <label className="label" htmlFor="apply-phone">Phone<span className="req" aria-hidden="true">*</span></label>
          <input id="apply-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={Boolean(errors.phone)} autoComplete="tel" />
          {errors.phone && <p className="field-error">{errors.phone}</p>}
        </div>
        <div className="field">
          <label className="label" htmlFor="apply-resume">Resume<span className="req" aria-hidden="true">*</span></label>
          <input
            id="apply-resume"
            className="input"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setResume(e.target.files?.[0] ?? null)}
            aria-invalid={Boolean(errors.resume)}
            aria-describedby="apply-resume-hint"
          />
          {errors.resume ? <p className="field-error">{errors.resume}</p> : <p id="apply-resume-hint" className="field-hint">PDF or DOCX, up to 5 MB.</p>}
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="apply-address">Address<span className="req" aria-hidden="true">*</span></label>
        <textarea id="apply-address" className="textarea" rows={3} value={address} onChange={(e) => setAddress(e.target.value)} aria-invalid={Boolean(errors.address)} autoComplete="street-address" />
        {errors.address && <p className="field-error">{errors.address}</p>}
      </div>
      <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
        {submitting ? 'Uploading and analysing your resume…' : 'Submit application'}
      </button>
    </form>
  )
}

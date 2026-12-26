import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest, jsonBody } from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import type { Profile } from '../types'
import { Loading, Notice, PageHeader } from '../components/common/ui'

export function ProfilePage() {
  const { user, role } = useAuth()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ full_name: '', phone: '', address: '', bio: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    apiRequest<{ profile: Profile | null }>('/api/me')
      .then((data) => {
        if (!active) return
        setProfile(data.profile)
        setForm({
          full_name: data.profile?.full_name ?? '',
          phone: data.profile?.phone ?? '',
          address: data.profile?.address ?? '',
          bio: data.profile?.bio ?? '',
        })
      })
      .catch((reason: Error) => active && setNotice({ tone: 'error', text: reason.message }))
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [])

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (form.full_name.trim().length < 2) next.full_name = 'Enter your full name.'
    if (form.phone && form.phone.replace(/\D/g, '').length < 7) next.phone = 'Enter a phone number with at least 7 digits.'
    if (form.bio.length > 500) next.bio = 'Keep your bio under 500 characters.'
    setErrors(next)
    setNotice(null)
    if (Object.keys(next).length) return
    setSaving(true)
    try {
      const data = await apiRequest<{ profile: Profile }>('/api/profile', {
        method: 'PATCH',
        body: jsonBody({ full_name: form.full_name.trim(), phone: form.phone.trim(), address: form.address.trim(), bio: form.bio.trim() }),
      })
      setProfile(data.profile)
      setNotice({ tone: 'success', text: 'Profile saved.' })
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'Profile could not be saved.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="container page" style={{ maxWidth: 880 }}>
      <PageHeader title="Your profile" description="These details pre-fill applications. Your email is managed by your sign-in." />
      {loading && <Loading label="Loading profile" />}
      {!loading && (
        <div className="stack">
          {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
          <section className="card card-pad-lg">
            <div className="row row-between mb-0">
              <div>
                <h2 className="h4" style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem' }}>Account</h2>
                <p className="muted small mb-0">{user?.email}</p>
              </div>
              <span className="badge badge-pending">{role === 'recruiter' ? 'Recruiter' : 'Applicant'}</span>
            </div>
          </section>
          <form className="card card-pad-lg form" onSubmit={save} noValidate>
            <div className="form-grid">
              <div className="field">
                <label className="label" htmlFor="pf-name">Full name<span className="req" aria-hidden="true">*</span></label>
                <input id="pf-name" className="input" value={form.full_name} onChange={(e) => update('full_name', e.target.value)} aria-invalid={Boolean(errors.full_name)} autoComplete="name" />
                {errors.full_name && <p className="field-error">{errors.full_name}</p>}
              </div>
              <div className="field">
                <label className="label" htmlFor="pf-phone">Phone</label>
                <input id="pf-phone" className="input" value={form.phone} onChange={(e) => update('phone', e.target.value)} aria-invalid={Boolean(errors.phone)} autoComplete="tel" />
                {errors.phone && <p className="field-error">{errors.phone}</p>}
              </div>
              <div className="field span-2">
                <label className="label" htmlFor="pf-address">Address</label>
                <textarea id="pf-address" className="textarea" rows={2} value={form.address} onChange={(e) => update('address', e.target.value)} autoComplete="street-address" />
              </div>
              <div className="field span-2">
                <label className="label" htmlFor="pf-bio">Short bio</label>
                <textarea id="pf-bio" className="textarea" rows={4} value={form.bio} onChange={(e) => update('bio', e.target.value)} aria-invalid={Boolean(errors.bio)} />
                {errors.bio ? <p className="field-error">{errors.bio}</p> : <p className="field-hint">{form.bio.length}/500 characters</p>}
              </div>
            </div>
            <div className="row">
              <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
              {profile && <span className="small muted">Changes apply to your next application.</span>}
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

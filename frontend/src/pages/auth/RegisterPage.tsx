import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { Notice } from '../../components/common/ui'
import { isValidEmail } from '../../lib/format'

const PASSWORD_MIN = 8

export function RegisterPage() {
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const pending = useRef(false)

  function validate() {
    const next: Record<string, string> = {}
    if (fullName.trim().length < 2) next.fullName = 'Enter your full name.'
    if (!isValidEmail(email)) next.email = 'Enter a valid email address.'
    if (password.length < PASSWORD_MIN) next.password = `Use at least ${PASSWORD_MIN} characters.`
    if (confirm !== password) next.confirm = 'Passwords do not match.'
    return next
  }

  async function register(event: FormEvent) {
    event.preventDefault()
    if (pending.current) return
    const found = validate()
    setErrors(found)
    setError('')
    setSuccess('')
    if (Object.keys(found).length) return

    pending.current = true
    setSubmitting(true)
    try {
      // Public signup always creates an applicant. The role is never sent from the browser.
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: fullName.trim() } },
      })
      if (signUpError) {
        if (signUpError.status === 429 || signUpError.message.toLowerCase().includes('rate limit')) {
          setError('Too many sign-up attempts. Wait a few minutes and try again.')
        } else {
          setError(signUpError.message)
        }
        return
      }
      if (data.session) {
        navigate('/applicant/dashboard', { replace: true })
        return
      }
      setSuccess('Account created. Check your email and confirm it before signing in.')
    } catch {
      setError('We could not create your account right now. Please try again shortly.')
    } finally {
      pending.current = false
      setSubmitting(false)
    }
  }

  return (
    <div className="container page">
      <div className="auth-wrap">
        <aside className="auth-panel">
          <div>
            <h2>Start with your next role.</h2>
            <p>Create a free applicant account, upload your resume once, and get feedback for every role you apply to.</p>
          </div>
          <ul>
            <li>Match score with strengths and gaps</li>
            <li>Status updates by email when configured</li>
            <li>Private, secure resume storage</li>
          </ul>
          <p className="small">Recruiter accounts are created by SmartHire administrators.</p>
        </aside>
        <section className="card auth-card" aria-labelledby="register-title">
          <h1 id="register-title" className="h3" style={{ fontSize: '2rem' }}>Create your account</h1>
          <p className="muted">Applicant accounts are free.</p>
          {error && <div className="mt-2"><Notice tone="error">{error}</Notice></div>}
          {success && <div className="mt-2"><Notice tone="success">{success}</Notice></div>}
          <form className="form mt-2" onSubmit={register} noValidate aria-busy={submitting}>
            <div className="field">
              <label className="label" htmlFor="reg-name">Full name<span className="req" aria-hidden="true">*</span></label>
              <input id="reg-name" className="input" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} aria-invalid={Boolean(errors.fullName)} />
              {errors.fullName && <p className="field-error">{errors.fullName}</p>}
            </div>
            <div className="field">
              <label className="label" htmlFor="reg-email">Email<span className="req" aria-hidden="true">*</span></label>
              <input id="reg-email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} />
              {errors.email && <p className="field-error">{errors.email}</p>}
            </div>
            <div className="field">
              <label className="label" htmlFor="reg-password">Password<span className="req" aria-hidden="true">*</span></label>
              <input id="reg-password" type="password" className="input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(errors.password)} aria-describedby="reg-password-hint" />
              {errors.password ? <p className="field-error">{errors.password}</p> : <p id="reg-password-hint" className="field-hint">At least {PASSWORD_MIN} characters.</p>}
            </div>
            <div className="field">
              <label className="label" htmlFor="reg-confirm">Confirm password<span className="req" aria-hidden="true">*</span></label>
              <input id="reg-confirm" type="password" className="input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={Boolean(errors.confirm)} />
              {errors.confirm && <p className="field-error">{errors.confirm}</p>}
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>{submitting ? 'Creating account…' : 'Create account'}</button>
          </form>
          <p className="auth-foot">Already registered? <Link to="/login">Sign in</Link></p>
        </section>
      </div>
    </div>
  )
}

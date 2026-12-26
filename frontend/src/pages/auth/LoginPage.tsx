import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../../services/supabase'
import { Notice } from '../../components/common/ui'
import { isValidEmail } from '../../lib/format'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})

  async function resendConfirmation() {
    setError('')
    setInfo('')
    if (!isValidEmail(email)) {
      setFieldErrors({ email: 'Enter the email you registered with.' })
      return
    }
    const { error: resendError } = await supabase.auth.resend({ type: 'signup', email: email.trim() })
    if (resendError) setError(resendError.message)
    else setInfo('Confirmation email sent. Check your inbox and spam folder.')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting) return
    const errors: { email?: string; password?: string } = {}
    if (!isValidEmail(email)) errors.email = 'Enter a valid email address.'
    if (!password) errors.password = 'Enter your password.'
    setFieldErrors(errors)
    setError('')
    setInfo('')
    if (Object.keys(errors).length) return

    setSubmitting(true)
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (signInError) {
        const message = signInError.message.toLowerCase()
        if (signInError.status === 429) setError('Too many sign-in attempts. Wait a few minutes and try again.')
        else if (message.includes('email not confirmed')) setError('Your email is not confirmed yet. Check your inbox or resend the confirmation.')
        else if (message.includes('invalid login credentials')) setError('That email and password do not match our records.')
        else setError(signInError.message)
        return
      }
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .maybeSingle()
      if (profileError || !profile) {
        setError('You are signed in, but your account profile could not be loaded. Contact the administrator.')
        return
      }
      if (from) navigate(from, { replace: true })
      else navigate(profile.role === 'recruiter' ? '/recruiter/dashboard' : '/applicant/dashboard', { replace: true })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="container page">
      <div className="auth-wrap">
        <aside className="auth-panel" aria-hidden="false">
          <div>
            <h2>Welcome back.</h2>
            <p>Pick up where you left off: check application progress, review candidate insights, or update your profile.</p>
          </div>
          <ul>
            <li>Track every application and status change.</li>
            <li>Recruiters see ranked, explainable candidates.</li>
            <li>Your resume stays private.</li>
          </ul>
        </aside>
        <section className="card auth-card" aria-labelledby="login-title">
          <h1 id="login-title" className="h3" style={{ fontSize: '2rem' }}>Sign in</h1>
          <p className="muted">Use the email and password you registered with.</p>
          {error && <div className="mt-2"><Notice tone="error">{error}</Notice></div>}
          {info && <div className="mt-2"><Notice tone="success">{info}</Notice></div>}
          <form className="form mt-2" onSubmit={submit} noValidate>
            <div className="field">
              <label className="label" htmlFor="login-email">Email<span className="req" aria-hidden="true">*</span></label>
              <input id="login-email" type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(fieldErrors.email)} />
              {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
            </div>
            <div className="field">
              <label className="label" htmlFor="login-password">Password<span className="req" aria-hidden="true">*</span></label>
              <input id="login-password" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(fieldErrors.password)} />
              {fieldErrors.password && <p className="field-error">{fieldErrors.password}</p>}
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
          </form>
          <button className="link-button mt-2" type="button" onClick={resendConfirmation}>Resend confirmation email</button>
          <p className="auth-foot">New here? <Link to="/register">Create an applicant account</Link></p>
        </section>
      </div>
    </div>
  )
}

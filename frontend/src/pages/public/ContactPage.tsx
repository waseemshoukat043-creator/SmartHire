import { useState, type FormEvent } from 'react'
import { apiRequest, ApiError, jsonBody } from '../../services/api'
import { Notice } from '../../components/common/ui'
import { isValidEmail } from '../../lib/format'

type Errors = Partial<Record<'name' | 'email' | 'message', string>>

export function ContactPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(null)

  function validate(): Errors {
    const next: Errors = {}
    if (!name.trim()) next.name = 'Enter your name.'
    if (!isValidEmail(email)) next.email = 'Enter a valid email address.'
    if (message.trim().length < 10) next.message = 'Tell us a little more (at least 10 characters).'
    return next
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    setResult(null)
    if (Object.keys(found).length) return
    setSubmitting(true)
    try {
      await apiRequest('/api/contact', { method: 'POST', body: jsonBody({ name, email, message }) })
      setResult({ tone: 'success', text: 'Thanks, your message was sent. We will reply to the email you provided.' })
      setName('')
      setEmail('')
      setMessage('')
    } catch (reason) {
      const configured = reason instanceof ApiError && reason.status !== 503
      setResult({
        tone: configured ? 'error' : 'warning',
        text: reason instanceof Error ? reason.message : 'Your message could not be sent.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="container page">
      <div className="page-header">
        <h1>Contact</h1>
        <p>Questions about the platform, a demo, or onboarding your recruiting team.</p>
      </div>
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <section className="card card-pad-lg">
          <h2 className="h3">Send a message</h2>
          {result && <div className="mt-2"><Notice tone={result.tone}>{result.text}</Notice></div>}
          <form className="form mt-2" onSubmit={submit} noValidate>
            <div className="field">
              <label className="label" htmlFor="contact-name">Name<span className="req" aria-hidden="true">*</span></label>
              <input id="contact-name" className="input" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'contact-name-error' : undefined} autoComplete="name" />
              {errors.name && <p id="contact-name-error" className="field-error">{errors.name}</p>}
            </div>
            <div className="field">
              <label className="label" htmlFor="contact-email">Email<span className="req" aria-hidden="true">*</span></label>
              <input id="contact-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'contact-email-error' : undefined} autoComplete="email" />
              {errors.email && <p id="contact-email-error" className="field-error">{errors.email}</p>}
            </div>
            <div className="field">
              <label className="label" htmlFor="contact-message">Message<span className="req" aria-hidden="true">*</span></label>
              <textarea id="contact-message" className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? 'contact-message-error' : undefined} maxLength={2000} />
              {errors.message && <p id="contact-message-error" className="field-error">{errors.message}</p>}
            </div>
            <button className="btn btn-primary" type="submit" disabled={submitting}>{submitting ? 'Sending…' : 'Send message'}</button>
          </form>
        </section>
        <section className="card card-pad-lg">
          <h2 className="h3">Good to know</h2>
          <ul className="stack" style={{ gap: '0.75rem', paddingLeft: '1.1rem' }}>
            <li>Applicants can create an account from the register page and apply to any open role.</li>
            <li>Recruiter accounts are set up by the SmartHire administrator to keep hiring data protected.</li>
            <li>Messages are delivered by email, so a reply may take one business day.</li>
          </ul>
        </section>
      </div>
    </div>
  )
}

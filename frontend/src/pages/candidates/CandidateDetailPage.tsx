
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiRequest, jsonBody } from '../../services/api'
import type { ApplicationDetail, InterviewQuestion } from '../../types'
import {
  APPLICATION_STATUSES,
  STATUS_LABELS,
  formatDateTime,
  formatDate,
  isApplicationStatus,
  type ApplicationStatus,
} from '../../lib/format'
import { Loading, Notice, ScoreMeter, StatusBadge } from '../../components/common/ui'

const SOURCE_LABELS: Record<string, string> = {
  gemini: 'Google Gemini AI',
  groq: 'Groq AI (fallback)',
  rules: 'Rules-based estimate',
}

export function CandidateDetailPage() {
  const { applicationId } = useParams()

  const [detail, setDetail] = useState<ApplicationDetail | null>(null)
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error' | 'warning'
    text: string
  } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    if (!applicationId) return Promise.resolve()

    return apiRequest<ApplicationDetail>(`/api/applications/${applicationId}`)
      .then((data) => {
        setDetail(data)
        setAnswerDrafts(
          Object.fromEntries(
            (data.interview_answers ?? []).map((answer) => [
              answer.question_id,
              answer.answer ?? '',
            ]),
          ),
        )
        setError('')
      })
      .catch((reason: Error) => setError(reason.message))
  }, [applicationId])

  useEffect(() => {
    void load()
  }, [load])

  async function changeStatus(status: ApplicationStatus) {
    if (!applicationId || !detail || status === detail.application.status) return

    setBusy(true)
    setNotice(null)

    try {
      const response = await apiRequest<{
        email: { sent: boolean; error: string | null }
      }>(
        `/api/applications/${applicationId}/status`,
        { method: 'PATCH', body: jsonBody({ status }) },
      )

      await load()

      if (status === 'shortlisted' || status === 'rejected') {
        setNotice(
          response.email.sent
            ? {
                tone: 'success',
                text: `Status set to ${STATUS_LABELS[status]} and the candidate was notified.`,
              }
            : {
                tone: 'warning',
                text: `Status updated. The candidate was not emailed: ${response.email.error ?? 'email is not configured'}`,
              },
        )
      } else {
        setNotice({
          tone: 'success',
          text: `Status set to ${STATUS_LABELS[status]}.`,
        })
      }
    } catch (reason) {
      setNotice({
        tone: 'error',
        text: reason instanceof Error
          ? reason.message
          : 'Status could not be updated.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function openResume() {
    if (!applicationId) return

    try {
      const result = await apiRequest<{ url: string }>(
        `/api/applications/${applicationId}/resume`,
      )
      window.open(result.url, '_blank', 'noopener,noreferrer')
    } catch (reason) {
      setNotice({
        tone: 'error',
        text: reason instanceof Error
          ? reason.message
          : 'Resume could not be opened.',
      })
    }
  }

  async function saveAnswer(questionId: string) {
    if (!applicationId) return

    const answer = (answerDrafts[questionId] ?? '').trim()

    if (!answer) {
      setNotice({
        tone: 'error',
        text: 'Please write an answer before saving.',
      })
      return
    }

    setBusy(true)
    setNotice(null)

    try {
      await apiRequest(
        `/api/applications/${applicationId}/interview-answers/${questionId}`,
        {
          method: 'PUT',
          body: jsonBody({ answer }),
        },
      )

      await load()

      setNotice({
        tone: 'success',
        text: 'Interview answer saved successfully.',
      })
    } catch (reason) {
      setNotice({
        tone: 'error',
        text: reason instanceof Error
          ? reason.message
          : 'Answer could not be saved.',
      })
    } finally {
      setBusy(false)
    }
  }

  async function submitAllAnswers() {
    if (!applicationId || !detail) return

    const questions = detail.interview_questions ?? []

    const incomplete = questions.some(
      (question) => !(answerDrafts[question.id] ?? '').trim(),
    )

    if (questions.length === 0 || incomplete) {
      setNotice({
        tone: 'error',
        text: 'Please answer every interview question before submitting.',
      })
      return
    }

    setBusy(true)
    setNotice(null)

    try {
      // Save all answers first, so unsaved drafts are not lost.
      for (const question of questions) {
        await apiRequest(
          `/api/applications/${applicationId}/interview-answers/${question.id}`,
          {
            method: 'PUT',
            body: jsonBody({
              answer: (answerDrafts[question.id] ?? '').trim(),
            }),
          },
        )
      }

      await apiRequest(
        `/api/applications/${applicationId}/interview-answers/submit`,
        { method: 'POST' },
      )

      await load()

      setNotice({
        tone: 'success',
        text: 'All interview answers submitted successfully. They are now locked.',
      })
    } catch (reason) {
      await load()

      setNotice({
        tone: 'error',
        text: reason instanceof Error
          ? reason.message
          : 'Answers could not be submitted. Please reload and try again.',
      })
    } finally {
      setBusy(false)
    }
  }

  if (error) {
    return (
      <div className="container page">
        <Notice tone="error" title="Candidate not available">
          {error}
        </Notice>
        <p className="mt-2">
          <Link to="/applicant/applications">Back</Link>
        </p>
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="container page">
        <Loading label="Loading application" />
      </div>
    )
  }

  const {
    application,
    analysis,
    interview_questions: questions,
    interview_answers: answers = [],
    history,
    viewer_role: viewer,
  } = detail

  const isRecruiter = viewer === 'recruiter'
  const extracted = analysis?.extracted_data ?? {}
  const source = extracted.analysis_source ?? ''
  const jobTitle = application.jobs?.title ?? 'Role'

  const technical = questions.filter(
    (question) => question.question_type === 'technical',
  )
  const behavioral = questions.filter(
    (question) => question.question_type === 'behavioral',
  )

  const backLink = isRecruiter
    ? '/recruiter/applications'
    : '/applicant/applications'

  const hasSubmittedAnswers = answers.some(
    (answer) => Boolean(answer.submitted_at),
  )

  const canAnswer =
    !isRecruiter &&
    application.status === 'shortlisted' &&
    !hasSubmittedAnswers

  function renderQuestion(question: InterviewQuestion) {
    const savedAnswer = answers.find(
      (answer) => answer.question_id === question.id,
    )

    return (
      <li key={question.id} className="mb-2">
        <strong>{question.question}</strong>

        {isRecruiter ? (
          <div className="mt-1">
            <p className="small muted mb-0">Candidate's submitted answer</p>
            <div className="insight">
              {savedAnswer?.answer || 'No submitted answer available.'}
            </div>
          </div>
        ) : (
          <div className="stack mt-1">
            <textarea
              className="form-control"
              rows={4}
              maxLength={10000}
              placeholder="Write your answer here..."
              value={answerDrafts[question.id] ?? ''}
              disabled={!canAnswer || busy}
              onChange={(event) =>
                setAnswerDrafts((previous) => ({
                  ...previous,
                  [question.id]: event.target.value,
                }))
              }
            />

            {canAnswer && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={busy || !(answerDrafts[question.id] ?? '').trim()}
                onClick={() => saveAnswer(question.id)}
              >
                Save answer
              </button>
            )}

            {savedAnswer && (
              <p className="small muted mb-0">
                {savedAnswer.submitted_at
                  ? 'Submitted and locked'
                  : 'Answer saved as draft'}
              </p>
            )}
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="container page">
      <p className="small mb-0">
        <Link to={backLink}>
          ← Back to {isRecruiter ? 'applications' : 'my applications'}
        </Link>
      </p>

      <div className="card card-pad-lg mt-2">
        <div className="detail-title">
          <div>
            <h1 style={{ fontSize: 'clamp(1.8rem, 3.4vw, 2.4rem)' }}>
              {isRecruiter
                ? application.full_name || 'Candidate'
                : jobTitle}
            </h1>

            <p className="muted mb-0">
              {isRecruiter
                ? `Applied for ${jobTitle}`
                : `Applied ${formatDate(application.created_at)}`}
              {isRecruiter && ` · ${formatDate(application.created_at)}`}
            </p>
          </div>

          <div
            className="stack"
            style={{ justifyItems: 'end', gap: '0.5rem' }}
          >
            <StatusBadge status={application.status} />
            <div style={{ minWidth: 200 }}>
              <ScoreMeter score={application.match_score} />
            </div>
          </div>
        </div>

        {notice && (
          <div className="mt-2">
            <Notice tone={notice.tone}>{notice.text}</Notice>
          </div>
        )}

        <div className="row mt-2">
          <button
            className="btn btn-outline btn-sm"
            type="button"
            onClick={openResume}
          >
            View resume
          </button>

          {isRecruiter && application.email && (
            <a
              className="btn btn-soft btn-sm"
              href={`mailto:${application.email}`}
            >
              Email candidate
            </a>
          )}
        </div>
      </div>

      <div className="split mt-3">
        <div className="stack">
          <section className="card card-pad-lg" aria-labelledby="analysis-heading">
            <h2 id="analysis-heading" className="h3">
              Resume analysis
            </h2>

            {!analysis ? (
              <p className="muted">
                No analysis is stored for this application yet.
              </p>
            ) : (
              <div className="stack">
                <p className="small muted mb-0">
                  Source: {SOURCE_LABELS[source] ?? 'Analysis'} · Generated{' '}
                  {formatDateTime(analysis.created_at)}
                </p>

                {analysis.feedback && (
                  <p className="insight">{analysis.feedback}</p>
                )}

                <div className="grid grid-2">
                  <div>
                    <h3 className="h4">Strengths</h3>
                    {(analysis.strengths ?? []).length === 0 ? (
                      <p className="muted small">None identified yet.</p>
                    ) : (
                      <div className="chips">
                        {(analysis.strengths ?? []).map((item) => (
                          <span key={item} className="chip chip-good">
                            {item}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="h4">Missing skills</h3>
                    {(analysis.missing_skills ?? []).length === 0 ? (
                      <p className="muted small">
                        No gaps against the requirements.
                      </p>
                    ) : (
                      <div className="chips">
                        {(analysis.missing_skills ?? []).map((item) => (
                          <span key={item} className="chip chip-gap">
                            {item}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="h4">Skills found in the resume</h3>
                  {(extracted.skills ?? []).length === 0 ? (
                    <p className="muted small">
                      No listed skills were detected.
                    </p>
                  ) : (
                    <div className="chips">
                      {(extracted.skills ?? []).map((item) => (
                        <span key={item} className="chip">
                          {item}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-2">
                  <ListBlock
                    title="Education"
                    items={extracted.education}
                  />
                  <ListBlock
                    title="Experience"
                    items={extracted.experience}
                  />
                  <ListBlock
                    title="Projects"
                    items={extracted.projects}
                  />
                  {extracted.years_experience ? (
                    <ListBlock
                      title="Years of experience"
                      items={[
                        `${extracted.years_experience} years mentioned`,
                      ]}
                    />
                  ) : null}
                </div>

                <p className="small muted mb-0">
                  AI suggestions support recruiter judgement. They do not
                  make hiring decisions and can be wrong.
                </p>
              </div>
            )}
          </section>

          <section className="card card-pad-lg" aria-labelledby="questions-heading">
            <h2 id="questions-heading" className="h3">
              Interview questions
            </h2>

            {questions.length === 0 ? (
              <p className="muted">
                {isRecruiter
                  ? 'Shortlisting a candidate generates tailored questions from this resume.'
                  : 'Interview questions appear once the candidate is shortlisted.'}
              </p>
            ) : (
              <div className="stack">
                {!isRecruiter && application.status !== 'shortlisted' && (
                  <Notice tone="warning">
                    Your interview answers will be available after the
                    application is shortlisted.
                  </Notice>
                )}

                {!isRecruiter && hasSubmittedAnswers && (
                  <Notice tone="success">
                    Your interview answers have been submitted and are locked.
                  </Notice>
                )}

                <div>
                  <h3 className="h4">Technical</h3>
                  {technical.length === 0 ? (
                    <p className="muted small">No technical questions.</p>
                  ) : (
                    <ol
                      className="stack"
                      style={{
                        gap: '1rem',
                        paddingLeft: '1.2rem',
                      }}
                    >
                      {technical.map(renderQuestion)}
                    </ol>
                  )}
                </div>

                <div>
                  <h3 className="h4">Behavioural</h3>
                  {behavioral.length === 0 ? (
                    <p className="muted small">No behavioural questions.</p>
                  ) : (
                    <ol
                      className="stack"
                      style={{
                        gap: '1rem',
                        paddingLeft: '1.2rem',
                      }}
                    >
                      {behavioral.map(renderQuestion)}
                    </ol>
                  )}
                </div>

                {canAnswer && (
                  <div className="stack">
                    <p className="small muted">
                      Save individual answers or submit all answers when
                      every question is complete. Submitted answers cannot
                      be edited.
                    </p>

                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={
                        busy ||
                        questions.length === 0 ||
                        questions.some(
                          (question) =>
                            !(answerDrafts[question.id] ?? '').trim(),
                        )
                      }
                      onClick={submitAllAnswers}
                    >
                      Submit all interview answers
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="stack">
          {isRecruiter && (
            <section className="card card-pad" aria-labelledby="actions-heading">
              <h2
                id="actions-heading"
                className="h4"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.35rem',
                }}
              >
                Decision
              </h2>

              <p className="small muted">
                Choose a status. Shortlisting and rejection notify the
                candidate when email is configured.
              </p>

              <div className="stack">
                {APPLICATION_STATUSES.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={`btn btn-sm btn-block ${
                      status === application.status
                        ? 'btn-primary'
                        : 'btn-outline'
                    }`}
                    disabled={busy || status === application.status}
                    aria-pressed={status === application.status}
                    onClick={() =>
                      isApplicationStatus(status) && changeStatus(status)
                    }
                  >
                    {STATUS_LABELS[status]}
                  </button>
                ))}
              </div>
            </section>
          )}

          {isRecruiter && (
            <section className="card card-pad">
              <h2
                className="h4"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.35rem',
                }}
              >
                Contact
              </h2>

              <dl className="kv small">
                <dt>Email</dt>
                <dd style={{ wordBreak: 'break-all' }}>
                  {application.email || '—'}
                </dd>

                <dt>Phone</dt>
                <dd>{application.phone || '—'}</dd>

                <dt>Address</dt>
                <dd>{application.address || '—'}</dd>
              </dl>
            </section>
          )}

          <section className="card card-pad" aria-labelledby="history-heading">
            <h2
              id="history-heading"
              className="h4"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.35rem',
              }}
            >
              History
            </h2>

            {history.length === 0 ? (
              <p className="muted small">
                No status changes yet. The application is{' '}
                {STATUS_LABELS.pending.toLowerCase()}.
              </p>
            ) : (
              <ul className="timeline">
                {history.map((item, index) => (
                  <li key={`${item.status}-${item.created_at}-${index}`}>
                    <strong>
                      {STATUS_LABELS[item.status] ?? item.status}
                    </strong>
                    <div className="small muted">
                      {formatDateTime(item.created_at)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}

function ListBlock({
  title,
  items,
}: {
  title: string
  items?: string[]
}) {
  return (
    <div>
      <h3 className="h4">{title}</h3>

      {!items || items.length === 0 ? (
        <p className="muted small">
          Not detected in the resume.
        </p>
      ) : (
        <ul
          className="stack"
          style={{
            gap: '0.35rem',
            paddingLeft: '1.1rem',
          }}
        >
          {items.map((item, index) => (
            <li key={`${title}-${index}`} className="small">
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

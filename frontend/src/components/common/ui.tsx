import type { ReactNode } from 'react'
import { statusLabel } from '../../lib/format'

type Tone = 'info' | 'success' | 'error' | 'warning'

export function Notice({ tone = 'info', title, children }: { tone?: Tone; title?: string; children?: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card state">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const known = ['pending', 'shortlisted', 'held', 'rejected', 'hired', 'open', 'closed'].includes(status)
  return <span className={`badge ${known ? `badge-${status}` : ''}`}>{statusLabel(status)}</span>
}

export function ScoreMeter({ score }: { score: number | null | undefined }) {
  const value = score === null || score === undefined ? null : Math.max(0, Math.min(100, Math.round(score)))
  return (
    <div className="row" style={{ flexWrap: 'nowrap' }}>
      <span className="score">
        {value ?? '—'}
        {value !== null && <small>/100</small>}
      </span>
      {value !== null && (
        <div className="meter" role="img" aria-label={`Match score ${value} out of 100`}>
          <span style={{ width: `${value}%` }} />
        </div>
      )}
    </div>
  )
}

export function StatCard({ label, value, tone = 'default', hint }: { label: string; value: ReactNode; tone?: 'default' | 'pista' | 'purple'; hint?: string }) {
  const accent = tone === 'default' ? '' : ` stat-accent-${tone}`
  return (
    <div className={`card stat${accent}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {hint && <span className="small muted">{hint}</span>}
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-header row row-between">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  )
}

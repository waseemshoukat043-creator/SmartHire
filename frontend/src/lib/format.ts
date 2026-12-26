export const APPLICATION_STATUSES = ['pending', 'shortlisted', 'held', 'rejected', 'hired'] as const
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  pending: 'Pending review',
  shortlisted: 'Shortlisted',
  held: 'On hold',
  rejected: 'Not moving forward',
  hired: 'Hired',
}

export function isApplicationStatus(value: unknown): value is ApplicationStatus {
  return typeof value === 'string' && (APPLICATION_STATUSES as readonly string[]).includes(value)
}

export function statusLabel(status: string): string {
  return isApplicationStatus(status) ? STATUS_LABELS[status] : status
}

export function formatDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function formatScore(score?: number | null): string {
  return score === null || score === undefined ? '—' : `${Math.round(score)}`
}

export function clampScore(score?: number | null): number {
  if (score === null || score === undefined || Number.isNaN(score)) return 0
  return Math.max(0, Math.min(100, Math.round(score)))
}

export function isValidEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(value.trim())
}

export function splitSkills(value: string): string[] {
  const seen = new Set<string>()
  return value
    .split(',')
    .map((skill) => skill.trim())
    .filter((skill) => {
      const key = skill.toLowerCase()
      if (!skill || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export function errorMessage(reason: unknown, fallback: string): string {
  if (reason instanceof Error && reason.message) return reason.message
  return fallback
}

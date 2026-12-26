import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import type { Role } from '../../types'
import { Loading, Notice } from './ui'

export function ProtectedRoute({ role }: { role?: Role }) {
  const { session, role: currentRole, roleStatus, loading } = useAuth()
  const location = useLocation()

  if (loading || roleStatus === 'loading') return <Loading label="Loading your account" />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (roleStatus === 'missing' || roleStatus === 'error') {
    return (
      <div className="container page">
        <Notice tone="error" title="We could not load your account">
          <p>Sign out and back in. If this keeps happening, contact the SmartHire administrator.</p>
        </Notice>
      </div>
    )
  }
  if (role && currentRole && currentRole !== role) {
    return <Navigate to={`/${currentRole}/dashboard`} replace />
  }
  return <Outlet />
}

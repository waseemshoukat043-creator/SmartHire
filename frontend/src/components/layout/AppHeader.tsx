import { useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

const publicLinks = [
  { to: '/jobs', label: 'Find jobs' },
  { to: '/features', label: 'Features' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
]

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#D9E8C5" />
      <path d="M20 40c0-7 5-11 12-11s12 4 12 11" fill="none" stroke="#30204F" strokeWidth="4" strokeLinecap="round" />
      <circle cx="32" cy="22" r="6" fill="#A78BFA" />
      <circle cx="46" cy="40" r="4" fill="#D6A85F" />
    </svg>
  )
}

export function AppHeader() {
  const { session, role, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  const links = session && role === 'applicant'
    ? [...publicLinks.slice(0, 1), { to: '/applicant/applications', label: 'My applications' }, ...publicLinks.slice(1)]
    : session && role === 'recruiter'
      ? [{ to: '/recruiter/jobs', label: 'Jobs' }, { to: '/recruiter/applications', label: 'Applications' }, ...publicLinks.slice(1)]
      : publicLinks

  async function logout() {
    setOpen(false)
    await signOut()
    navigate('/login')
  }

  return (
    <header className="site-header">
      <div className="container">
        <Link className="brand" to="/" onClick={() => setOpen(false)}>
          <BrandMark />
          SmartHire
        </Link>
        <button
          className="nav-toggle"
          type="button"
          aria-expanded={open}
          aria-controls="site-navigation"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((value) => !value)}
        >
          <span />
        </button>
        <nav id="site-navigation" aria-label="Main" className={`nav-collapse${open ? ' open' : ''}`}>
          <ul className="nav-links">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink className="nav-link" to={link.to} onClick={() => setOpen(false)}>{link.label}</NavLink>
              </li>
            ))}
          </ul>
          <div className="nav-actions">
            {session ? (
              <>
                {role && (
                  <NavLink className="nav-link" to={`/${role}/dashboard`} onClick={() => setOpen(false)}>Dashboard</NavLink>
                )}
                <NavLink className="nav-link" to="/profile" onClick={() => setOpen(false)}>Profile</NavLink>
                <button className="btn btn-light btn-sm" type="button" onClick={logout}>Sign out</button>
              </>
            ) : (
              <>
                <Link className="nav-link" to="/login" state={{ from: location.pathname }} onClick={() => setOpen(false)}>Sign in</Link>
                <Link className="btn btn-accent btn-sm" to="/register" onClick={() => setOpen(false)}>Get started</Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  )
}

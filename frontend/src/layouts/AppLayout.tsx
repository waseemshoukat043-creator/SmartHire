import { Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { AppHeader } from '../components/layout/AppHeader'
import { SiteFooter } from '../components/layout/SiteFooter'

export function AppLayout() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <AppHeader />
      <main id="main-content" className="flex-grow">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  )
}

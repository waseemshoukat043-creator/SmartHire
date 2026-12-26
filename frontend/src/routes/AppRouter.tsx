import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../layouts/AppLayout'
import { ProtectedRoute } from '../components/common/ProtectedRoute'
import { Loading } from '../components/common/ui'
import { HomePage } from '../pages/public/HomePage'
import { FeaturesPage } from '../pages/public/FeaturesPage'
import { AboutPage } from '../pages/public/AboutPage'
import { ContactPage } from '../pages/public/ContactPage'
import { NotFoundPage } from '../pages/public/NotFoundPage'
import { LoginPage } from '../pages/auth/LoginPage'
import { RegisterPage } from '../pages/auth/RegisterPage'
import { JobsPage } from '../pages/jobs/JobsPage'
import { JobDetailPage } from '../pages/jobs/JobDetailPage'
import { ProfilePage } from '../pages/ProfilePage'
import { CandidateDetailPage } from '../pages/candidates/CandidateDetailPage'
import { ApplicantDashboardPage } from '../pages/applicant/ApplicantDashboardPage'
import { ApplicantApplicationsPage } from '../pages/applicant/ApplicantApplicationsPage'
import { RecruiterJobsPage } from '../pages/recruiter/RecruiterJobsPage'
import { RecruiterApplicationsPage } from '../pages/recruiter/RecruiterApplicationsPage'

// Charts are only needed by recruiters, so the dashboard is split into its own chunk.
const RecruiterDashboardPage = lazy(() => import('../pages/recruiter/RecruiterDashboardPage').then((m) => ({ default: m.RecruiterDashboardPage })))

export function AppRouter() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/jobs/:jobId" element={<JobDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/candidates/:applicationId" element={<CandidateDetailPage />} />
        </Route>
        <Route element={<ProtectedRoute role="recruiter" />}>
          <Route path="/recruiter/dashboard" element={<Suspense fallback={<Loading label="Loading dashboard" />}><RecruiterDashboardPage /></Suspense>} />
          <Route path="/recruiter/jobs" element={<RecruiterJobsPage />} />
          <Route path="/recruiter/applications" element={<RecruiterApplicationsPage />} />
        </Route>
        <Route element={<ProtectedRoute role="applicant" />}>
          <Route path="/applicant/dashboard" element={<ApplicantDashboardPage />} />
          <Route path="/applicant/applications" element={<ApplicantApplicationsPage />} />
          <Route path="/applicant/jobs" element={<Navigate to="/jobs" replace />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

import { Link } from 'react-router-dom'
import { BrandMark } from './AppHeader'

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link className="brand" to="/" style={{ color: '#fff' }}>
              <BrandMark />
              SmartHire
            </Link>
            <p className="mt-2" style={{ maxWidth: '40ch' }}>
              Recruitment that keeps people in charge. AI highlights strengths and gaps; recruiters make every decision.
            </p>
          </div>
          <div>
            <h4>Platform</h4>
            <ul className="footer-links">
              <li><Link to="/jobs">Find jobs</Link></li>
              <li><Link to="/features">Features</Link></li>
              <li><Link to="/about">About</Link></li>
            </ul>
          </div>
          <div>
            <h4>Get in touch</h4>
            <ul className="footer-links">
              <li><Link to="/contact">Contact the team</Link></li>
              <li><Link to="/login">Sign in</Link></li>
              <li><Link to="/register">Create an account</Link></li>
            </ul>
          </div>
        </div>
        <div className="footer-base">
          © {new Date().getFullYear()} SmartHire. Recruiter accounts are provisioned by platform administrators.
        </div>
      </div>
    </footer>
  )
}

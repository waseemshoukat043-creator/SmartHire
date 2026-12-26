import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="container page">
      <div className="card state" style={{ padding: '4rem 1.5rem' }}>
        <h1>Page not found</h1>
        <p>The page you are looking for has moved or never existed.</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link className="btn btn-primary" to="/">Back to home</Link>
          <Link className="btn btn-outline" to="/jobs">Browse jobs</Link>
        </div>
      </div>
    </div>
  )
}

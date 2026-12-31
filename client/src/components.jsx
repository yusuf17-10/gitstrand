import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { formatInr, formatWhen } from './format';

export function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="site-shell" data-role={user?.role || 'guest'}>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="GigStrand home">
            <img className="brand-logo" src="/favicon.png" alt="" width="1280" height="1280" /><span className="brand-name">GigStrand</span>
          </Link>
          {user && (
            <nav className="main-nav" aria-label="Main navigation">
              {user.role === 'owner' ? (
                <>
                  <Link className={location.pathname === '/owner/jobs' ? 'active' : ''} to="/owner/jobs">My jobs</Link>
                  <Link className={location.pathname === '/owner/jobs/new' ? 'active' : ''} to="/owner/jobs/new">Post a job</Link>
                </>
              ) : (
                <>
                  <Link className={location.pathname.startsWith('/worker/jobs') ? 'active' : ''} to="/worker/jobs">Nearby shifts</Link>
                  <Link className={location.pathname === '/worker/applications' ? 'active' : ''} to="/worker/applications">My applications</Link>
                </>
              )}
            </nav>
          )}
          <div className="header-actions">
            {user ? (
              <>
                <span className="user-chip"><span className="user-avatar">{user.name?.[0]?.toUpperCase() || 'E'}</span><span><strong>{user.name}</strong><small>{user.role === 'owner' ? (user.hirerType === 'business' ? user.shopName || 'Business owner' : 'Individual hirer') : 'Worker'}</small></span></span>
                <button
                  className="btn btn-ghost btn-small"
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/login');
                  }}
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link className="header-login" to="/login">Log in</Link>
                <Link className="btn btn-small header-join" to="/register">Join us</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className={`app${user ? ' app-auth' : ' app-public'}`}>{children}</main>
      {!user && (
        <footer className="site-footer">
          <Link to="/" className="footer-brand" aria-label="GigStrand home">
            <img className="footer-logo" src="/favicon.png" alt="" width="1280" height="1280" loading="lazy" /><span className="footer-brand-name">GigStrand</span>
          </Link>
          <span>Good work grows close to home.</span>
          <div><Link to="/login">Log in</Link><Link to="/register">Create an account</Link></div>
        </footer>
      )}
    </div>
  );
}

export function Loading() {
  return <p className="status-line">Loading…</p>;
}

export function Empty({ children }) {
  return <div className="card muted">{children}</div>;
}

export function ErrorNote({ message, onRetry }) {
  return (
    <div className="card error-card">
      <p>{message}</p>
      {onRetry && (
        <button className="btn" type="button" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function Banner({ message }) {
  if (!message) return null;
  return (
    <p className="banner" role="alert">
      {message}
    </p>
  );
}

export function Status({ value }) {
  return <span className={`pill pill-${value}`}>{value}</span>;
}

export function ApplicationDocuments({ documents, onDownload, emptyMessage }) {
  if (!documents?.length) {
    return emptyMessage ? <p className="meta application-documents-empty">{emptyMessage}</p> : null;
  }

  return (
    <section className="application-documents" aria-label="Uploaded documents">
      <strong>Uploaded documents</strong>
      <ul>
        {documents.map((document) => (
          <li key={document._id}>
            <button className="document-download" type="button" aria-label={`Download ${document.fileName}`} onClick={() => onDownload(document)}>
              {document.fileName}
            </button>
            <span>{document.sizeBytes < 1024 * 1024
              ? `${Math.max(1, Math.round(document.sizeBytes / 1024))} KB`
              : `${(document.sizeBytes / (1024 * 1024)).toFixed(1)} MB`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MapPin({ lat, lng, label }) {
  if (typeof lat !== 'number' || !Number.isFinite(lat) || typeof lng !== 'number' || !Number.isFinite(lng)) {
    return null;
  }

  const ariaLabel = label ? `Open ${label} location in Maps` : 'Open job location in Maps';

  return (
    <a
      className="map-pin"
      href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
        <path d="M12 22s7-6.2 7-13a7 7 0 1 0-14 0c0 6.8 7 13 7 13Z" />
        <circle cx="12" cy="9" r="2.4" />
      </svg>
      <span>View on map</span>
    </a>
  );
}

export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function JobSummary({ job }) {
  const owner = job.owner;
  const shop = job.shopName || owner?.shopName;
  const shopType = job.shopType || owner?.shopType;
  const hirer = owner?.hirerType === 'business'
    ? [shop, shopType].filter(Boolean).join(' · ')
    : owner?.name ? `Posted by ${owner.name}` : '';
  return (
    <article className="card job-summary">
      <div className="row-between">
        <h1>{job.title}</h1>
        <Status value={job.status} />
      </div>
      {hirer && <p className="shop">{hirer}</p>}
      <p className="pay">{formatInr(job.payAmount)} <span>total, will be paid offline</span></p>
      <p>{job.description}</p>
      <section className="job-requirements" aria-labelledby="requirements-heading">
        <h2 id="requirements-heading">Requirements</h2>
        <p>{job.requirements || 'No special requirements listed.'}</p>
      </section>
      <dl className="facts">
        <div>
          <dt>Starts</dt>
          <dd>{formatWhen(job.startTime)}</dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{job.durationHours} h</dd>
        </div>
        <div>
          <dt>Where:</dt>
          <dd>
            <span className="job-address">{job.address}</span>
            <MapPin lat={job.location?.lat} lng={job.location?.lng} label={job.title} />
          </dd>
        </div>
        {job.distanceKm != null && (
          <div>
            <dt>Distance</dt>
            <dd>{job.distanceKm} km</dd>
          </div>
        )}
      </dl>
    </article>
  );
}

export function useGeolocation() {
  const [loc, setLoc] = useState(null);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(true);

  const request = useCallback(() => {
    setLocating(true);
    setError('');
    if (!navigator.geolocation) {
      setLocating(false);
      setError('This browser does not provide location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        setLoc(null);
        setLocating(false);
        setError('Location permission is denied. Nearby jobs need your location.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, []);

  useEffect(() => {
    request();
  }, [request]);

  return { loc, error, locating, retry: request };
}

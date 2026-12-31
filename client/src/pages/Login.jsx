import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Banner, Field, Layout, Loading } from '../components';
import { cleanPhone } from '../format';
export default function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) {
    return <Layout><Loading /></Layout>;
  }
  if (user) {
    return <Navigate to={user.role === 'owner' ? '/owner/jobs' : '/worker/jobs'} replace />;
  }

  async function onSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const account = await login(phone.trim(), password);
      navigate(account.role === 'owner' ? '/owner/jobs' : '/worker/jobs');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout>
      <div className="auth-layout">
        <section className="auth-story">
          <p className="eyebrow">A GOOD DAY STARTS SOMEWHERE</p>
          <h2>Make your next few hours count.</h2>
          <p>Pick up a local shift, or find a helping hand for a personal task or business.</p>
          <ul className="auth-points">
            <li><span>✓</span> Nearby shifts that fit your day</li>
            <li><span>✓</span> Clear pay before you apply</li>
            <li><span>✓</span> A simple way to stay in the loop</li>
          </ul>
          <div className="auth-story-note"><span>“</span><p>Good work feels even better when it’s close to home.</p></div>
          <div className="auth-story-shape auth-story-shape-one" />
          <div className="auth-story-shape auth-story-shape-two" />
        </section>
        <section className="auth-card">
          <div className="auth-heading">
            <p className="eyebrow">WELCOME BACK</p>
            <h1>Log in</h1>
            <p>Use your phone number and password to continue.</p>
          </div>
          <Banner message={error} />
          <form className="form" onSubmit={onSubmit}>
            <Field label="Phone number">
              <input inputMode="numeric" autoComplete="tel" pattern="\d{10}" placeholder="10-digit phone number" value={phone} onChange={(e) => setPhone(cleanPhone(e.target.value))} required />
            </Field>
            <Field label="Password">
              <input type="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <button className="btn auth-submit" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'} <span aria-hidden="true">→</span></button>
          </form>
          <p className="switch">New to GigStrand? <Link to="/register">Create an account</Link></p>
        </section>
      </div>
    </Layout>
  );
}

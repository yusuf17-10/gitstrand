import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { Banner, Field, Layout, Loading } from '../components';
import { cleanPhone } from '../format';

const RESEND_SECONDS = 60;

export default function Register() {
  const { user, loading, sendOtp, register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [role, setRole] = useState(() => searchParams.get('role') === 'owner' ? 'owner' : 'worker');
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    otp: '',
    password: '',
    shopName: '',
    shopType: '',
  });
  const [hirerType, setHirerType] = useState('individual');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const emailInput = useRef(null);
  const errorBox = useRef(null);

  useEffect(() => {
    if (!resendAt) return undefined;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  // The error sits above the form, which can be off screen on a phone.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: 'center' });
  }, [error]);

  if (loading) return <Layout><Loading /></Layout>;
  if (user) return <Navigate to={user.role === 'owner' ? '/owner/jobs' : '/worker/jobs'} replace />;

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  // A code belongs to one email, so a new email needs a new code.
  function changeEmail(value) {
    setForm((current) => ({ ...current, email: value, otp: '' }));
    setCodeSent(false);
    setEmailError('');
    setResendAt(0);
    setSecondsLeft(0);
  }

  async function onVerifyEmail() {
    if (!emailInput.current.reportValidity()) return;
    setSending(true);
    setEmailError('');
    try {
      await sendOtp(form.email.trim());
      setField('otp', '');
      setCodeSent(true);
      setSecondsLeft(RESEND_SECONDS);
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
    } catch (err) {
      setEmailError(err.message);
    } finally {
      setSending(false);
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (!codeSent) {
      setEmailError('Verify your email before creating an account');
      emailInput.current.focus();
      return;
    }
    setBusy(true);
    setError('');
    const body = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      otp: form.otp,
      password: form.password,
      role,
    };
    if (role === 'owner') {
      body.hirerType = hirerType;
      if (hirerType === 'business') {
        body.shopName = form.shopName.trim();
        if (form.shopType.trim()) body.shopType = form.shopType.trim();
      }
    }
    try {
      const account = await register(body);
      navigate(account.role === 'owner' ? '/owner/jobs' : '/worker/jobs');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  let verifyLabel = 'Verify email';
  if (sending) verifyLabel = 'Sending…';
  else if (secondsLeft > 0) verifyLabel = `Resend in ${secondsLeft}s`;
  else if (codeSent) verifyLabel = 'Resend code';

  return (
    <Layout>
      <div className="auth-layout register-layout">
        <section className="auth-story">
          <p className="eyebrow">GOOD PEOPLE, GOOD WORK</p>
          <h2>Start with one good connection.</h2>
          <p>GigStrand brings nearby workers together with people and businesses that need a hand.</p>
          <ul className="auth-points">
            <li><span>✓</span> Pick the account that suits you</li>
            <li><span>✓</span> Share only the details you need</li>
            <li><span>✓</span> Get started in a few minutes</li>
          </ul>
          <div className="auth-story-note"><p>A little help can make a busy day feel lighter.</p></div>
        </section>
        <section className="auth-card">
          <div className="auth-heading">
            <p className="eyebrow">LET’S GET YOU STARTED</p>
            <h1>Create your account</h1>
            <p>Choose how you’d like to use GigStrand.</p>
          </div>
          <div ref={errorBox}><Banner message={error} /></div>
          <form className="form" onSubmit={onSubmit}>
            <div className="role-pick" data-role={role} aria-label="Account type">
              <label className={role === 'worker' ? 'picked' : ''}>
                <input type="radio" name="role" value="worker" checked={role === 'worker'} onChange={() => setRole('worker')} />
                <span><strong>Find work</strong><small>I’m looking for a shift</small></span>
              </label>
              <label className={role === 'owner' ? 'picked' : ''}>
                <input type="radio" name="role" value="owner" checked={role === 'owner'} onChange={() => setRole('owner')} />
                <span><strong>Hire help</strong><small>For a personal task or a business</small></span>
              </label>
            </div>
            <Field label="Name">
              <input autoComplete="name" placeholder="Your name" value={form.name} onChange={(e) => setField('name', e.target.value)} required />
            </Field>
            <Field label="Phone number">
              <input inputMode="numeric" autoComplete="tel" pattern="\d{10}" placeholder="10-digit phone number" value={form.phone} onChange={(e) => setField('phone', cleanPhone(e.target.value))} required />
            </Field>
            <div className="email-verify">
              <div className="email-row">
                <Field label="Email">
                  <input ref={emailInput} type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" value={form.email} onChange={(e) => changeEmail(e.target.value)} disabled={sending || busy} required />
                </Field>
                <button className="btn btn-ghost" type="button" onClick={onVerifyEmail} disabled={sending || busy || secondsLeft > 0}>{verifyLabel}</button>
              </div>
              {emailError && <p className="field-error" role="alert">{emailError}</p>}
              {codeSent && (
                <>
                  <p className="hint" role="status">Code sent. If you don’t see it, check your spam folder.</p>
                  <Field label="Verification code">
                    <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" title="Enter the 6-digit code" placeholder="6-digit code" value={form.otp} onChange={(e) => setField('otp', e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus required />
                  </Field>
                </>
              )}
            </div>
            <Field label="Password">
              <input type="password" autoComplete="new-password" minLength={6} placeholder="At least 6 characters" value={form.password} onChange={(e) => setField('password', e.target.value)} required />
            </Field>
            {role === 'owner' && (
              <div className="shop-fields">
                <Field label="Who is hiring?">
                  <select value={hirerType} onChange={(e) => setHirerType(e.target.value)}>
                    <option value="individual">I’m hiring as an individual</option>
                    <option value="business">I’m hiring for a shop or business</option>
                  </select>
                </Field>
                {hirerType === 'business' && (
                  <>
                    <Field label="Shop or business name">
                      <input placeholder="Your shop or business name" value={form.shopName} onChange={(e) => setField('shopName', e.target.value)} required />
                    </Field>
                    <Field label="Business type (optional)">
                      <input placeholder="Any type of business" value={form.shopType} onChange={(e) => setField('shopType', e.target.value)} maxLength={80} />
                    </Field>
                  </>
                )}
              </div>
            )}
            <button className="btn auth-submit" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account'} <span aria-hidden="true">→</span></button>
          </form>
          <p className="switch">Already registered? <Link to="/login">Log in</Link></p>
        </section>
      </div>
    </Layout>
  );
}

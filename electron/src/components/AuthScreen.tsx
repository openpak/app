import { mobileCompanion } from '../state/mobileCompanion';
import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Minus, RotateCcw, ShieldCheck, Square, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { platformBridge } from '../platform/bridge';
import { getCountryOptions } from '../utils/countries';
import { OpenPakMark } from './BrandIcons';

type AuthView = 'login' | '2fa' | 'deletion' | 'forgot' | 'register';

function isAtLeast16(birthdayIso: string): boolean {
  const m = birthdayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dob = new Date(year, month - 1, day);
  if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) {
    return false;
  }
  const now = new Date();
  let age = now.getFullYear() - year;
  const beforeBirthday =
    now.getMonth() < month - 1 || (now.getMonth() === month - 1 && now.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age >= 16;
}

export function AuthScreen() {
  const { client, signIn, completeTwoFactor, restoreAndSignIn, t } = useApp();

  const [view, setView] = useState<AuthView>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [persist, setPersist] = useState(true);

  // 2FA state
  const [challenge, setChallenge] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Deletion pending state
  const [eraseAfter, setEraseAfter] = useState<string | undefined>(undefined);

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');

  // Register state
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regHandle, setRegHandle] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regBirthday, setRegBirthday] = useState('');
  const [regCountry, setRegCountry] = useState('');
  const countryOptions = useMemo(() => getCountryOptions(), []);

  const switchView = (next: AuthView) => {
    setView(next);
    setError(null);
    setNotice(null);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError('Enter your email or handle and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await signIn(email.trim(), password, persist);
      if (res.kind === '2fa') {
        setChallenge(res.challenge);
        setTotpCode('');
        setView('2fa');
      } else if (res.kind === 'deletion_pending') {
        setEraseAfter(res.erase_after);
        setView('deletion');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleTwoFactorSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!totpCode.trim()) {
      setError('Enter your 6-digit authenticator code or a recovery code.');
      return;
    }
    setBusy(true);
    try {
      await completeTwoFactor(challenge, totpCode.trim(), persist);
    } catch (err: any) {
      setError(err?.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreAccount = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await restoreAndSignIn(email.trim(), password, persist);
      if (res.kind === '2fa') {
        setChallenge(res.challenge);
        setTotpCode('');
        setView('2fa');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not restore account.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!forgotEmail.trim()) {
      setError('Enter your account email.');
      return;
    }
    setBusy(true);
    try {
      await client.forgotPassword(forgotEmail.trim());
      setNotice('If an account matches that email, a password reset link has been sent.');
    } catch (err: any) {
      setError(err?.message || 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!regDisplayName.trim() || !regHandle.trim() || !regEmail.trim() || !regPassword || !regBirthday) {
      setError('Fill in all required fields.');
      return;
    }
    if (!isAtLeast16(regBirthday)) {
      setError('You must be at least 16 years old to create an OpenPak account.');
      return;
    }
    if (regPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await client.register({
        display_name: regDisplayName.trim(),
        handle: regHandle.trim().replace(/^@/, ''),
        email: regEmail.trim(),
        password: regPassword,
        birthday: regBirthday,
        country: regCountry.trim().toUpperCase() || undefined,
      });
      setEmail(regEmail.trim());
      setPassword('');
      setView('login');
      setNotice('Account created. Check your email to verify, then sign in.');
    } catch (err: any) {
      setError(err?.message || 'Could not create account.');
    } finally {
      setBusy(false);
    }
  };

  const isElectron = platformBridge.isElectron();

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        background: 'var(--bg-base)',
        color: 'var(--text-primary)',
      }}
    >
      {isElectron && (
        <div
          className="app-header"
          style={{ justifyContent: 'flex-end', background: 'transparent', borderBottom: 'none' }}
        >
          <div className="app-win-controls" style={{ borderLeft: 'none' }}>
            <button
              type="button"
              className="app-win-btn"
              onClick={() => void window.openpakDesktop?.windowMinimize()}
              aria-label="Minimize window"
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="app-win-btn"
              onClick={() => void window.openpakDesktop?.windowToggleMaximize()}
              aria-label="Maximize window"
            >
              <Square size={12} />
            </button>
            <button
              type="button"
              className="app-win-btn is-close"
              onClick={() => void window.openpakDesktop?.windowClose()}
              aria-label="Close window"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
        }}
      >
        <div
          className="surface-card"
          style={{
            width: 'min(380px, 100%)',
            padding: 22,
            borderRadius: 'var(--radius-lg)',
            borderColor: 'var(--border-default)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <OpenPakMark size={26} />
            <div>
              <div style={{ fontSize: 15, fontWeight: 650, letterSpacing: '-0.01em' }}>
                {mobileCompanion() ? 'OpenPak Companion' : 'OpenPak Community'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {view === 'login' && 'Sign in to your account'}
                {view === '2fa' && 'Two-factor verification'}
                {view === 'deletion' && 'Account scheduled for deletion'}
                {view === 'forgot' && 'Reset your password'}
                {view === 'register' && 'Create an account'}
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--danger-soft)',
                border: '1px solid rgb(248 113 113 / 28%)',
                color: 'var(--danger)',
                fontSize: 12.5,
              }}
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--teal-soft)',
                border: '1px solid var(--teal-border)',
                color: 'var(--teal)',
                fontSize: 12.5,
              }}
            >
              {notice}
            </div>
          )}

          {view === 'login' && (
            <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Email or handle</span>
                <input
                  type="text"
                  className="input"
                  autoComplete="username"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com or handle"
                  disabled={busy}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Password</span>
                <input
                  type="password"
                  className="input"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  disabled={busy}
                />
              </label>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={persist}
                    onChange={(e) => setPersist(e.target.checked)}
                    disabled={busy}
                  />
                  Keep me signed in
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email.includes('@') ? email : '');
                    switchView('forgot');
                  }}
                  style={{ fontSize: 12, color: 'var(--teal)' }}
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%', padding: '8px 12px' }}>
                {busy ? 'Signing in...' : 'Sign in'}
              </button>

              <div style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)', paddingTop: 4 }}>
                No account yet?{' '}
                <button type="button" onClick={() => switchView('register')} style={{ color: 'var(--teal)', fontWeight: 550 }}>
                  Create account
                </button>
              </div>
            </form>
          )}

          {view === '2fa' && (
            <form onSubmit={handleTwoFactorSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                <ShieldCheck size={16} style={{ color: 'var(--teal)', flexShrink: 0 }} />
                <span>Enter the 6-digit code from your authenticator app or a recovery code.</span>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Verification code</span>
                <input
                  type="text"
                  className="input"
                  autoFocus
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456 or recovery code"
                  disabled={busy}
                />
              </label>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => switchView('login')} disabled={busy}>
                  <ArrowLeft size={14} />
                  Back
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
                  <KeyRound size={14} />
                  {busy ? 'Verifying...' : 'Verify'}
                </button>
              </div>
            </form>
          )}

          {view === 'deletion' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                This account is pending deletion
                {eraseAfter ? ` (scheduled for ${new Date(eraseAfter).toLocaleDateString()})` : ''}.
                Restoring it cancels the deletion request and signs you back in.
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => switchView('login')} disabled={busy}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleRestoreAccount()}
                  disabled={busy}
                  style={{ flex: 1 }}
                >
                  <RotateCcw size={14} />
                  {busy ? 'Restoring...' : 'Restore account'}
                </button>
              </div>
            </div>
          )}

          {view === 'forgot' && (
            <form onSubmit={handleForgotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Account email</span>
                <input
                  type="email"
                  className="input"
                  autoFocus
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={busy}
                />
              </label>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => switchView('login')} disabled={busy}>
                  <ArrowLeft size={14} />
                  Back
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
                  {busy ? 'Sending...' : 'Send reset link'}
                </button>
              </div>
            </form>
          )}

          {view === 'register' && (
            <form onSubmit={handleRegisterSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Display name</span>
                  <input
                    type="text"
                    className="input"
                    autoFocus
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="Player"
                    disabled={busy}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Handle</span>
                  <input
                    type="text"
                    className="input"
                    value={regHandle}
                    onChange={(e) => setRegHandle(e.target.value)}
                    placeholder="handle"
                    disabled={busy}
                  />
                </label>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Email</span>
                <input
                  type="email"
                  className="input"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={busy}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Password</span>
                <input
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  disabled={busy}
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Birthday (16+)</span>
                  <input
                    type="date"
                    className="input"
                    value={regBirthday}
                    onChange={(e) => setRegBirthday(e.target.value)}
                    disabled={busy}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>Country</span>
                  <select
                    className="input"
                    value={regCountry}
                    onChange={(e) => setRegCountry(e.target.value)}
                    disabled={busy}
                  >
                    <option value="">Select country</option>
                    {countryOptions.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                <button type="button" className="btn" onClick={() => switchView('login')} disabled={busy}>
                  <ArrowLeft size={14} />
                  Back
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
                  {busy ? 'Creating...' : 'Create account'}
                </button>
              </div>
            </form>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: 12,
              color: 'var(--text-muted)',
            }}
          >
            <button
              type="button"
              onClick={() => void platformBridge.openExternal('https://openpak.org/privacy')}
              style={{ color: 'var(--text-muted)', textDecoration: 'underline', cursor: 'pointer' }}
            >
              {t('legal.privacy')}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => void platformBridge.openExternal('https://openpak.org/terms')}
              style={{ color: 'var(--text-muted)', textDecoration: 'underline', cursor: 'pointer' }}
            >
              {t('legal.terms')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

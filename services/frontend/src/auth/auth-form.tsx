import { useState, type FormEvent } from 'react';
import { login, register, requestInvitation } from './api';

export type AuthMode = 'signin' | 'signup';

export function AuthForm({ mode, onChangeMode, onLogin }: {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  onLogin: (token: string, email: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [admin, setAdmin] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<'submit' | 'invite' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const signup = mode === 'signup';

  function switchMode(next: AuthMode) {
    setPassword('');
    setShowPassword(false);
    setAdmin(false);
    setError('');
    setNotice('');
    onChangeMode(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const address = email.trim().toLowerCase();
    const code = new FormData(event.currentTarget).get('code');
    setBusy('submit');
    setError('');
    setNotice('');
    try {
      if (signup) {
        await register(address, password, admin && typeof code === 'string' ? code.trim() : undefined);
        switchMode('signin');
        setNotice('Your account is ready. Sign in to continue.');
      } else {
        onLogin(await login(address, password), address);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function sendCode() {
    if (busy) return;
    const input = document.getElementById('email') as HTMLInputElement;
    if (!input.reportValidity()) return;
    setBusy('invite');
    setNotice('');
    setError('');
    try {
      await requestInvitation(email.trim().toLowerCase());
      setNotice('If this address is eligible, Seatline will email an invitation code.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not request a code. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="auth-content" aria-labelledby="auth-title">
      <div className="mode-switch" role="group" aria-label="Choose account action">
        <button type="button" aria-pressed={!signup} disabled={!!busy} onClick={() => switchMode('signin')}>Sign in</button>
        <button type="button" aria-pressed={signup} disabled={!!busy} onClick={() => switchMode('signup')}>Create account</button>
      </div>
      <h2 id="auth-title">{signup ? 'Get on the list.' : 'Welcome back.'}</h2>
      <p className="intro">{signup ? 'Create your Seatline account for live events.' : 'Sign in to your Seatline account.'}</p>
      <form onSubmit={submit} aria-busy={!!busy}>
        <fieldset disabled={!!busy}>
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input autoComplete="email" id="email" name="email" type="email" placeholder="you@example.com" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input autoComplete={signup ? 'new-password' : 'current-password'} id="password" name="password" type={showPassword ? 'text' : 'password'} placeholder={signup ? 'Create a password' : 'Enter your password'} minLength={signup ? 15 : undefined} required aria-describedby={signup ? 'password-hint' : undefined} value={password} onChange={(event) => setPassword(event.target.value)} />
              <button className="show-password" type="button" aria-controls="password" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Hide' : 'Show'}</button>
            </div>
            {signup && <small id="password-hint">Use 15–128 characters.</small>}
          </div>
          {signup && (
            <div className="organizer">
              <label className="check"><input type="checkbox" checked={admin} onChange={(event) => { setAdmin(event.target.checked); setNotice(''); setError(''); }} /> Sign up as an admin</label>
              {admin && (
                <div className="field">
                  <label htmlFor="code">Invitation code</label>
                  <input id="code" name="code" autoComplete="one-time-code" placeholder="Enter the code from your email" maxLength={128} required />
                  <button className="text-button" type="button" onClick={sendCode}>{busy === 'invite' ? 'Requesting…' : 'Email me a code'}</button>
                </div>
              )}
            </div>
          )}
          {error && <p className="message error" role="alert">{error}</p>}
          {notice && <p className="message notice" role="status">{notice}</p>}
          <button className="primary" type="submit">{busy === 'submit' ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <span aria-hidden="true">↗</span></button>
        </fieldset>
      </form>
    </section>
  );
}

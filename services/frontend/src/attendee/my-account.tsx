import { useState, type FormEvent } from 'react';
import { updateAccount } from '../auth/api';
import { useAttendeeRead } from './use-attendee-read';

type Account = { email: string; role: 'attendee' };
type Edit = 'email' | 'password';

export function MyAccount({ token, onEmailChanged }: {
  token: string;
  onEmailChanged: (email: string) => void;
}) {
  const { state, retry } = useAttendeeRead<Account>('/api/auth/me', token);
  const [newEmail, setNewEmail] = useState<string>();

  return (
    <main className="attendee-page" aria-labelledby="account-title">
      <h1 id="account-title">My Account</h1>
      {state.status === 'loading' && <p className="catalog-state" role="status">Loading account…</p>}
      {(state.status === 'error' || state.status === 'missing') && (
        <div className="catalog-state">
          <p role="alert">{state.status === 'error' ? state.message : 'Your account could not be loaded.'}</p>
          <button className="quiet-button" type="button" onClick={retry}>Try again</button>
        </div>
      )}
      {state.status === 'ready' && (
        <div className="account-settings">
          <section className="attendee-panel">
            <h2>Account details</h2>
            <dl className="attendee-facts">
              <div><dt>Sign-in email</dt><dd>{newEmail ?? state.data.email}</dd></div>
              <div><dt>Account type</dt><dd>Attendee</dd></div>
            </dl>
          </section>
          <AccountEditor token={token} email={newEmail ?? state.data.email} onEmailChanged={(email) => {
            setNewEmail(email);
            onEmailChanged(email);
          }} />
        </div>
      )}
    </main>
  );
}

function AccountEditor({ token, email, onEmailChanged }: {
  token: string;
  email: string;
  onEmailChanged: (email: string) => void;
}) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const [status, setStatus] = useState<'saving' | 'idle'>('idle');
  const [feedback, setFeedback] = useState<{ kind: 'notice' | 'error'; text: string } | null>(null);
  const saving = status === 'saving';
  const changingEmail = edit === 'email';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || saving) return;
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');
    if (edit === 'password' && newPassword !== data.get('confirmPassword')) {
      setFeedback({ kind: 'error', text: 'The new passwords do not match.' });
      return;
    }
    setStatus('saving');
    setFeedback(null);
    try {
      const address = await updateAccount(token, changingEmail
        ? { currentPassword, email: String(data.get('email') ?? '') }
        : { currentPassword, newPassword });
      if (changingEmail) onEmailChanged(address);
      setEdit(null);
      setFeedback({
        kind: 'notice',
        text: changingEmail ? 'Email updated. Use the new address next time you sign in.' : 'Password updated.',
      });
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Your account could not be updated.' });
    } finally {
      setStatus('idle');
    }
  }

  function select(next: Edit | null) {
    setFeedback(null);
    setEdit(next);
  }

  return (
    <section className="attendee-panel">
      <h2>{edit ? changingEmail ? 'Change email' : 'Change password' : 'Sign-in settings'}</h2>
      {feedback && <p className={`message ${feedback.kind} account-feedback`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</p>}
      {edit ? (
        <form key={edit} onSubmit={submit} aria-busy={saving}>
          <fieldset disabled={saving}>
            {changingEmail && (
              <div className="field">
                <label htmlFor="account-email">New email address</label>
                <input id="account-email" name="email" type="email" maxLength={254} defaultValue={email} required />
              </div>
            )}
            <div className="field">
              <label htmlFor="current-password">Current password</label>
              <input id="current-password" name="currentPassword" type="password" autoComplete="current-password" required />
            </div>
            {!changingEmail && (
              <>
                <div className="field">
                  <label htmlFor="new-password">New password</label>
                  <input id="new-password" name="newPassword" type="password" autoComplete="new-password" aria-describedby="new-password-hint" required />
                  <small id="new-password-hint">Use 15–128 characters.</small>
                </div>
                <div className="field">
                  <label htmlFor="confirm-password">Confirm new password</label>
                  <input id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" required />
                </div>
              </>
            )}
            <div className="account-actions">
              <button className="primary" type="submit">{saving ? 'Saving…' : changingEmail ? 'Save email' : 'Save password'}</button>
              <button className="quiet-button" type="button" onClick={() => select(null)}>Back</button>
            </div>
          </fieldset>
        </form>
      ) : (
        <div className="account-actions">
          <button className="quiet-button" type="button" onClick={() => select('email')}>Change email</button>
          <button className="quiet-button" type="button" onClick={() => select('password')}>Change password</button>
        </div>
      )}
    </section>
  );
}

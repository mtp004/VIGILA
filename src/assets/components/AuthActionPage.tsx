import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { applyActionCode, checkActionCode, confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { auth } from '../../firebase';
import { isStrongPassword, PASSWORD_ERROR, PASSWORD_MIN_LENGTH } from '../auth/passwordRules';
import PasswordChecklist from './PasswordChecklist';

// Where Firebase's account emails link to (set as the action URL in Firebase Auth templates):
// password reset, email verification, and undoing an email change.
type Status = 'checking' | 'resetForm' | 'done' | 'error';

const INVALID_LINK = 'This link is invalid or has expired. Request a new one from the sign-in page.';

const AuthActionPage = () => {
  const [params] = useSearchParams();
  const mode = params.get('mode');
  const code = params.get('oobCode') ?? '';

  const [status, setStatus] = useState<Status>('checking');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const finish = (text: string) => { setMessage(text); setStatus('done'); };
    const fail = (text = INVALID_LINK) => { setMessage(text); setStatus('error'); };
    if (!code) return fail();

    if (mode === 'resetPassword') {
      verifyPasswordResetCode(auth, code)
        .then((address) => { setEmail(address); setStatus('resetForm'); })
        .catch(() => fail());
    } else if (mode === 'verifyEmail') {
      applyActionCode(auth, code)
        .then(() => finish('Your email is verified. You can now sign in.'))
        .catch(() => fail());
    } else if (mode === 'recoverEmail') {
      checkActionCode(auth, code)
        .then(async (info) => {
          await applyActionCode(auth, code);
          finish(`Your account email was changed back to ${info.data.email}. If you didn't change it, reset your password from the sign-in page.`);
        })
        .catch(() => fail());
    } else {
      fail('This link is not recognized.');
    }
  }, [mode, code]);

  const handleReset = async () => {
    setError('');
    if (!isStrongPassword(password)) {
      setError(PASSWORD_ERROR);
      return;
    }
    setSaving(true);
    try {
      await confirmPasswordReset(auth, code, password);
      setMessage('Your password was changed. You can now sign in with your new password.');
      setStatus('done');
    } catch (err: any) {
      if (err.code === 'auth/password-does-not-meet-requirements') setError(PASSWORD_ERROR);
      else if (err.code === 'auth/expired-action-code' || err.code === 'auth/invalid-action-code') {
        setMessage(INVALID_LINK);
        setStatus('error');
      } else setError(err.message);
    }
    setSaving(false);
  };

  return (
    <div className="d-flex justify-content-center align-items-center min-vh-100 w-100">
      <div className="shadow p-5 rounded bg-white" style={{ width: '100%', maxWidth: '450px' }}>
        <div className="text-center mb-3">
          <img src="/vigila.svg" alt="VIGILA" height={60} />
          <p className="m-2">{mode === 'resetPassword' ? 'Choose a new password' : 'Account'}</p>
        </div>

        {status === 'checking' && <p className="text-muted text-center mb-0">Checking your link...</p>}

        {status === 'resetForm' && (
          <form onSubmit={(e) => { e.preventDefault(); handleReset(); }}>
            {error && (
              <div className="alert alert-danger py-2" role="alert"><small>{error}</small></div>
            )}
            {/* Password managers need the email in the form to know which account to update */}
            <div className="mb-3">
              <label htmlFor="email" className="form-label">Email</label>
              <input type="email" className="form-control-plaintext py-0" id="email" name="email" value={email} readOnly autoComplete="username" />
            </div>
            <div className="mb-4">
              <label htmlFor="new-password" className="form-label">New password</label>
              <input
                type="password"
                className="form-control"
                id="new-password"
                name="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={PASSWORD_MIN_LENGTH}
                autoComplete="new-password"
                placeholder="Enter a new password"
              />
              <PasswordChecklist password={password} />
            </div>
            <div className="d-grid">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving && <span className="spinner-border spinner-border-sm me-2" role="status" />}
                {saving ? 'Saving...' : 'Save password'}
              </button>
            </div>
          </form>
        )}

        {(status === 'done' || status === 'error') && (
          <>
            <div className={`alert ${status === 'done' ? 'alert-success' : 'alert-danger'} py-2`} role="status">
              <small>{message}</small>
            </div>
            <div className="d-grid">
              <Link to="/login" className="btn btn-primary">Go to sign in</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default AuthActionPage;

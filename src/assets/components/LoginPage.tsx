import { useState, useEffect } from 'react';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, sendPasswordResetEmail } from 'firebase/auth';
import { sendEmailVerification } from "firebase/auth";
import { auth } from '../../firebase';
import { EMAIL_UNVERIFIED_MESSAGE } from '../auth/sessionExpiry';
import 'bootstrap-icons/font/bootstrap-icons.css';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';

type LoginState = {message?: string } | null

// Firebase enforces 12+ characters with a number; it can't require "any letter", so that part is checked here
const PASSWORD_RULES = [
  { label: 'At least 12 characters', test: (p: string) => p.length >= 12 },
  { label: 'A letter and a number', test: (p: string) => /[A-Za-z]/.test(p) && /\d/.test(p) },
];
const isStrongPassword = (p: string) => PASSWORD_RULES.every((r) => r.test(p));
const PASSWORD_ERROR = 'Password needs at least 12 characters, with a letter and a number.';

const LoginPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const state = location.state as LoginState;
  const destination: string = `/${searchParams.get("redirect") ?? "dashboard"}`;
  const message = state?.message ?? null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(message ?? '');
  const [info, setInfo] = useState('');
  const [checkingAuth, setCheckingAuth] = useState(true);
  // redirect if logged in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user?.emailVerified && !message) {
        navigate(destination, { replace: true });
      }
      setCheckingAuth(false);
    });
    return () => unsubscribe();
  }, [navigate, destination, message]);


  const handleSubmit = async () => {
    setLoading(true);
    setError('');
    setInfo('');
    try {
        if (isLogin) {
            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            if (!userCredential.user.emailVerified) {
                await auth.signOut();
                setError(EMAIL_UNVERIFIED_MESSAGE);
            } else {
              navigate(destination, { replace: true });
            }
        } else {
            if (!isStrongPassword(password)) {
                setError(PASSWORD_ERROR);
                setLoading(false);
                return;
            }
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            auth.signOut();
            await sendEmailVerification(userCredential.user);
            setIsLogin(true);
            setError(EMAIL_UNVERIFIED_MESSAGE);
        }
    } catch (err: any) {
        setError(err.code === 'auth/password-does-not-meet-requirements' ? PASSWORD_ERROR : err.message);
    }
    setLoading(false);
  };

  // Firebase emails a link to its own page for choosing a new password
  const handleForgotPassword = async () => {
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Enter your email above, then click "Forgot password?" again.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim(), { url: `${window.location.origin}/login` });
      // Same message whether or not the account exists, so it can't be used to look up emails
      setInfo(`If an account exists for ${email.trim()}, we sent a password reset link. (Note: email might be sent to your SPAM folder)`);
    } catch (err: any) {
      setError(err.code === 'auth/invalid-email' ? 'That email address is not valid.' : err.message);
    }
    setLoading(false);
  };

  const handleGoogle = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      navigate(destination, { replace: true });
    } catch (err: any) {
      if (err.code !== 'auth/popup-closed-by-user') setError(err.message);
    }
    setLoading(false);
  };

  if (checkingAuth) {
    return (
      <div className="d-flex justify-content-center align-items-center">
        <p className="text-muted">Checking authentication...</p>
      </div>
    );
  }

  return (
    <div className="d-flex justify-content-center align-items-center min-vh-100 w-100">
      <div className="shadow p-5 rounded bg-white" style={{ width: '100%', maxWidth: '450px' }}>
        
        {/* Header */}
        <div className="text-center">
          <img src="/vigila.svg" alt="VIGILA" height={60} />
          <p className="m-2">
            {isLogin ? 'Sign in or create account' : 'Create your account'}
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="alert alert-danger py-2" role="alert">
            <small>{error}</small>
          </div>
        )}

        {info && (
          <div className="alert alert-success py-2" role="status">
            <small>{info}</small>
          </div>
        )}

        {/* Form */}
        <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
          {/* Email */}
          <div className="mb-3">
            <label htmlFor="email" className="form-label">Email</label>
            <input
              type="email"
              className="form-control"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="Enter your email"
            />
          </div>

          {/* Password */}
          <div className="mb-4">
            <div className="d-flex justify-content-between align-items-baseline">
              <label htmlFor="password" className="form-label">Password</label>
              {isLogin && (
                <button type="button" className="btn btn-link p-0 text-decoration-none small" disabled={loading} onClick={handleForgotPassword} style={{ fontSize: 14 }}>
                  Forgot password?
                </button>
              )}
            </div>
            <input
              type="password"
              className="form-control"
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={isLogin ? 6 : 12}
              autoComplete={isLogin ? "current-password" : "new-password"}
              placeholder="Enter your password"
            />
            {!isLogin && (
              <ul className="list-unstyled form-text mb-0 mt-1">
                {PASSWORD_RULES.map((rule) => {
                  const met = rule.test(password);
                  return (
                    <li key={rule.label} className={met ? 'text-success' : 'text-danger'}>
                      <i className={`bi ${met ? 'bi-check-circle-fill' : 'bi-x-circle'} me-1`} />
                      {rule.label}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Submit Button */}
          <div className="d-grid mb-3">
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
            >
              {loading && (
                <span className="spinner-border spinner-border-sm me-2" role="status" />
              )}
              {loading ? 'Please wait...' : (isLogin ? 'Sign In' : 'Create Account')}
            </button>
          </div>
        </form>

        {/* Google */}
        <div className="d-grid mb-3">
          <button type="button" className="btn btn-outline-secondary" disabled={loading} onClick={handleGoogle}>
            <svg className="me-2" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ verticalAlign: '-3px' }}>
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            Continue with Google
          </button>
        </div>

        {/* Divider */}
        <hr />

        {/* Toggle */}
        <div className="text-center">
          <span className="text-muted me-2">
            {isLogin ? "Don't have an account?" : 'Already have an account?'}
          </span>
          <button
            type="button"
            className="btn btn-link p-0 text-decoration-none"
            onClick={() => {
              setIsLogin(!isLogin);
              setError('');
              setInfo('');
            }}
          >
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;

import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, LogIn } from 'lucide-react';
import { AuthStatusBanner } from '../components/auth/AuthStatusBanner';
import { CreatorBloomLogo } from '../components/brand/CreatorBloomLogo';
import { useAuth } from '../context/AuthContext';
import './AuthPages.css';

interface LocationState {
  from?: string;
}

export const LoginPage: React.FC = () => {
  const { user, authStatus, isAuthenticating, login, startGoogleOAuth } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = (location.state as LocationState | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to={redirectTarget} replace />;
  }

  const supabaseReady = Boolean(authStatus?.supabase_configured);
  const googleReady = Boolean(authStatus?.google_oauth_enabled);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    try {
      await login(email, password);
      navigate(redirectTarget, { replace: true });
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    try {
      await startGoogleOAuth();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
    }
  };

  return (
    <div className="cb-container cb-auth-shell">
      <section className="cb-auth-card" aria-labelledby="login-heading">
        <div className="cb-auth-header">
          <CreatorBloomLogo size="sm" />
          <h1 id="login-heading" className="cb-auth-title">
            Welcome back
          </h1>
          <p className="cb-auth-subtitle">
            Sign in to access your Creator Bloom dashboard and profile settings.
          </p>
        </div>

        <AuthStatusBanner authStatus={authStatus} />

        {errorMessage && (
          <div className="cb-alert cb-alert-error" role="alert" style={{ marginTop: '14px' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{errorMessage}</span>
          </div>
        )}

        <form className="cb-auth-form" onSubmit={handleSubmit} noValidate>
          <div className="cb-field">
            <label htmlFor="login-email" className="cb-field-label">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              className="cb-input"
              placeholder="you@brand.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isAuthenticating}
              required
            />
          </div>

          <div className="cb-field">
            <div className="cb-auth-row-between">
              <label htmlFor="login-password" className="cb-field-label">
                Password
              </label>
              <Link to="/forgot-password" className="cb-auth-link">
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              className="cb-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isAuthenticating}
              required
            />
          </div>

          <button
            type="submit"
            className="cb-btn cb-btn-primary"
            disabled={isAuthenticating || !supabaseReady}
          >
            {isAuthenticating ? (
              <>
                <Loader2 size={17} className="cb-spin" />
                Signing in…
              </>
            ) : (
              <>
                <LogIn size={17} />
                Sign In
              </>
            )}
          </button>
        </form>

        <div className="cb-auth-divider">or</div>

        <button
          type="button"
          className="cb-btn cb-btn-secondary cb-oauth-btn"
          onClick={handleGoogleLogin}
          disabled={isAuthenticating || !googleReady}
        >
          Continue with Google
          <ArrowRight size={16} />
        </button>
        {!googleReady && (
          <p className="cb-oauth-note">
            Google OAuth awaits provider credentials in Supabase Auth and{' '}
            <code>SUPABASE_GOOGLE_OAUTH_ENABLED=true</code>.
          </p>
        )}

        <p className="cb-auth-footer">
          New to Creator Bloom?{' '}
          <Link to="/signup" className="cb-auth-link">
            Create an account
          </Link>
        </p>
      </section>
    </div>
  );
};

import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, UserPlus } from 'lucide-react';
import { AuthStatusBanner } from '../components/auth/AuthStatusBanner';
import { CreatorBloomLogo } from '../components/brand/CreatorBloomLogo';
import { useAuth } from '../context/AuthContext';
import './AuthPages.css';

export const SignupPage: React.FC = () => {
  const { user, authStatus, isAuthenticating, signup, startGoogleOAuth } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const supabaseReady = Boolean(authStatus?.supabase_configured);
  const googleReady = Boolean(authStatus?.google_oauth_enabled);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setConfirmationMessage(null);

    if (!fullName.trim()) {
      setErrorMessage('Please enter your name.');
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setErrorMessage(
        'Password must be at least 8 characters and include at least one letter and one number.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    try {
      const result = await signup(email, password, fullName);
      if (result.requires_email_confirmation) {
        setConfirmationMessage(result.message);
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create account.');
    }
  };

  const handleGoogleSignup = async () => {
    setErrorMessage(null);
    try {
      await startGoogleOAuth();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start Google sign-in.');
    }
  };

  return (
    <div className="cb-container cb-auth-shell">
      <section className="cb-auth-card" aria-labelledby="signup-heading">
        <div className="cb-auth-header">
          <CreatorBloomLogo size="sm" />
          <h1 id="signup-heading" className="cb-auth-title">
            Create your studio account
          </h1>
          <p className="cb-auth-subtitle">
            Set up your private workspace across any product category.
          </p>
        </div>

        <AuthStatusBanner authStatus={authStatus} />

        {errorMessage && (
          <div className="cb-alert cb-alert-error" role="alert" style={{ marginTop: '14px' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{errorMessage}</span>
          </div>
        )}

        {confirmationMessage && (
          <div className="cb-alert cb-alert-success" role="status" style={{ marginTop: '14px' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{confirmationMessage}</span>
          </div>
        )}

        <form className="cb-auth-form" onSubmit={handleSubmit} noValidate>
          <div className="cb-field">
            <label htmlFor="signup-name" className="cb-field-label">
              Full name
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              className="cb-input"
              placeholder="Maya Lin"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isAuthenticating}
              required
            />
          </div>

          <div className="cb-field">
            <label htmlFor="signup-email" className="cb-field-label">
              Email address
            </label>
            <input
              id="signup-email"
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
            <label htmlFor="signup-password" className="cb-field-label">
              Password
            </label>
            <input
              id="signup-password"
              type="password"
              autoComplete="new-password"
              className="cb-input"
              placeholder="At least 8 chars with a letter & number"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isAuthenticating}
              required
            />
          </div>

          <div className="cb-field">
            <label htmlFor="signup-confirm" className="cb-field-label">
              Confirm password
            </label>
            <input
              id="signup-confirm"
              type="password"
              autoComplete="new-password"
              className="cb-input"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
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
                Creating account…
              </>
            ) : (
              <>
                <UserPlus size={17} />
                Create Account
              </>
            )}
          </button>
        </form>

        <div className="cb-auth-divider">or</div>

        <button
          type="button"
          className="cb-btn cb-btn-secondary cb-oauth-btn"
          onClick={handleGoogleSignup}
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
          Already have an account?{' '}
          <Link to="/login" className="cb-auth-link">
            Sign in
          </Link>
        </p>
      </section>
    </div>
  );
};

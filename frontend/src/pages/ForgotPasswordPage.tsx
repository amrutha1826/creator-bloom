import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { AuthStatusBanner } from '../components/auth/AuthStatusBanner';
import { CreatorBloomLogo } from '../components/brand/CreatorBloomLogo';
import { useAuth } from '../context/AuthContext';
import './AuthPages.css';

export const ForgotPasswordPage: React.FC = () => {
  const { authStatus, isAuthenticating, requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const supabaseReady = Boolean(authStatus?.supabase_configured);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    try {
      const msg = await requestPasswordReset(email);
      setSuccessMessage(msg);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to send password reset email.');
    }
  };

  return (
    <div className="cb-container cb-auth-shell">
      <section className="cb-auth-card" aria-labelledby="forgot-heading">
        <div className="cb-auth-header">
          <CreatorBloomLogo size="sm" />
          <h1 id="forgot-heading" className="cb-auth-title">
            Reset your password
          </h1>
          <p className="cb-auth-subtitle">
            Enter your account email and we will send you a password recovery link.
          </p>
        </div>

        <AuthStatusBanner authStatus={authStatus} />

        {errorMessage && (
          <div className="cb-alert cb-alert-error" role="alert" style={{ marginTop: '14px' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="cb-alert cb-alert-success" role="status" style={{ marginTop: '14px' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{successMessage}</span>
          </div>
        )}

        <form className="cb-auth-form" onSubmit={handleSubmit} noValidate>
          <div className="cb-field">
            <label htmlFor="reset-email" className="cb-field-label">
              Account email
            </label>
            <input
              id="reset-email"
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

          <button
            type="submit"
            className="cb-btn cb-btn-primary"
            disabled={isAuthenticating || !supabaseReady}
          >
            {isAuthenticating ? (
              <>
                <Loader2 size={17} className="cb-spin" />
                Sending link…
              </>
            ) : (
              <>
                <Mail size={17} />
                Send Reset Link
              </>
            )}
          </button>
        </form>

        <p className="cb-auth-footer">
          Remembered your password?{' '}
          <Link to="/login" className="cb-auth-link">
            Back to sign in
          </Link>
        </p>
      </section>
    </div>
  );
};

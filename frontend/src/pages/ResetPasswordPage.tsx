import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { CreatorBloomLogo } from '../components/brand/CreatorBloomLogo';
import { useAuth } from '../context/AuthContext';
import { supabaseClient } from '../lib/supabaseClient';
import './AuthPages.css';

export const ResetPasswordPage: React.FC = () => {
  const { accessToken, isAuthenticating, updatePassword } = useAuth();
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function resolveRecoveryToken() {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const queryParams = new URLSearchParams(window.location.search);

      const urlError =
        hashParams.get('error_description') ||
        hashParams.get('error') ||
        queryParams.get('error_description') ||
        queryParams.get('error');
      if (urlError && active) {
        setErrorMessage(urlError);
        return;
      }

      const hashToken = hashParams.get('access_token');
      if (hashToken) {
        if (active) setRecoveryToken(hashToken);
        return;
      }

      if (supabaseClient) {
        const code = queryParams.get('code');
        if (code) {
          const { data, error } = await supabaseClient.auth.exchangeCodeForSession(code);
          if (error && active) {
            setErrorMessage(error.message);
            return;
          }
          if (data.session?.access_token && active) {
            setRecoveryToken(data.session.access_token);
            return;
          }
        }

        const { data } = await supabaseClient.auth.getSession();
        if (data.session?.access_token && active) {
          setRecoveryToken(data.session.access_token);
        }
      }
    }

    resolveRecoveryToken();

    return () => {
      active = false;
    };
  }, []);

  const effectiveToken = recoveryToken ?? accessToken;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setErrorMessage(
        'Password must be at least 8 characters and include at least one letter and one number.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    try {
      const msg = await updatePassword(newPassword, effectiveToken ?? undefined);
      setSuccessMessage(msg);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  return (
    <div className="cb-container cb-auth-shell">
      <section className="cb-auth-card" aria-labelledby="update-pw-heading">
        <div className="cb-auth-header">
          <CreatorBloomLogo size="sm" />
          <h1 id="update-pw-heading" className="cb-auth-title">
            Set a new password
          </h1>
          <p className="cb-auth-subtitle">
            Choose a strong password for your Creator Bloom account.
          </p>
        </div>

        {!effectiveToken && (
          <div className="cb-alert cb-alert-warn" role="status">
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              Open this page from a valid password recovery email link or while signed in to update
              your password.
            </span>
          </div>
        )}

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
            <label htmlFor="new-password" className="cb-field-label">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              className="cb-input"
              placeholder="At least 8 chars with a letter & number"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={isAuthenticating || !effectiveToken}
              required
            />
          </div>

          <div className="cb-field">
            <label htmlFor="confirm-new-password" className="cb-field-label">
              Confirm new password
            </label>
            <input
              id="confirm-new-password"
              type="password"
              autoComplete="new-password"
              className="cb-input"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isAuthenticating || !effectiveToken}
              required
            />
          </div>

          <button
            type="submit"
            className="cb-btn cb-btn-primary"
            disabled={isAuthenticating || !effectiveToken}
          >
            {isAuthenticating ? (
              <>
                <Loader2 size={17} className="cb-spin" />
                Updating password…
              </>
            ) : (
              <>
                <KeyRound size={17} />
                Update Password
              </>
            )}
          </button>
        </form>

        <p className="cb-auth-footer">
          <Link to="/login" className="cb-auth-link">
            Return to sign in
          </Link>
        </p>
      </section>
    </div>
  );
};

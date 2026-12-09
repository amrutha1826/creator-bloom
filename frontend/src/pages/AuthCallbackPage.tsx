import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { CreatorBloomLogo } from '../components/brand/CreatorBloomLogo';
import { useAuth } from '../context/AuthContext';
import { supabaseClient } from '../lib/supabaseClient';
import './AuthPages.css';

export const AuthCallbackPage: React.FC = () => {
  const { syncExternalSession } = useAuth();
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function handleCallback() {
      try {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const queryParams = new URLSearchParams(window.location.search);

        const urlError =
          hashParams.get('error_description') ||
          hashParams.get('error') ||
          queryParams.get('error_description') ||
          queryParams.get('error');
        if (urlError) {
          throw new Error(urlError);
        }

        const hashToken = hashParams.get('access_token');
        const hashRefresh = hashParams.get('refresh_token');
        const rawExpiresIn = hashParams.get('expires_in');
        const expiresIn = rawExpiresIn ? Number.parseInt(rawExpiresIn, 10) : null;
        const type = hashParams.get('type') || queryParams.get('type');

        if (hashToken) {
          await syncExternalSession(
            hashToken,
            hashRefresh,
            Number.isFinite(expiresIn) ? expiresIn : null,
          );
          if (!active) return;
          navigate(type === 'recovery' ? '/reset-password' : '/dashboard', { replace: true });
          return;
        }

        if (supabaseClient) {
          // Await detectSessionInUrl initialization first so PKCE codes or hash tokens
          // already processed by supabase-js are not exchanged twice.
          const { data: existingData, error: sessionError } =
            await supabaseClient.auth.getSession();
          if (sessionError) {
            throw new Error(sessionError.message);
          }
          if (existingData.session?.access_token) {
            await syncExternalSession(
              existingData.session.access_token,
              existingData.session.refresh_token ?? null,
              existingData.session.expires_in,
            );
            if (!active) return;
            navigate(type === 'recovery' ? '/reset-password' : '/dashboard', { replace: true });
            return;
          }

          const code = queryParams.get('code');
          if (code) {
            const { data, error } = await supabaseClient.auth.exchangeCodeForSession(code);
            if (error) {
              throw new Error(error.message);
            }
            if (data.session?.access_token) {
              await syncExternalSession(
                data.session.access_token,
                data.session.refresh_token ?? null,
                data.session.expires_in,
              );
              if (!active) return;
              navigate(type === 'recovery' ? '/reset-password' : '/dashboard', { replace: true });
              return;
            }
          }

          const tokenHash = queryParams.get('token_hash');
          if (tokenHash && type) {
            const { data, error } = await supabaseClient.auth.verifyOtp({
              token_hash: tokenHash,
              type: type as 'signup' | 'recovery' | 'invite' | 'magiclink' | 'email_change' | 'email',
            });
            if (error) {
              throw new Error(error.message);
            }
            if (data.session?.access_token) {
              await syncExternalSession(
                data.session.access_token,
                data.session.refresh_token ?? null,
                data.session.expires_in,
              );
              if (!active) return;
              navigate(type === 'recovery' ? '/reset-password' : '/dashboard', { replace: true });
              return;
            }
          }
        }

        throw new Error(
          'No authentication session was found in the callback URL. Please try signing in again.',
        );
      } catch (err: unknown) {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Authentication callback failed.');
        }
      }
    }

    handleCallback();

    return () => {
      active = false;
    };
  }, [navigate, syncExternalSession]);

  return (
    <div className="cb-container cb-auth-shell">
      <section className="cb-auth-card">
        <div className="cb-auth-header">
          <CreatorBloomLogo size="sm" />
          <h1 className="cb-auth-title">Completing sign-in</h1>
        </div>

        {errorMessage ? (
          <>
            <div className="cb-alert cb-alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{errorMessage}</span>
            </div>
            <p className="cb-auth-footer">
              <Link to="/login" className="cb-auth-link">
                Return to sign in
              </Link>
            </p>
          </>
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              paddingBlock: '18px',
              color: 'var(--cb-text-secondary)',
            }}
          >
            <Loader2 size={18} className="cb-spin" />
            <span>Verifying your account session…</span>
          </div>
        )}
      </section>
    </div>
  );
};

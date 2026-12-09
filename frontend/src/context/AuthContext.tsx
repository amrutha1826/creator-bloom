import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { supabaseClient } from '../lib/supabaseClient';
import {
  AuthenticatedUser,
  AuthSessionResponse,
  AuthStatusResponse,
  fetchAuthStatus,
  fetchCurrentUser,
  fetchGoogleOAuthUrl,
  loginWithEmail,
  logoutSession,
  refreshSessionToken,
  requestPasswordResetEmail,
  signUpWithEmail,
  updateAccountPassword,
} from '../services/authService';

const SESSION_STORAGE_KEY = 'creator_bloom_session';

interface StoredSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number | null;
}

interface AuthContextValue {
  user: AuthenticatedUser | null;
  accessToken: string | null;
  authStatus: AuthStatusResponse | null;
  isInitializing: boolean;
  isAuthenticating: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, fullName: string) => Promise<AuthSessionResponse>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  updatePassword: (newPassword: string, overrideToken?: string) => Promise<string>;
  startGoogleOAuth: () => Promise<void>;
  syncExternalSession: (
    accessToken: string,
    refreshToken: string | null,
    expiresIn?: number | null,
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed.accessToken || typeof parsed.accessToken !== 'string') {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : null,
    };
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors in restricted browsing contexts
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const persistSession = useCallback(
    (token: string, refreshToken: string | null, expiresIn?: number | null) => {
      const expiresAt = expiresIn ? Date.now() + expiresIn * 1000 : null;
      writeStoredSession({ accessToken: token, refreshToken, expiresAt });
      setAccessToken(token);
    },
    [],
  );

  const clearSession = useCallback(async () => {
    writeStoredSession(null);
    setAccessToken(null);
    setUser(null);
    if (supabaseClient) {
      await supabaseClient.auth.signOut().catch(() => undefined);
    }
  }, []);

  // Verify stored session or Supabase client session on startup
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function initialize() {
      try {
        const status = await fetchAuthStatus(controller.signal).catch(() => null);
        if (!active) return;
        setAuthStatus(status);

        if (!status?.supabase_configured) {
          writeStoredSession(null);
          return;
        }

        const stored = readStoredSession();
        if (stored) {
          const isNearExpiry =
            stored.expiresAt !== null && stored.expiresAt - Date.now() < 60_000;

          if (!isNearExpiry) {
            try {
              const verifiedUser = await fetchCurrentUser(stored.accessToken);
              if (!active) return;
              setUser(verifiedUser);
              setAccessToken(stored.accessToken);
              return;
            } catch {
              // Fall through to refresh attempt
            }
          }

          if (stored.refreshToken) {
            try {
              const refreshed = await refreshSessionToken(stored.refreshToken);
              if (!active) return;
              if (refreshed.access_token && refreshed.user) {
                persistSession(
                  refreshed.access_token,
                  refreshed.refresh_token ?? stored.refreshToken,
                  refreshed.expires_in,
                );
                setUser(refreshed.user);
                return;
              }
            } catch {
              // Refresh failed; clear stale session
            }
          }
          writeStoredSession(null);
        }

        if (supabaseClient) {
          const { data } = await supabaseClient.auth.getSession();
          const sbSession = data.session;
          if (sbSession?.access_token && active) {
            try {
              const verifiedUser = await fetchCurrentUser(sbSession.access_token);
              if (!active) return;
              persistSession(
                sbSession.access_token,
                sbSession.refresh_token ?? null,
                sbSession.expires_in,
              );
              setUser(verifiedUser);
            } catch {
              writeStoredSession(null);
            }
          }
        }
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
      controller.abort();
    };
  }, [persistSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      setIsAuthenticating(true);
      try {
        const session = await loginWithEmail({ email: email.trim(), password });
        if (!session.access_token || !session.user) {
          throw new Error('Login did not return an active session.');
        }
        persistSession(session.access_token, session.refresh_token, session.expires_in);
        setUser(session.user);
      } finally {
        setIsAuthenticating(false);
      }
    },
    [persistSession],
  );

  const signup = useCallback(
    async (email: string, password: string, fullName: string) => {
      setIsAuthenticating(true);
      try {
        const emailRedirectTo = `${window.location.origin}/auth/callback`;
        const session = await signUpWithEmail({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          email_redirect_to: emailRedirectTo,
        });
        if (session.access_token && session.user) {
          persistSession(session.access_token, session.refresh_token, session.expires_in);
          setUser(session.user);
        }
        return session;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [persistSession],
  );

  const logout = useCallback(async () => {
    setIsAuthenticating(true);
    try {
      if (accessToken) {
        await logoutSession(accessToken).catch(() => undefined);
      }
      await clearSession();
    } finally {
      setIsAuthenticating(false);
    }
  }, [accessToken, clearSession]);

  const requestPasswordReset = useCallback(async (email: string) => {
    setIsAuthenticating(true);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      const res = await requestPasswordResetEmail(email.trim(), redirectTo);
      return res.message;
    } finally {
      setIsAuthenticating(false);
    }
  }, []);

  const updatePassword = useCallback(
    async (newPassword: string, overrideToken?: string) => {
      const tokenToUse = overrideToken ?? accessToken;
      if (!tokenToUse) {
        throw new Error('A valid recovery or active session token is required.');
      }
      setIsAuthenticating(true);
      try {
        const res = await updateAccountPassword(tokenToUse, newPassword);
        return res.message;
      } finally {
        setIsAuthenticating(false);
      }
    },
    [accessToken],
  );

  const startGoogleOAuth = useCallback(async () => {
    setIsAuthenticating(true);
    try {
      const callbackUrl = `${window.location.origin}/auth/callback`;
      if (supabaseClient && authStatus?.google_oauth_enabled) {
        const { error } = await supabaseClient.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: callbackUrl },
        });
        if (error) {
          throw new Error(error.message);
        }
        return;
      }

      const res = await fetchGoogleOAuthUrl(callbackUrl);
      window.location.assign(res.url);
    } finally {
      setIsAuthenticating(false);
    }
  }, [authStatus?.google_oauth_enabled]);

  const syncExternalSession = useCallback(
    async (token: string, refreshToken: string | null, expiresIn?: number | null) => {
      const verifiedUser = await fetchCurrentUser(token);
      persistSession(token, refreshToken, expiresIn);
      setUser(verifiedUser);
    },
    [persistSession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      authStatus,
      isInitializing,
      isAuthenticating,
      login,
      signup,
      logout,
      requestPasswordReset,
      updatePassword,
      startGoogleOAuth,
      syncExternalSession,
    }),
    [
      user,
      accessToken,
      authStatus,
      isInitializing,
      isAuthenticating,
      login,
      signup,
      logout,
      requestPasswordReset,
      updatePassword,
      startGoogleOAuth,
      syncExternalSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

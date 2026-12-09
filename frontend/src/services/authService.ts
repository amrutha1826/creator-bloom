import { apiRequest } from './apiClient';

export interface AuthStatusResponse {
  supabase_configured: boolean;
  google_oauth_enabled: boolean;
  setup_hint: string | null;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
}

export interface AuthSessionResponse {
  access_token: string | null;
  refresh_token: string | null;
  token_type: string;
  expires_in: number | null;
  requires_email_confirmation: boolean;
  message: string;
  user: AuthenticatedUser | null;
}

export interface MessageResponse {
  message: string;
}

export interface OAuthUrlResponse {
  provider: string;
  url: string;
}

export function fetchAuthStatus(signal?: AbortSignal): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/v1/auth/status', { signal });
}

export function signUpWithEmail(payload: {
  email: string;
  password: string;
  full_name: string;
  email_redirect_to?: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/v1/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithEmail(payload: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function refreshSessionToken(refreshToken: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

export function logoutSession(accessToken: string): Promise<MessageResponse> {
  return apiRequest<MessageResponse>('/api/v1/auth/logout', {
    method: 'POST',
    accessToken,
  });
}

export function requestPasswordResetEmail(
  email: string,
  redirectTo?: string,
): Promise<MessageResponse> {
  return apiRequest<MessageResponse>('/api/v1/auth/password-reset', {
    method: 'POST',
    body: JSON.stringify({ email, redirect_to: redirectTo }),
  });
}

export function updateAccountPassword(
  accessToken: string,
  newPassword: string,
): Promise<MessageResponse> {
  return apiRequest<MessageResponse>('/api/v1/auth/password-update', {
    method: 'POST',
    accessToken,
    body: JSON.stringify({ new_password: newPassword }),
  });
}

export function fetchCurrentUser(accessToken: string): Promise<AuthenticatedUser> {
  return apiRequest<AuthenticatedUser>('/api/v1/auth/me', {
    accessToken,
  });
}

export function fetchGoogleOAuthUrl(redirectTo: string): Promise<OAuthUrlResponse> {
  const params = new URLSearchParams({ redirect_to: redirectTo });
  return apiRequest<OAuthUrlResponse>(`/api/v1/auth/oauth/google?${params.toString()}`);
}

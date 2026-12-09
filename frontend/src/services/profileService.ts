import { apiRequest } from './apiClient';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  brand_name: string;
  primary_category: string;
  preferred_language: string;
  bio: string;
  avatar_url: string | null;
  role: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface ProfileUpdatePayload {
  full_name?: string;
  brand_name?: string;
  primary_category?: string;
  preferred_language?: string;
  bio?: string;
}

export function fetchMyProfile(accessToken: string): Promise<UserProfile> {
  return apiRequest<UserProfile>('/api/v1/profiles/me', { accessToken });
}

export function updateMyProfile(
  accessToken: string,
  payload: ProfileUpdatePayload,
): Promise<UserProfile> {
  return apiRequest<UserProfile>('/api/v1/profiles/me', {
    method: 'PATCH',
    accessToken,
    body: JSON.stringify(payload),
  });
}

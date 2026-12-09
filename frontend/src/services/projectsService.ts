import { apiRequest } from './apiClient';
import { ReferenceImageAnalysis } from './studioService';

export interface ProjectRecord {
  id: string;
  user_id: string;
  title: string;
  product_name: string;
  product_category: string;
  brand_name: string;
  target_audience: string;
  preferred_language: string;
  reference_image_path: string | null;
  reference_analysis: ReferenceImageAnalysis | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ProjectCreatePayload {
  title: string;
  product_name: string;
  product_category: string;
  brand_name?: string;
  target_audience?: string;
  preferred_language?: string;
}

export interface ProjectUpdatePayload {
  title?: string;
  product_name?: string;
  product_category?: string;
  brand_name?: string;
  target_audience?: string;
  preferred_language?: string;
}

export interface SignedImageUrlResponse {
  storage_path: string;
  signed_url: string;
  expires_in: number;
}

export function listProjects(accessToken: string, category?: string): Promise<ProjectRecord[]> {
  const query = new URLSearchParams();
  if (category && category.trim()) {
    query.set('category', category.trim());
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiRequest<ProjectRecord[]>(`/api/v1/projects${suffix}`, { accessToken });
}

export function createProject(
  accessToken: string,
  payload: ProjectCreatePayload,
): Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>('/api/v1/projects', {
    method: 'POST',
    accessToken,
    body: JSON.stringify(payload),
  });
}

export function updateProject(
  accessToken: string,
  projectId: string,
  payload: ProjectUpdatePayload,
): Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>(`/api/v1/projects/${projectId}`, {
    method: 'PATCH',
    accessToken,
    body: JSON.stringify(payload),
  });
}

export function deleteProject(accessToken: string, projectId: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/api/v1/projects/${projectId}`, {
    method: 'DELETE',
    accessToken,
  });
}

export function getProjectReferenceImageUrl(
  accessToken: string,
  projectId: string,
): Promise<SignedImageUrlResponse> {
  return apiRequest<SignedImageUrlResponse>(`/api/v1/projects/${projectId}/reference-image-url`, {
    accessToken,
  });
}

export function deleteProjectReferenceImage(
  accessToken: string,
  projectId: string,
): Promise<ProjectRecord> {
  return apiRequest<ProjectRecord>(`/api/v1/projects/${projectId}/reference-image`, {
    method: 'DELETE',
    accessToken,
  });
}

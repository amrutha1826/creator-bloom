import { apiRequest } from './apiClient';
import { PromptGenerationRecord } from './studioService';

export interface PromptHistoryFilters {
  project_id?: string;
  product_category?: string;
  favorites_only?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface PromptUpdatePayload {
  title?: string;
  is_favorite?: boolean;
  project_id?: string | null;
  clear_project?: boolean;
}

export function listPromptGenerations(
  accessToken: string,
  filters: PromptHistoryFilters = {},
  signal?: AbortSignal,
): Promise<PromptGenerationRecord[]> {
  const params = new URLSearchParams();
  if (filters.project_id) params.set('project_id', filters.project_id);
  if (filters.product_category) params.set('product_category', filters.product_category);
  if (filters.favorites_only) params.set('favorites_only', 'true');
  if (filters.search && filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  if (filters.offset !== undefined) params.set('offset', String(filters.offset));

  const suffix = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<PromptGenerationRecord[]>(`/api/v1/prompts${suffix}`, { accessToken, signal });
}

export function updatePromptGeneration(
  accessToken: string,
  generationId: string,
  payload: PromptUpdatePayload,
): Promise<PromptGenerationRecord> {
  return apiRequest<PromptGenerationRecord>(`/api/v1/prompts/${generationId}`, {
    method: 'PATCH',
    accessToken,
    body: JSON.stringify(payload),
  });
}

export function deletePromptGeneration(
  accessToken: string,
  generationId: string,
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/api/v1/prompts/${generationId}`, {
    method: 'DELETE',
    accessToken,
  });
}

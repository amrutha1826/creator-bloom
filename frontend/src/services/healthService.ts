import { apiRequest } from './apiClient';

export interface HealthStatusResponse {
  status: string;
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  integrations: {
    supabase: string;
    ai_provider: string;
  };
}

export function fetchBackendHealth(signal?: AbortSignal): Promise<HealthStatusResponse> {
  return apiRequest<HealthStatusResponse>('/api/v1/health', { signal });
}

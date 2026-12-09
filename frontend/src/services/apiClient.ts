const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

/**
 * Resolve the API base URL.
 * In local development, leaving VITE_API_BASE_URL empty routes requests through
 * Vite's `/api` proxy to the FastAPI backend.
 */
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface ApiRequestOptions extends RequestInit {
  accessToken?: string;
}

export function extractErrorDetail(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.detail === 'string' && record.detail.trim()) {
      return record.detail;
    }
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const first = record.detail[0] as Record<string, unknown> | undefined;
      if (first && typeof first.msg === 'string') {
        return first.msg;
      }
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message;
    }
  }
  return `Request failed with status ${status}`;
}

export async function apiRequest<T>(path: string, init?: ApiRequestOptions): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;
  const { accessToken, ...fetchInit } = init ?? {};
  const isFormData = typeof FormData !== 'undefined' && fetchInit.body instanceof FormData;

  const response = await fetch(url, {
    ...fetchInit,
    headers: {
      Accept: 'application/json',
      ...(fetchInit.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...fetchInit.headers,
    },
  });

  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}`;
    try {
      const body: unknown = await response.json();
      errorMessage = extractErrorDetail(body, response.status);
    } catch {
      // Keep default status message when body is non-JSON
    }
    throw new ApiError(errorMessage, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function uploadFormDataWithProgress<T>(
  path: string,
  formData: FormData,
  accessToken: string,
  onProgress?: (percent: number) => void,
): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  // Fallback for test environments without XMLHttpRequest upload events
  if (typeof XMLHttpRequest === 'undefined') {
    onProgress?.(50);
    return apiRequest<T>(path, { method: 'POST', body: formData, accessToken }).then((res) => {
      onProgress?.(100);
      return res;
    });
  }

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = 135_000;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 95));
        onProgress?.(pct);
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error while uploading reference image.', 0));
    };

    xhr.ontimeout = () => {
      reject(
        new ApiError(
          'Reference image upload or visual analysis timed out. Please retry shortly.',
          504,
        ),
      );
    };

    xhr.onabort = () => {
      reject(new ApiError('Reference image upload was cancelled.', 0));
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(parsed as T);
        return;
      }

      reject(new ApiError(extractErrorDetail(parsed, xhr.status), xhr.status));
    };

    xhr.send(formData);
  });
}

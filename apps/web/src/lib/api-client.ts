import type { ApiErrorBody, AuthSession } from '@wa-crm/shared-types';
import { useAuthStore } from './auth-store';

const RAW_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
export const API_BASE_URL = RAW_BASE.endsWith('/api/v1') ? RAW_BASE : `${RAW_BASE}/api/v1`;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Array<{ field?: string; message: string }>;
  readonly requestId?: string;

  constructor(error: {
    status: number;
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
    requestId?: string;
  }) {
    super(error.message);
    this.name = 'ApiError';
    this.status = error.status;
    this.code = error.code;
    this.details = error.details;
    this.requestId = error.requestId;
  }
}

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  query?: Record<string, QueryValue | QueryValue[]>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  skipAuth?: boolean;
  skipRefresh?: boolean;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.split('; ').find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function getCsrfToken(): string | null {
  return readCookie('wa_csrf');
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(
    path.startsWith('http') ? path : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`,
  );
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item === undefined || item === null || item === '') continue;
          url.searchParams.append(key, String(item));
        }
      } else {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

function authHeaders(includeAuth: boolean): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (!includeAuth) return headers;

  const { accessToken, activeTenantId } = useAuthStore.getState();
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (activeTenantId) headers['X-Tenant-Id'] = activeTenantId;

  const csrf = getCsrfToken();
  if (csrf) headers['X-CSRF-Token'] = csrf;
  return headers;
}

async function parseError(response: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> | null = null;
  try {
    body = (await response.json()) as Partial<ApiErrorBody>;
  } catch {
    body = null;
  }

  return new ApiError({
    status: response.status,
    code: body?.code ?? `HTTP_${response.status}`,
    message:
      body?.message ??
      (response.status === 401
        ? 'Your session has expired. Please sign in again.'
        : 'Something went wrong. Please try again.'),
    details: body?.details,
    requestId: body?.requestId,
  });
}

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Restores the session from the HttpOnly refresh cookie and rotates the CSRF
 * token. Kept outside `request` so a failed refresh can never recurse.
 */
export function refreshSession(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const csrf = getCsrfToken();
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      };
      if (csrf) headers['X-CSRF-Token'] = csrf;

      const response = await fetch(buildUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers,
      });

      if (!response.ok) {
        useAuthStore.getState().clearSession();
        return null;
      }

      const session = (await response.json()) as AuthSession;
      useAuthStore.getState().setSession(session);
      return session.accessToken || null;
    } catch {
      useAuthStore.getState().clearSession();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

interface InternalRequest extends RequestOptions {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  responseType?: 'json' | 'blob' | 'text';
}

async function request<T>(path: string, options: InternalRequest, retried = false): Promise<T> {
  const headers: Record<string, string> = {
    ...authHeaders(!options.skipAuth),
    ...options.headers,
  };

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method,
      credentials: 'include',
      headers,
      body,
      signal: options.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the server. Check your connection and try again.',
    });
  }

  if (response.status === 401 && !options.skipAuth && !options.skipRefresh && !retried) {
    const token = await refreshSession();
    if (token) return request<T>(path, options, true);
    throw await parseError(response);
  }

  if (!response.ok) {
    const error = await parseError(response);
    if (response.status === 401 && !options.skipAuth) {
      useAuthStore.getState().clearSession();
    }
    throw error;
  }

  if (response.status === 204) return undefined as T;

  if (options.responseType === 'blob') {
    return (await response.blob()) as T;
  }
  if (options.responseType === 'text') {
    return (await response.text()) as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    const text = await response.text();
    return (text || undefined) as T;
  }

  return (await response.json()) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'GET' }),

  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),

  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PATCH', body }),

  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),

  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'DELETE' }),

  upload: <T>(path: string, formData: FormData, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', formData }),

  download: (path: string, options?: RequestOptions) =>
    request<Blob>(path, { ...options, method: 'GET', responseType: 'blob' }),

  refresh: refreshSession,
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !error.details) return {};
  const result: Record<string, string> = {};
  for (const detail of error.details) {
    if (detail.field) result[detail.field] = detail.message;
  }
  return result;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

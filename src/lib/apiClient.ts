/**
 * Typed REST client for /api/v1 modular monolith endpoints.
 * Keeps Bearer token strictly in memory (never stored in localStorage/sessionStorage).
 */

let memoryAccessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiAccessToken(token: string | null) {
  memoryAccessToken = token;
}

export function getApiAccessToken(): string | null {
  return memoryAccessToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    tokenOverride?: string;
    signal?: AbortSignal;
  }
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const token = options?.tokenOverride || memoryAccessToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: options?.method || 'GET',
      headers,
      credentials: 'include',
      cache: 'no-store',
      signal: options?.signal,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      throw new ApiError(
        'You appear to be offline. Showing saved workspace data until your connection returns.',
        0,
        'NETWORK_OFFLINE'
      );
    }
    throw err;
  }

  let data: unknown = {};
  const contentType = res.headers?.get('content-type') || '';
  if (!contentType || contentType.includes('application/json')) {
    data = await res.json().catch(() => ({}));
  } else {
    const text = await res.text().catch(() => '');
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { error: text || `Request failed (${res.status})` };
    }
  }

  if (!res.ok) {
    if (
      res.status === 401 &&
      unauthorizedHandler &&
      !path.startsWith('/auth/')
    ) {
      unauthorizedHandler();
    }
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      error?: string;
      code?: string;
    };
    throw new ApiError(
      errObj.error || `Request failed (${res.status})`,
      res.status,
      errObj.code
    );
  }
  return data as T;
}

export function formatPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '—';
  const rupees = Math.round(paise) / 100;
  const abs = Math.abs(rupees);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${rupees < 0 ? '-' : ''}₹${formatted}`;
}

export function paiseToInputRupees(paise: number): number {
  return Math.round(paise) / 100;
}

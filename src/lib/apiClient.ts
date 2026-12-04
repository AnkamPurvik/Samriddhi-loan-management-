/**
 * Typed REST client for /api/v1 modular monolith endpoints.
 * Keeps Bearer token strictly in memory (never stored in localStorage/sessionStorage).
 */

let memoryAccessToken: string | null = null;

export function setApiAccessToken(token: string | null) {
  memoryAccessToken = token;
}

export function getApiAccessToken(): string | null {
  return memoryAccessToken;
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
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (err) {
    if (err instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      throw new ApiError(
        'You appear to be offline. Showing saved workspace data until your connection returns.',
        0,
        'NETWORK_OFFLINE'
      );
    }
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Request failed (${res.status})`,
      res.status,
      (data as { code?: string }).code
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

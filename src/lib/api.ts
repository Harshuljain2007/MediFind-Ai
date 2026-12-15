// Authentication token is held strictly in JS memory (never localStorage/sessionStorage)
let authToken: string | null = null;
let customApiBase: string = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setApiBaseUrl(url: string): void {
  customApiBase = url.trim().replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  return customApiBase;
}

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (!customApiBase) return path;
  return `${customApiBase}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(buildApiUrl(url), { ...options, headers });
  const contentType = res.headers.get('content-type') || '';

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const errData = (await res.json()) as { error?: string };
      if (errData.error) message = errData.error;
    }
    throw new Error(message);
  }

  if (contentType.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }

  if (!contentType.includes('application/json')) {
    throw new Error('Backend API server is not connected at this URL.');
  }

  return (await res.json()) as T;
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  if (currency === 'INR') {
    return `₹${amount.toFixed(2)}`;
  }
  return `${currency} ${amount.toFixed(2)}`;
}

export function formatTimestamp(isoString: string): string {
  const normalized = isoString.endsWith('Z') || isoString.includes('T') ? isoString : `${isoString}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoString;

  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 14) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function availabilityLabel(status: string): {
  text: string;
  textColor: string;
  surfaceColor: string;
} {
  if (status === 'available') {
    return {
      text: 'In Stock',
      textColor: 'text-emerald-800',
      surfaceColor: 'bg-emerald-50 border-emerald-200',
    };
  }
  if (status === 'low_stock') {
    return {
      text: 'Low Stock',
      textColor: 'text-amber-800',
      surfaceColor: 'bg-amber-50 border-amber-200',
    };
  }
  return {
    text: 'Out of Stock',
    textColor: 'text-red-800',
    surfaceColor: 'bg-red-50 border-red-200',
  };
}

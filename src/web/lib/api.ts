export class ApiError extends Error {
  constructor(public status: number, message: string, public data: any = {}) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || (opts.body || opts.form ? 'POST' : 'GET'), credentials: 'same-origin', headers: {} };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); (init.headers as any)['Content-Type'] = 'application/json'; }
  let res: Response;
  try { res = await fetch('/api' + path, init); }
  catch { throw new ApiError(0, 'You appear to be offline. Check your connection and try again.'); }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth') && path !== '/me') window.dispatchEvent(new CustomEvent('unauthorized'));
    throw new ApiError(res.status, data.error || `Request failed (${res.status}).`, data);
  }
  return data as T;
}

import i18n from '@/i18n';

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number, public details?: any) { super(message); }
  /** Message in the visitor's language. */
  get text() {
    const key = `err.${this.code}`;
    return i18n.exists(key) ? i18n.t(key, this.details ?? {}) : this.message;
  }
}
export const errText = (e: unknown): string => String(e instanceof ApiError ? e.text : i18n.t('err.INTERNAL'));

type Opts = { method?: string; body?: unknown; form?: FormData; timeout?: number };
async function once<T>(path: string, { method = 'GET', body, form, timeout = 15_000 }: Opts): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${path}`, {
      method, credentials: 'same-origin', signal: AbortSignal.timeout(timeout),
      headers: { 'x-nextdrop': '1', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch { throw new ApiError('NETWORK', 'No connection', 0); }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(data?.error?.code ?? (r.status >= 500 ? 'INTERNAL' : 'VALIDATION'), data?.error?.message ?? 'Error', r.status, data?.error?.details);
  return data as T;
}
/** Reads are retried with a short back-off: venues have poor reception. Writes never are. */
export async function get<T = any>(path: string, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await once<T>(path, { timeout: 10_000 }); } catch (e) {
      if (i >= tries || !(e instanceof ApiError) || (e.status !== 0 && e.status < 502)) throw e;
      await new Promise((r) => setTimeout(r, 600 * 2 ** i));
    }
  }
}
export const send = <T = any>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown) => once<T>(path, { method, body: body ?? {} });
export const post = <T = any>(path: string, body?: unknown) => send<T>('POST', path, body);
export const uploadFile = <T = any>(path: string, file: File) => { const form = new FormData(); form.append('file', file); return once<T>(path, { method: 'POST', form, timeout: 60_000 }); };
export async function download(path: string) {
  const r = await fetch(`/api${path}`, { credentials: 'same-origin' }).catch(() => { throw new ApiError('NETWORK', 'No connection', 0); });
  if (!r.ok) { const d = await r.json().catch(() => null); throw new ApiError(d?.error?.code ?? 'INTERNAL', d?.error?.message ?? 'Error', r.status); }
  const name = /filename="?([^";]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'nextdrop';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob());
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/** crypto.randomUUID needs HTTPS; phones on the local network use plain HTTP. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

import { diagnostic } from '../pwa/diagnostics.ts';
import { safeReturnPath } from '../pwa/policy.ts';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function takeReturnPath(storage: StorageLike): string | null {
  try { const raw = storage.getItem('redirectTarget'); storage.removeItem('redirectTarget'); return safeReturnPath(raw); }
  catch { return null; }
}
export function reserveRedirect(storage: StorageLike, reason: string, now: number): boolean {
  const key = 'dabao:auth:redirect-budget';
  try {
    const previous = JSON.parse(storage.getItem(key) || '[]');
    if (!Array.isArray(previous)) return false;
    const rows = previous.filter((v: unknown) => typeof v === 'number' && now - v < 10_000 && v <= now);
    if (rows.length >= 4) { diagnostic('redirect-blocked', 'auth-v1', 'circuit-open'); return false; }
    if (!['auth-required', 'already-signed-in', 'permission-denied', 'not-found'].includes(reason)) return false;
    storage.setItem(key, JSON.stringify([...rows, now])); return true;
  } catch { return false; }
}

let paused = false;
const subscribers = new Set<() => void>();
export const authTransportPaused = () => paused;
export const subscribeAuthTransport = (fn: () => void) => { subscribers.add(fn); return () => { subscribers.delete(fn); }; };
function setPaused(value: boolean) { paused = value; subscribers.forEach(fn => fn()); }
export const resumeAuthTransport = () => { failures = []; setPaused(false); };
let failures: number[] = [];
// SDK still owns JWT validation, session locking, token rotation and refresh.
// The transport only limits repeated failing Auth requests; it never grants access.
export function createAuthSafeFetch(baseURL: string, network: typeof fetch = fetch): typeof fetch {
  const authOrigin = new URL(baseURL).origin;
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const authRequest = url.origin === authOrigin && /^\/auth\/v1\/(token|user)$/.test(url.pathname);
    const transient = () => new Response(JSON.stringify({ message: '驗證連線暫停，請手動重試', code: 'auth_transport_paused' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Retry-After': '60' } });
    if (authRequest && paused) return transient();
    let response: Response;
    const originalSignal = init?.signal || (input instanceof Request ? input.signal : undefined);
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (originalSignal?.aborted) controller.abort();
    else originalSignal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 15_000);
    try {
      response = await network(input, { ...init, signal: controller.signal });
    } catch (error) {
      if (originalSignal?.aborted) throw error; // Intentional navigation/cancellation is not an authentication failure.
      if (!authRequest) throw error;
      failures = failures.filter(t => Date.now() - t < 60_000); failures.push(Date.now());
      if (failures.length >= 3) { setPaused(true); diagnostic('auth-paused', 'auth-v1', 'network'); }
      return transient();
    } finally {
      clearTimeout(timer); originalSignal?.removeEventListener('abort', abort);
    }
    if (authRequest) {
      if (url.pathname.endsWith('/user') && [401,403].includes(response.status)) {
        setPaused(true); diagnostic('auth-paused', 'auth-v1', 'denied');
      } else if (response.status === 429 || response.status >= 500) {
        failures = failures.filter(t => Date.now() - t < 60_000); failures.push(Date.now());
        if (response.status === 429 || failures.length >= 3) { setPaused(true); diagnostic('auth-paused', 'auth-v1', 'transient'); }
      } else failures = [];
    }
    return response;
  };
}

// Local-only opt-in ring buffer. Intentionally no URL, session, token, user ID,
// form value, exception string/stack, or HTTP diagnostic endpoint.
const ENABLED = 'dabao:pwa:diagnostics-enabled';
const LOG = 'dabao:pwa:diagnostics-v1';
const kinds = new Set(['registered', 'registration-failed', 'update-ready', 'update-blocked', 'user-confirmed', 'reload', 'loop-blocked', 'worker-changed', 'cache-repair', 'cache-failed', 'auth-paused', 'redirect-blocked']);
const reasons = new Set(['none', 'user', 'background', 'consultation', 'editing', 'unsaved', 'other-windows', 'offline', 'cooldown', 'circuit-open', 'already-reloaded', 'storage-unavailable', 'storage-invalid', 'worker-unavailable', 'version-invalid', 'network', 'timeout', 'transient', 'denied']);
export function diagnostic(kind: string, version: string, reason = 'none'): void {
  try {
    if (typeof localStorage === 'undefined' || localStorage.getItem(ENABLED) !== 'on' || !kinds.has(kind) || !reasons.has(reason) || !/^(pwa-[a-f0-9]{16}|auth-v1|test)$/.test(version)) return;
    const now = Date.now();
    const previous = JSON.parse(localStorage.getItem(LOG) || '[]');
    const rows = Array.isArray(previous) ? previous.filter(v => v && typeof v.at === 'number' && kinds.has(v.kind) && reasons.has(v.reason) && /^(pwa-[a-f0-9]{16}|auth-v1|test)$/.test(v.version)).map(v => ({ at: v.at, kind: v.kind, version: v.version, reason: v.reason })).slice(-49) : [];
    if (rows.some(v => v.kind === kind && v.version === version && now - v.at < 60_000)) return;
    rows.push({ at: now, kind, version, reason });
    localStorage.setItem(LOG, JSON.stringify(rows));
  } catch { /* Diagnostics must never retry or affect application operation. */ }
}

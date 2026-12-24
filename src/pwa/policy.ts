// Pure policies: no customer data, network, or browser globals.
export const RELOAD_KEY = 'dabao:pwa:reload-v1';
export const COOLDOWN_MS = 120_000;
export const CIRCUIT_WINDOW_MS = 600_000;
export const CIRCUIT_MS = 1_800_000;
export type ReloadLedger = { versions: string[]; attempts: number[]; blockedUntil: number };
export const emptyLedger = (): ReloadLedger => ({ versions: [], attempts: [], blockedUntil: 0 });
export function reserveReload(raw: string | null, version: string, now: number): { allowed: boolean; reason: string; ledger: ReloadLedger } {
  let ledger = emptyLedger();
  try {
    if (raw) {
      const value = JSON.parse(raw);
      if (!Array.isArray(value.versions) || !Array.isArray(value.attempts) || !Number.isFinite(value.blockedUntil)) throw Error();
      ledger = { versions: value.versions.filter((v: unknown) => typeof v === 'string'), attempts: value.attempts.filter((n: unknown) => typeof n === 'number' && Number.isFinite(n)), blockedUntil: value.blockedUntil };
    }
  } catch { return { allowed: false, reason: 'storage-invalid', ledger }; }
  ledger.attempts = ledger.attempts.filter(t => now - t < CIRCUIT_WINDOW_MS && t <= now);
  let reason = '';
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(version)) reason = 'version-invalid';
  else if (ledger.versions.includes(version)) reason = 'already-reloaded';
  else if (ledger.blockedUntil > now) reason = 'circuit-open';
  else if (ledger.versions.length >= 512) reason = 'storage-unavailable'; // Never evict a used version; fail closed if the bounded ledger fills.
  else if (ledger.attempts.length >= 2) { ledger.blockedUntil = now + CIRCUIT_MS; reason = 'circuit-open'; }
  else if (ledger.attempts.some(t => now - t < COOLDOWN_MS)) reason = 'cooldown';
  if (!reason) { ledger.versions.push(version); ledger.attempts.push(now); }
  return { allowed: !reason, reason: reason || 'user-confirmed', ledger };
}
export function isConsultationPath(path: string): boolean {
  return /^\/(chart(?:\/|$)|dual-chart(?:\/|$)|divination(?:\/|$)|compatibility(?:\/|$))/.test(path);
}
export function safeReturnPath(value: string | null): string | null {
  if (!value || value.length > 512 || /[\\\s%?#]/.test(value)) return null;
  return /^(\/|\/store|\/list|\/admin|\/booking|\/compatibility|\/dual-chart|\/chart\/[a-zA-Z0-9-]+)$/.test(value) ? value : null;
}

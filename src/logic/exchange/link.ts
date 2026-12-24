import { decodeExchange, encodeExchange } from './codec';
import type { BirthExchange } from './model';

export const IMPORT_PATH = '/import-chart';
// Decode data only. Never fetch a QR URL or redirect to its host.
function allowedOrigin(url: URL, currentOrigin: string): boolean {
  if (url.username || url.password) return false;
  if (url.origin === 'https://ziweiapp.dabao.life') return true;
  return url.origin === currentOrigin && (url.protocol === 'https:' ||
    (url.protocol === 'http:' && /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname)));
}
export function encodeExchangeLink(input: BirthExchange, origin: string): string {
  const url = new URL(origin);
  if (url.origin !== origin || !allowedOrigin(url, origin)) throw new Error('無法產生此來源的命例連結');
  return `${origin}${IMPORT_PATH}#${encodeExchange(input)}`;
}
export function decodeExchangeQR(text: string, currentOrigin: string): BirthExchange {
  if (text.startsWith('DZ')) return decodeExchange(text); // legacy offline QR
  if (text.length > 4608) throw new Error('QR Code 內容過長');
  let url: URL;
  try { url = new URL(text); } catch { throw new Error('不是大寶命例 QR Code'); }
  if (!allowedOrigin(url, currentOrigin) || url.pathname !== IMPORT_PATH || url.search || !url.hash.startsWith('#DZ')) throw new Error('不是受支援的大寶命例連結');
  return decodeExchange(url.hash.slice(1));
}

const PENDING_KEY = 'dabao.pending-qr.v1';
const TTL = 30 * 60 * 1000;
// Tab-scoped, short-lived handoff only; never localStorage or an account record.
export function takeImportLink(location: Pick<Location, 'href' | 'origin' | 'hash'>, history: Pick<History, 'replaceState' | 'state'>, storage: Storage): BirthExchange {
  if (location.hash) {
    try {
      const birth = decodeExchangeQR(location.href, location.origin);
      storage.setItem(PENDING_KEY, JSON.stringify({ payload: encodeExchange(birth), expires: Date.now() + TTL }));
      return birth;
    } catch (error) { storage.removeItem(PENDING_KEY); throw error; }
    finally { history.replaceState(history.state, '', IMPORT_PATH); }
  }
  try {
    const pending = JSON.parse(storage.getItem(PENDING_KEY) || 'null');
    if (!pending || typeof pending.expires !== 'number' || pending.expires <= Date.now() || pending.expires > Date.now() + TTL || typeof pending.payload !== 'string') throw new Error('匯入資料已過期，請重新掃描 QR Code');
    return decodeExchange(pending.payload);
  } catch (error) { storage.removeItem(PENDING_KEY); throw error; }
}
export function clearImportLink(storage: Storage) { storage.removeItem(PENDING_KEY); }

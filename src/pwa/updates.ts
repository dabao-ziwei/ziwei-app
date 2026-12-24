import { diagnostic } from './diagnostics';
import { isConsultationPath, RELOAD_KEY, reserveReload } from './policy';

declare const __APP_VERSION__: string;
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'test';
type UpdateState = { available: boolean; busy: boolean; message: string; version: string };
let state: UpdateState = { available: false, busy: false, message: '', version: '' };
let registration: ServiceWorkerRegistration | undefined;
let started = false;
const listeners = new Set<() => void>();
const dirty = new Set<Element>();
function publish(patch: Partial<UpdateState>) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); }
export const subscribeUpdates = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getUpdateState = () => state;
export function updateBlockReason(): string | null {
  if (isConsultationPath(location.pathname)) return 'consultation';
  if (document.querySelector('[data-pwa-editing="true"]')) return 'editing';
  for (const element of dirty) if (!element.isConnected) dirty.delete(element);
  return dirty.size ? 'unsaved' : null;
}
function workerMessage(worker: ServiceWorker, type: string): Promise<{ ok: boolean; reason?: string; version?: string }> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(Error('worker-unavailable')); }, 5000);
    channel.port1.onmessage = event => {
      clearTimeout(timer); channel.port1.close();
      const data = event.data;
      if (data?.protocol !== 1 || typeof data.ok !== 'boolean') reject(Error('worker-unavailable'));
      else resolve(data);
    };
    try { worker.postMessage({ protocol: 1, type }, [channel.port2]); }
    catch { clearTimeout(timer); channel.port1.close(); channel.port2.close(); reject(Error('worker-unavailable')); }
  });
}
export function startPwaUpdates(): void {
  if (started || !('serviceWorker' in navigator)) return;
  started = true;
  const markDirty = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const editable = target.closest('input,textarea,select,[contenteditable="true"]');
    if (editable && !editable.closest('[data-pwa-transient="true"]')) dirty.add(editable);
  };
  document.addEventListener('input', markDirty, true);
  document.addEventListener('change', markDirty, true);
  // Informational only: NEVER reload on controllerchange, online, focus or timers.
  navigator.serviceWorker.addEventListener('controllerchange', () => diagnostic('worker-changed', VERSION, 'background'));
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.source !== navigator.serviceWorker.controller) return;
    if (event.data?.type === 'PWA_CACHE_RESULT') diagnostic(event.data.ok ? 'cache-repair' : 'cache-failed', VERSION, event.data.ok ? 'none' : 'network');
  });
  void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'imports' }).then(reg => {
    registration = reg;
    diagnostic('registered', VERSION);
    const ready = () => { if (reg.waiting && reg.active) { publish({ available: true, message: '有新版可用。完成操作並儲存後，再選擇更新。' }); diagnostic('update-ready', VERSION); } };
    ready();
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing;
      installing?.addEventListener('statechange', () => { if (installing.state === 'installed') ready(); });
    });
  }).catch(() => { diagnostic('registration-failed', VERSION, 'network'); });
}
export async function applyPwaUpdate(): Promise<void> {
  if (state.busy) return;
  publish({ busy: true });
  let activation: ServiceWorker | undefined;
  try {
    const blocked = updateBlockReason();
    if (blocked) throw Error(blocked);
    if (!navigator.onLine) throw Error('offline');
    activation = registration?.waiting || undefined;
    if (!activation) throw Error('worker-unavailable');
    const status = await workerMessage(activation, 'PWA_UPDATE_STATUS');
    if (!status.ok) throw Error(status.reason || 'worker-unavailable');
    if (updateBlockReason()) throw Error(updateBlockReason()!);
    const version = status.version || '';
    // Shared origin ledger survives page reloads and tab handover. Fail closed if
    // storage is denied; never reload without a durable, bounded reservation.
    let decision;
    try {
      decision = reserveReload(localStorage.getItem(RELOAD_KEY), version, Date.now());
      localStorage.setItem(RELOAD_KEY, JSON.stringify(decision.ledger));
    } catch { throw Error('storage-unavailable'); }
    if (!decision.allowed) { diagnostic('loop-blocked', version || VERSION, decision.reason); throw Error(decision.reason); }
    diagnostic('user-confirmed', version, 'user');
    const result = await workerMessage(activation, 'PWA_ACTIVATE_CONFIRMED');
    if (!result.ok || result.version !== version) throw Error(result.reason || 'worker-unavailable');
    // Only this explicit user action owns the one reload; no event listener does.
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { activation?.removeEventListener('statechange', check); reject(Error('timeout')); }, 10_000);
      const check = () => {
        if (activation?.state === 'activated') { clearTimeout(timer); activation?.removeEventListener('statechange', check); resolve(); }
        else if (activation?.state === 'redundant') { clearTimeout(timer); activation?.removeEventListener('statechange', check); reject(Error('worker-unavailable')); }
      };
      activation!.addEventListener('statechange', check); check();
    });
    // User could begin editing during the worker handshake. Never discard it.
    const finalBlock = updateBlockReason();
    if (finalBlock) throw Error(finalBlock);
    diagnostic('reload', version, 'user');
    location.reload();
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'worker-unavailable';
    const messages: Record<string, string> = {
      consultation: '正在論命，請先回到列表並儲存內容，再更新。',
      editing: '請先完成或取消編輯，再更新。', unsaved: '尚有輸入內容，請先儲存或完成表單，再更新。',
      'other-windows': '其他排盤分頁／視窗仍開啟。請先儲存並關閉其他視窗，再更新；不會刷新其他視窗。',
      offline: '目前離線，請恢復網路後手動更新。', cooldown: '更新冷卻中，請至少等候兩分鐘；系統不會自動重試。',
      'already-reloaded': '這個版本已嘗試更新過，已停止重載。請稍後手動重新開啟網站。',
      'circuit-open': '更新過於頻繁，已暫停三十分鐘，避免重載循環。',
      'storage-unavailable': '無法保存更新保護狀態，已停止更新；請完成工作後手動關閉並重開。',
      'storage-invalid': '更新保護狀態異常，已停止更新；不會清除你的資料。',
    };
    diagnostic('update-blocked', VERSION, messages[reason] ? reason : 'worker-unavailable');
    publish({ message: messages[reason] || '尚未完成更新。請先儲存，再關閉其他分頁並重新開啟；系統不會自動重試。' });
  } finally { publish({ busy: false }); }
}

import { useSyncExternalStore } from 'react';
import { applyPwaUpdate, getUpdateState, subscribeUpdates } from './updates';

export function UpdateNotice() {
  const state = useSyncExternalStore(subscribeUpdates, getUpdateState);
  if (!state.available) return null;
  return <aside role="status" data-testid="pwa-update-notice" className="fixed bottom-3 left-3 right-3 sm:left-auto sm:max-w-sm z-[10050] rounded-xl border border-blue-200 bg-white p-3 shadow-lg text-sm text-slate-800">
    <p>{state.message}</p>
    <button type="button" disabled={state.busy} onClick={() => void applyPwaUpdate()} className="mt-2 rounded-lg bg-blue-600 text-white px-4 py-2 disabled:opacity-50">{state.busy ? '更新檢查中…' : '儲存完成，確認更新'}</button>
  </aside>;
}

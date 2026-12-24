import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { authTransportPaused, resumeAuthTransport, subscribeAuthTransport } from '../logic/authSafety';
import { supabase } from '../supabase';

export function AuthConnectionGate({ children }: { children: ReactNode }) {
  const paused = useSyncExternalStore(subscribeAuthTransport, authTransportPaused);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const retry = async () => {
    if (busy) return;
    setBusy(true); setError(''); resumeAuthTransport();
    try {
      const { data: { session }, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !session) throw Error();
      const { error: userError } = await supabase.auth.getUser();
      if (userError) throw Error();
      await supabase.auth.startAutoRefresh();
    } catch { setError('尚未恢復驗證連線。請稍後重試，或回登入頁重新登入。'); }
    finally { setBusy(false); }
  };
  // Keep existing form/chart state mounted but inaccessible while verification
  // transport is paused; server RLS and PasswordResetGate are unchanged.
  const blocked = paused || !!error || busy;
  return <><div style={{ display: blocked ? 'none' : 'contents' }}>{children}</div>
    {blocked && <div role="alert" className="fixed inset-0 z-[10040] bg-slate-50 p-8 flex flex-col justify-center items-center gap-3">
      <p>{error || '登入驗證未通過或連線暫時失敗，已停止背景重試。原畫面暫時保留，但不能操作。'}</p>
      <button type="button" disabled={busy} onClick={() => void retry()} className="border rounded px-3 py-2">{busy ? '確認中…' : '手動重新驗證'}</button>
      <button type="button" disabled={busy} onClick={() => { setBusy(true); void supabase.auth.signOut({ scope: 'local' }).then(() => { resumeAuthTransport(); setError(''); }).finally(() => setBusy(false)); }} className="border rounded px-3 py-2">登出並重新登入（離開目前畫面）</button>
    </div>}</>;
}

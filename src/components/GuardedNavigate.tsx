import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { reserveRedirect } from '../logic/authSafety';

export function GuardedNavigate({ to, reason }: { to: string; reason: string }) {
  const location = useLocation(), navigate = useNavigate();
  const checked = useRef(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    setAllowed(location.pathname !== to && reserveRedirect(sessionStorage, reason, Date.now()));
  }, [location.pathname, to, reason]);
  if (allowed === null) return <p className="p-6">正在確認登入導向…</p>;
  if (allowed) return <Navigate to={to} replace />;
  return <div role="alert" className="p-6 space-y-3"><p>登入或權限狀態反覆變更，已停止自動導向。請確認網路後手動重試。</p>
    <button type="button" className="border rounded px-3 py-2" onClick={() => navigate(to, { replace: true })}>繼續前往</button></div>;
}

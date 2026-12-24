import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Auth } from '../components/Auth';
import { AddChartModal, type AddChartSubmitAction } from '../components/AddChartModal';
import { clearImportLink, takeImportLink } from '../logic/exchange/link';
import type { BirthExchange } from '../logic/exchange/model';

export function QRImportPage({ hasSession, onSave }: { hasSession: boolean; onSave: (client: any, action: AddChartSubmitAction) => Promise<void> }) {
  const navigate = useNavigate();
  const [result] = useState(() => {
    try { return { birth: takeImportLink(window.location, window.history, sessionStorage), error: '' }; }
    catch (error) { return { birth: null as BirthExchange | null, error: (error as Error).message }; }
  });
  const cancel = () => { clearImportLink(sessionStorage); navigate('/list', { replace: true }); };
  if (!result.birth) return <main className="p-8 space-y-4"><h1 className="text-xl font-bold">命例 QR 匯入</h1><p role="alert">{result.error}</p><button onClick={cancel}>返回命盤列表</button></main>;
  if (!hasSession) return <><p className="p-4 text-center bg-blue-50">已讀取命例 QR，請登入後核對並匯入。尚未儲存任何命盤。</p><Auth /></>;
  return <AddChartModal isOpen initialExchange={result.birth} onClose={cancel} onSave={async (client, action) => {
    await onSave(client, action);
    clearImportLink(sessionStorage);
    if (action === 'save') navigate('/list', { replace: true });
  }} />;
}

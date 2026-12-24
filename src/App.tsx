// FILE: src/App.tsx
import { LegalPage } from './pages/LegalPage';
import { useState, useEffect } from 'react';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { QRImportPage } from './pages/QRImportPage';
import { IMPORT_PATH } from './logic/exchange/link';
import { GuardedNavigate } from './components/GuardedNavigate';
import { takeReturnPath } from './logic/authSafety';
import { ChartBoard } from './components/ChartBoard';
import { type AddChartSubmitAction } from './components/AddChartModal';
import { Auth } from './components/Auth';
import { UpdatePassword } from './components/UpdatePassword';
import { PasswordResetGate } from './components/PasswordResetGate';
import { ClientList } from './pages/ClientList'; 
import { Dashboard } from './pages/Dashboard';
// [新增引入] addRelationship 與 getInverseRelationType
import { saveClient, addRelationship, getInverseRelationType, type Client } from './db';
import { supabase } from './supabase';
import { Loader2 } from 'lucide-react';
import { ProtectedLayout } from './components/ProtectedLayout';
import { RequirePermission } from './components/RequirePermission';

import { DualChart } from './components/Chart/DualChart';
import { CompatibilitySetup } from './pages/CompatibilitySetup';
import { LuckyPage } from './pages/LuckyPage'; 
import { StorePage } from './pages/StorePage';
import { SystemAdmin } from './pages/SystemAdmin';
import { BookingPage } from './pages/BookingPage';
import { PaymentResult } from './pages/PaymentResult'; 

import { SpeedInsights } from "@vercel/speed-insights/react";
import { Analytics } from "@vercel/analytics/react";

function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  useEffect(() => {
    let active = true;
    let authEventSeen = false;
    const timeout = setTimeout(() => { if (active) { setSessionError(true); setLoading(false); } }, 20_000);
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!active || authEventSeen) return;
      clearTimeout(timeout);
      if (error) { setSessionError(true); setLoading(false); return; }
      setSessionError(false);
      setSession(session);
      setLoading(false);
      
      if (session) {
        const redirectTarget = takeReturnPath(sessionStorage);
        if (redirectTarget && window.location.pathname !== IMPORT_PATH) {
          navigate(redirectTarget);
        }
      }
    }).catch(() => { if (active) { clearTimeout(timeout); setSessionError(true); setLoading(false); } });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!active) return;
      authEventSeen = true;
      clearTimeout(timeout);
      setSessionError(false);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
        setSession(newSession);
        setLoading(false);
        return;
      }
      
      if (event === 'SIGNED_IN' && newSession) {
        const redirectTarget = takeReturnPath(sessionStorage);
        if (redirectTarget && window.location.pathname !== IMPORT_PATH) {
          setTimeout(() => navigate(redirectTarget), 100);
        }
      }

      setSession(newSession);
      if (!newSession) setIsRecovery(false);
      setLoading(false);
    });

    return () => { active = false; clearTimeout(timeout); subscription.unsubscribe(); };
  }, [navigate]);

  const handleSaveClient = async (clientData: any, action: AddChartSubmitAction) => {
    try {
      const savedId = await saveClient(clientData);
      if (!savedId) throw new Error('儲存未完成，輸入內容仍保留，請確認連線後再試。');
      
      // [新增] 儲存成功且有夾帶關聯對象時，寫入雙向關聯
      if (savedId && clientData.linkRequest) {
          const { targetId, type, targetGender } = clientData.linkRequest;
          const inverseType = getInverseRelationType(type, targetGender);
          await addRelationship(targetId, savedId, type, inverseType);
      }
      
      setIsModalOpen(false);
      setEditingClient(null);
      // QR imports must appear immediately even if Realtime is unavailable.
      window.dispatchEvent(new Event('clients-updated'));

      if (savedId && action === 'save-and-open') {
        navigate(`/chart/${savedId}`);
      }
    } catch (error) {
      console.error("Save failed:", error);
      throw error;
    }
  };

  if (sessionError) return <div role="alert" className="p-8">無法確認登入狀態，已停止載入，請稍後手動重試。<button className="ml-3 border rounded p-2" onClick={() => { setSessionError(false); setLoading(true); void supabase.auth.getSession().then(({data,error}) => { setSession(data.session); setSessionError(!!error); setLoading(false); }).catch(() => { setSessionError(true); setLoading(false); }); }}>重試登入確認</button></div>;
  if (loading) {
    return <div className="flex h-screen items-center justify-center"><Loader2 className="animate-spin" /></div>;
  }

  if (isRecovery) {
    return <PasswordResetGate session={session}><UpdatePassword onComplete={() => setIsRecovery(false)} /></PasswordResetGate>;
  }

  return (
    <PasswordResetGate session={session}>
      {location.pathname !== IMPORT_PATH && <><SpeedInsights /><Analytics /></>}
      
      <Routes>
        <Route path={IMPORT_PATH} element={<QRImportPage key={location.key + location.hash} hasSession={Boolean(session)} onSave={handleSaveClient} />} />
        <Route path="/login" element={!session ? <Auth /> : <GuardedNavigate to="/" reason="already-signed-in" />} />
        
        {/* ========================================== */}
        {/* 公開頁面區 (免登入即可訪問) */}
        {/* ========================================== */}
        <Route path="/lucky" element={<LuckyPage />} />
        <Route path="/booking" element={<BookingPage />} /> 
        <Route path="/legal" element={<LegalPage />} />
        <Route path="/store" element={<StorePage />} /> 
        <Route path="/payment-result" element={<PaymentResult />} />
        
        {/* ========================================== */}
        {/* 保護頁面區 (必須登入) */}
        {/* ========================================== */}
        <Route element={<ProtectedLayout
          key={session?.user?.id}
          hasSession={Boolean(session)}
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingClient(null);
          }}
          onSave={handleSaveClient}
          editData={editingClient}
        />}>
          <Route path="/" element={<Dashboard />} />
          
          <Route 
            path="/list" 
            element={
              <ClientList 
                onAdd={() => {
                  setEditingClient(null);
                  setIsModalOpen(true);
                }}
                onEdit={(client) => {
                  setEditingClient(client);
                  setIsModalOpen(true);
                }}
              />
            } 
          />
          
          <Route path="/chart/:id" element={<ChartBoard />} />
          <Route path="/compatibility" element={<RequirePermission feature="dual_chart"><CompatibilitySetup /></RequirePermission>} />
          <Route path="/dual-chart" element={<RequirePermission feature="dual_chart"><DualChart /></RequirePermission>} />
          <Route path="/divination" element={<RequirePermission feature="divination"><ChartBoard mode="divination" /></RequirePermission>} />
          <Route path="/admin" element={<RequirePermission ownerOnly><SystemAdmin /></RequirePermission>} />
        </Route>

        <Route path="*" element={<GuardedNavigate to="/" reason="not-found" />} />
      </Routes>
    </PasswordResetGate>
  );
}

export default App;

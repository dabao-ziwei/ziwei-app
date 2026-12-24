import type { ComponentProps } from 'react';
import { Outlet } from 'react-router-dom';
import { GuardedNavigate } from './GuardedNavigate';
import { AddChartModal } from './AddChartModal';
import { RequireMeChart } from './RequireMeChart';

// Keep the component type stable across App/session updates. Defining this inside App
// remounts the entire chart tree on every parent render, discarding whiteboard state.
export function ProtectedLayout({ hasSession, ...modalProps }: { hasSession: boolean } & ComponentProps<typeof AddChartModal>) {
  if (!hasSession) return <GuardedNavigate to="/login" reason="auth-required" />;
  return (
    <div className="w-full h-screen bg-[#f8f9fa]">
      <RequireMeChart><Outlet /></RequireMeChart>
      <AddChartModal {...modalProps} />
    </div>
  );
}

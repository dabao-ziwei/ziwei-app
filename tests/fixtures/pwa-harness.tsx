// Isolated fixture only, never included in the production build or deployed.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { UpdateNotice } from '../../src/pwa/UpdateNotice';
import { startPwaUpdates, applyPwaUpdate, updateBlockReason } from '../../src/pwa/updates';
import { createAuthSafeFetch, resumeAuthTransport, authTransportPaused } from '../../src/logic/authSafety';
declare const __APP_VERSION__: string;
startPwaUpdates();
const root = createRoot(document.getElementById('root')!);
function Harness() { return <><h1>更新安全測試（虛構資料）</h1><form id="notes"><label>測試筆記<textarea aria-label="測試筆記" /></label></form><div data-pwa-editing="true" id="edit"><input aria-label="命盤編輯" /></div><UpdateNotice /></>; }
root.render(<Harness />);
Object.assign(window, { pwaFixture: { version: __APP_VERSION__, applyPwaUpdate, updateBlockReason, createAuthSafeFetch, resumeAuthTransport, authTransportPaused } });

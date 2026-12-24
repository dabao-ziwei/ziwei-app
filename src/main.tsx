import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

// [PWA] 引入 PWA 註冊器
import { startPwaUpdates } from './pwa/updates'
import { UpdateNotice } from './pwa/UpdateNotice'
import { AuthConnectionGate } from './components/AuthConnectionGate'

// [PWA] 只註冊／通知；啟用新版與刷新必須由使用者確認。
if (import.meta.env.PROD) startPwaUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthConnectionGate><App /></AuthConnectionGate>
      <UpdateNotice />
    </BrowserRouter>
  </StrictMode>,
)

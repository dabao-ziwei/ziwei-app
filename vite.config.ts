import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { temporaryPasswordDev } from './server/temporaryPasswordDev.mjs'
import { consultationExportDev } from './server/consultationExportDev.mjs'
// @ts-expect-error local build utility has no runtime browser dependency
import { pwaVersion } from './scripts/pwa-version.mjs'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  define: { __APP_VERSION__: JSON.stringify(pwaVersion(process.cwd())) },
  plugins: [
    react(),
    { name: 'dabao-build-marker', transformIndexHtml: html => html.replace('</head>', `<meta name="dabao-build" content="${pwaVersion(process.cwd())}"></head>`) },
    temporaryPasswordDev(loadEnv(mode, process.cwd(), '')),
    consultationExportDev(loadEnv(mode, process.cwd(), '')),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.js',
      injectRegister: false,
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
      
      // [新增] workbox 設定：調高快取檔案大小限制
      injectManifest: {
        globIgnores: ['**/ocr/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // 設定為 4MB (預設是 2MB)
      },

      manifest: {
        name: '大寶紫微斗數',
        short_name: '大寶紫微',
        description: 'AI 智能紫微斗數命理分析系統',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ],
}))

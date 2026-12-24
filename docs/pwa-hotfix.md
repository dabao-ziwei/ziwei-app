# PWA／登入流量風險 hotfix 交接

日期：2026-12-24（Asia/Taipei）。本文件記錄本機修正與驗證，不代表已部署。

## 範圍與版本隔離

- 正式修正基準：`0bbd390845f918441e9dbe6d3e338fdd3b76df1e`。
- 分支：`hotfix/pwa-update-safety`。
- 實際工作目錄：`/Users/wuyikuan/.codex/worktrees/ziwei-pwa-hotfix`，為獨立 Git 工作副本，不與原開發目錄共用 index。
- 原目錄 `.../new-chat/work/ziwei-app` 的 OCR、圖片匯入、QR Code 等開發成果未被搬入、重置或覆寫；本分支只含基準版本及此 hotfix。
- 沒有部署、推送、更改正式 Vercel 設定、連線修改正式資料庫、修改 RLS 或清除使用者資料。
- `src/logic/engine.ts` 與基準相同（SHA-256：`d28532f14b9fad6652362f442b9ce6c290a50d37f0dbc4964a06789198b43933`）。

## 修正內容與索引

| 檔案／起始行 | 內容 |
| --- | --- |
| `vite.config.ts:11`、`:17` | 穩定內容版本、HTML 版本標記、injectManifest／prompt，停用外掛自動註冊 |
| `scripts/pwa-version.mjs:1` | 依來源與鎖檔生成內容雜湊；不用時間戳形成假更新 |
| `src/main.tsx:1` | 改接自己的更新控制器與驗證連線閘門，不使用 autoUpdate wrapper |
| `src/pwa/updates.ts:15` | 論命路徑、編輯對話框、尚有輸入內容時拒絕更新 |
| `src/pwa/updates.ts:36` | 單次註冊；controllerchange 僅記錄，不刷新；沒有輪詢 update() |
| `src/pwa/updates.ts:63` | 使用者確認、檢查等待 worker、持久保護記錄、唯一 reload 路徑 |
| `src/pwa/policy.ts:2` | 每版本一次、2 分鐘冷卻、10 分鐘內第 3 次嘗試熔斷 30 分鐘 |
| `src/pwa/sw.js:17` | 只有確認協定可 skipWaiting；多視窗拒絕接管；不 clients.claim |
| `src/pwa/sw.js:40` | 缺快取有限恢復：同資源合併一次請求、8 秒逾時、失敗 60 秒冷卻 |
| `src/pwa/sw.js:84` | 只整理自己的靜態快取，且只在零視窗時；不清舊 Workbox／會員資料 |
| `src/pwa/diagnostics.ts:1` | 預設關閉、本機限量紀錄、無遠端請求、不含個資 |
| `src/logic/authSafety.ts:5` | 返回路徑白名單、10 秒最多 4 次自動導向 |
| `src/logic/authSafety.ts:30` | Auth 網路失敗限制、429 停止重試、伺服器拒絕時鎖住操作 |
| `src/components/GuardedNavigate.tsx:5` | 預算用盡時顯示提示，停止自動導向 |
| `src/components/AuthConnectionGate.tsx:5` | 連線失敗後人工驗證／重新登入；保留原表單記憶體但禁止使用 |
| `src/supabase.ts:14` | SDK 使用受限 transport；暫停時 stopAutoRefresh，不繞過 JWT／RLS |
| `src/App.tsx:40`、`:91` | 初始登入確認逾時提示；儲存失敗不關閉輸入表單 |
| `src/components/PasswordResetGate.tsx:10` | focus 節流與 3 次失敗停止自動檢查；手動重試仍重新驗證 |
| `src/hooks/usePermissionRefresh.ts:5` | focus 合併、30 秒節流；明確權限更新仍可即時檢查 |
| `src/components/AddChartModal.tsx`、`RequireMeChart.tsx` | 編輯期間更新保護標記，未改表單內容／排盤規則 |
| `src/pages/ClientList.tsx` | 搜尋框標為暫時性篩選，避免只有搜尋文字就永久擋更新 |
| `vercel.json:12` | 雜湊靜態檔長效快取；HTML／SW／manifest 重新驗證；API private no-store |
| `vercel.json:20` | SPA rewrite 僅已知路由；遺失 JS／SW／API 不再回傳 HTML 200 |

新增自訂 Workbox 套件是基準已有的 7.4.0，沒有升級 Supabase／React／排盤引擎。路由測試使用 Vercel 官方 route transformer；其舊 `path-to-regexp` 開發依賴透過 scoped override 固定 6.3.0，避免新增已知告警。

其他修改檔案：`src/pwa/UpdateNotice.tsx:4` 是更新提示；`package.json`／`package-lock.json` 固定上述依賴；`.gitignore` 排除產圖／瀏覽器測試產物。測試入口均從第 1 行起：`scripts/build-pwa-test.mjs`、`tests/fixtures/pwa-harness.tsx`、`tests/pwa-policy.test.mjs`、`tests/pwa-browser.integration.test.mjs`、`tests/pwa-idle.integration.test.mjs`、`tests/pwa-legacy.integration.test.mjs`、`tests/pwa-mobile.integration.test.mjs`、`tests/auth-browser.integration.test.mjs`、`tests/vercel-routing.test.mjs`；既有 `tests/auth-refresh.test.mjs` 更新 focus 合併斷言及儲存空間 mock。

### 更新行為

1. 瀏覽器正常生命週期可以檢查或下載新 SW／靜態包，但不代表允許接管或刷新。
2. 新版先等待，畫面顯示「儲存完成，確認更新」。論命頁一律不在頁內刷新，須回列表。
3. 已輸入的表單、筆記或編輯對話框尚在時，即使誤按更新也拒絕。一般表單採保守阻擋；不猜測輸入已經儲存。
4. 其他同來源視窗仍開啟時拒絕更新。請先儲存並關閉其他視窗，不遠端刷新其他分頁。
5. 唯一分頁經使用者確認後，才向等待 worker 請求接管並重新載入一次。接管完成時再次檢查是否開始編輯。
6. 版本保留記錄跨頁面重載／同來源分頁保存，最多 512 個用過的版本；滿額、storage 被封鎖／異常時停止，不清資料解鎖。
7. 接管失敗但已保留版本名額時，不自動重試；採保守設計，請儲存後關閉重開。背景、focus、online、timer、controllerchange 都沒有 reload。

### 舊版過渡注意

已載入 `0bbd390` 的舊 JS 沒有新版提示 UI，不能回溯改寫其程式。新 SW 不強制接管，避免喚起舊 autoUpdate 的重載監聽。初次遷移請使用者先儲存並關閉所有網站分頁及 PWA 視窗，再重新開啟；不用登出、移除 App 或清除網站資料。

舊 JS 尚在執行前，無法保證它已具備新保護。對長時間不關閉的舊 PWA，需人工安排安全重開。多視窗接管兩次檢查大幅縮小競態，但瀏覽器沒有原子「檢查視窗＋禁止開新視窗」API，不宣稱消除所有瀏覽器生命週期競態。

### 快取與失敗處理

- 只有有內容雜湊的 JS／CSS／woff2 使用一年 immutable；不是把所有 `/assets` 或會員回應公共快取。
- `/api/*` 明確 private／no-store；SW 不攔截 API、Supabase，沒有離線會員資料快取。
- 快取缺失時只修復已知 public precache 資源。HTML 必須 200、正確 MIME 且版本標記相符；舊 SW 不把新版 HTML 誤寫進舊包。
- HTML 失敗顯示靜態 503 說明，沒有 JS 更新／刷新循環。一次恢復失敗後同資源 60 秒內不再請求；冷卻只在 SW 記憶體，worker 被瀏覽器回收後會重設，不是永久全裝置限流。
- 不刪除舊 Workbox cache；新靜態包清理只在沒有視窗時執行，保留當前及上一個自己的包。連續在開啟視窗中更新可能暫時累積空間；配額不足會令新 SW 安裝失敗而非強制刷新。
- cache header 已在本機透過實際 Vercel routing transformer 驗證，但 CDN 最終實際 HTTP header、404 是否被 CDN 留存仍須部署 Preview 後確認。

### 登入與重試

- Supabase SDK 繼續管理密碼登入、JWT、refresh token、旋轉鎖；不新增假登入、不放寬會員權限或 RLS。
- Auth `/token`、`/user` 60 秒內 3 次網路／5xx 失敗後停止實際網路重試，429 立即停止；getUser 401／403 立即阻擋操作。SDK 內部可能仍短暫消費本機 503，但不再向網路發送。
- 暫停後只能人工重新驗證；refreshSession 及 getUser 成功才恢復操作。401 不自動在登入頁及排盤頁之間來回跳轉。
- Fetch 使用標準 AbortController 與 15 秒限時，不依賴較新的 AbortSignal.any／timeout。初始 getSession 額外有 20 秒畫面限時。
- 權限／強制改密碼背景檢查失敗時 fail closed；已授權畫面只留在隱藏、不可操作的 DOM，避免斷網就丟掉輸入。伺服器確定撤銷權限仍須阻擋，不能以保留畫面為由放行。

## 診斷紀錄

預設關閉，只寫本機 localStorage，**不新增診斷 HTTP 端點或上傳**。僅開發者工具人工執行：

```js
// 開啟（選用）
localStorage.setItem('dabao:pwa:diagnostics-enabled', 'on');
// 檢視；只含 at、kind、version、reason
JSON.parse(localStorage.getItem('dabao:pwa:diagnostics-v1') || '[]');
// 關閉；保留既有資料，不清除會員或網站儲存空間
localStorage.setItem('dabao:pwa:diagnostics-enabled', 'off');
```

同事件＋版本每分鐘最多一筆、最多 50 筆，事件／原因／版本均白名單。沒有姓名、生辰、命盤、Email、URL、密碼、Token、輸入值或 raw error。日誌寫入失敗不重試、不影響排盤。多分頁本機日誌競態可能少記，不用它當完整稽核系統。

## 測試方式與結果

本機全部使用獨立 loopback origin／瀏覽器 context／假會員與假命盤。Auth 瀏覽器測試在記憶體回應中將編譯的 Supabase origin 換成 loopback，且 CSP `connect-src 'self'`；包含 SW 的請求也進入 mock，未用正式帳號或寫正式資料。

完整測試命令（需先準備 Playwright runtime／瀏覽器及下述舊部署檔）：

```sh
npm ci
npm run build
node scripts/build-pwa-test.mjs
PWA_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs \
CONSULTATION_CHROME_EXECUTABLE=/absolute/path/to/chrome-headless-shell \
PWA_LEGACY_ARTIFACTS=/absolute/path/to/legacy \
node --experimental-strip-types --test --test-concurrency=2 tests/*.test.mjs
```

舊部署 fixture 需在測試目錄提供 `root.html`、`sw.js`、`main.js`、`main.css`、`workbox-window.js`、`workbox.js`、`manifest.json`、favicon／PWA icons；這些是第一階段下載的實際 `0bbd390` 產物，不是重新編譯後假裝舊包。未提供瀏覽器／legacy 路徑時測試會明確 skipped，不能據此宣稱驗收。

| 項目 | 結果與限制 |
| --- | --- |
| 完整自動測試 | 92 通過、0 失敗、0 skipped；含既有排盤、白板、RLS、PNG／臨時密碼回歸 |
| Chromium 153.0.8010.36／WebKit 27.2 | 桌面兩個實際引擎通過；WebKit 是 Playwright 引擎，不等於已驗收 Apple Safari App |
| 既有會員／新會員 | 實際 built App＋假後端登入、註冊、新會員個人盤、讀盤通過 |
| 編輯／儲存 | 編輯正常儲存與讀盤；模擬儲存 503 保留輸入後人工重試通過 |
| 憑證到期 | SDK refresh 後讀盤通過；伺服器 401 阻擋、不導向循環 |
| 429／503／斷網 | Auth 429 及三次失敗熔斷策略測試通過；實際瀏覽器 503／401、離線頁、恢復、缺快取通過 |
| 論命／筆記／編輯收到更新 | 不自動重載；按更新也不丟輸入 |
| 多分頁 | 兩頁收到新版並同時按更新均被阻擋；只留一頁後可人工更新一次 |
| 舊版 PWA | 真實舊 SW＋JS 留著時 0 背景重載；多視窗接管被拒絕，全部關閉重開到新版 |
| 缺 SW HTML 快取 | 成功後寫回一次；後續重開不再下載 HTML；503 時有限恢復、不排程自動重載 |
| 閒置 | 兩引擎各實際 300 秒，0 重載；Chromium 1 次原生 SW 檢查、WebKit 0 請求 |
| iPhone／iPad | WebKit 390×844／1024×1366 觸控模擬通過；**未做實體 iPhone、iPad 或安裝型 PWA 驗收** |
| Mac Chrome／Safari 安裝型 PWA | **未做真實已安裝 App 的端到端驗收**，避免干擾使用者現有環境 |
| Build | Vite＋SW＋既有 consultation renderer 通過 |
| TypeScript | 基準與 hotfix 均有 79 個既有 app diagnostics；位置及 union 順序正規化後相同，未新增。node config 型別檢查通過；不宣稱全專案 tsc 通過 |
| 套件告警 | 最終 npm audit 32 項（1 low／12 moderate／17 high／2 critical），與基準既有總量一致；此 hotfix 未做破壞性全套升級 |

### 修正前後的量測

比較的是受控本機情境，不是正式站 130 萬次事件的重新演出。兩版使用相同 Chromium／WebKit 引擎；舊版由實際上線產物提供，新版 PWA 測試 harness 使用相同 production SW／更新程式。

| 量測情境（每個引擎） | `0bbd390` | hotfix |
| --- | --- | --- |
| 30 秒穩定閒置 | 0 網路請求 | 0–1 個瀏覽器原生 SW／favicon 檢查；沒有重複 HTML／JS／CSS 下載 |
| 一次 SW 版本變更，未按更新 | 1 次自動重載 | 0 次自動重載；確認後最多 1 次 |
| 移除僅測試 origin 的 index cache 後，測試程式明確重開 5 次 | 5 次 HTML 網路 fallback | 1 次 HTML 恢復，其後 4 次為 0 |
| fallback 503，測試程式明確重開 2 次 | 未作同條件前測，不推估 | 1 次 HTML 請求，沒有自發重載／定時重試 |
| 5 分鐘閒置 | 未作同時長前測 | 0 重載；Chromium 1 次 SW、WebKit 0 請求 |

舊版缺快取測試的五次導覽原本就是測試程式明確觸發，不是證明舊版自行無限重載。新版初次安裝仍會下載 precache，背景下載更新包也是正常行為；目標是停止失控循環與不必要的反覆下載，不是零網路請求。

原始證據（均在本機）：

- 前測：`/Users/wuyikuan/Documents/Codex/2026-09-05/new-chat/artifacts/pwa-audit-2026-12-24/reproduction-results.json`、`reproduction-summary.log`。
- 後測：此工作目錄 `.test-artifacts/results/` 的 `pwa-browser-results.json`、`idle-results.json`、`legacy-results.json`、`mobile-results.json`、`auth-browser-results.json` 及兩引擎 HAR／假資料截圖。
- 完整測試輸出：`/tmp/ziwei-hotfix-full-tests.log`；build：`/tmp/ziwei-hotfix-final-build.log`；型別前後：`/tmp/ziwei-{baseline,hotfix}-tsc-app.log`。
- 最終 build 的版本為 `pwa-af9f4de70d88e21d`，已核對 HTML 與 SW 版本標記一致。完整 92 項含五分鐘閒置測試通過後，再以最終鎖檔重新 build 並重跑其餘 91 項；輸出為 `/tmp/ziwei-hotfix-final-regression.log`。新增 TS／TSX 檔案定向 ESLint 通過。
- `.test-artifacts/` 刻意不入 Git，避免大檔／測試資料混入部署；測試程式本身入 hotfix。

## 尚未證實／未完成

1. 本次解決可確認的設計風險，**沒有證明 12/19～12/21 的百萬請求全部由此造成或已根除**。舊版在穩定本機環境本來就未重現持續無限循環。
2. 沒有真實新舊會員的正式 Supabase 驗收；本機 mock 與獨立 PostgreSQL RLS 測試不能取代正式環境驗收。
3. 沒有實體 Mac／iPhone／iPad 安裝型 PWA、安全儲存限制、OS 暫停／恢復、跨日閒置驗收。五分鐘不是數天實驗。
4. 舊 PWA 仍可能長時間執行舊程式；首次過渡要人工關閉所有相關視窗後重開。
5. 瀏覽器原生更新檢查、初次 precache、網路回復後使用者手動開頁仍會產生合理流量；此修正不是 CDN／惡意客戶端全域限流方案。
6. 既有 TypeScript／套件告警仍需另案處理；未將 unrelated 升級混入此次。

## 取得同意後的部署建議（目前未執行）

1. 先檢視 hotfix diff，確認基準與 OCR／QR 隔離；產生可回復的 hotfix commit／PR，不合併原未完成開發分支。
2. 取得使用者同意後才建 Preview。檢查真實 HTTP header：雜湊 JS/CSS 200 immutable、SW/HTML revalidate、API no-store，missing asset/API 是 404 而非 HTML 200；也確認 404 不會被長期不可撤銷快取。
3. 在 Preview 以專用假資料帳號驗證登入、過期、CRUD、權限拒絕；不要使用真實客戶資料當測試 fixture。實機 Chrome、Safari、iPhone/iPad PWA 做多視窗與舊版遷移驗收。
4. 安排無諮詢時段，提醒儲存並關閉所有舊 PWA／分頁。記錄原 deployment ID 與新 build marker。
5. 正式發布後先觀察 `/sw.js`、HTML、JS/CSS、429/5xx 比率及每來源速率，與發布前相同觀測區間比較；診斷先保持關閉，必要時只針對測試裝置開啟。
6. 若現有站仍因未知來源高頻請求異常，另經授權做 CDN／防火牆限速評估，不能假設此客戶端 hotfix 能阻擋所有外部程式。

### 回滾方案

- 這次無資料庫／會員 schema 變更，不需資料回復或清空裝置。
- **緊急 Vercel rollback 不等於已安裝 SW 立即回滾**。可將平台指向既有 `0bbd390` 部署恢復伺服器內容，但已安裝新 SW 仍可能提供自己的舊快取，且 rollback 的舊 SW 又有 autoUpdate 風險。
- 較安全做法：以 hotfix 為底建立新的回復 build，保留 prompt／無自動刷新／熔斷保護，只退回有問題的功能部分，再經 Preview 驗證後發布。內容版本會改變，使用者先儲存並關閉所有視窗後重開完成切換。
- 若必須緊急整包 rollback，先公告停止編輯並儲存、關閉所有相關視窗，再恢復部署並逐機確認資源／SW 版本；不自動 unregister、不 CacheStorage.clear、不 localStorage.clear、不刪除白板草稿。
- 任何部署／回滾都需另外取得使用者同意，本次到修正與本機測試為止。

參考：[Vite PWA injectManifest](https://vite-pwa-org.netlify.app/guide/inject-manifest)、[Vercel Cache-Control](https://vercel.com/docs/caching/cache-control-headers)、[Supabase stopAutoRefresh](https://supabase.com/docs/reference/javascript/auth-stopautorefresh)。

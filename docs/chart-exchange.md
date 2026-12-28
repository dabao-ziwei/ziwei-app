# 命例圖片匯入與 QR Code 交換

## 行動版匯入選單調整（測試分支，未發布正式）

分支 `feature/qr-mobile-import-sheet` 以正式 `fd2f59c` 為基準，只調整新增命盤的輔助匯入介面及測試，不變更排盤、權限、資料庫結構、白板、QR 格式或 PWA 更新策略。

- 新增命盤預設為手動表單，不再於最上方展開圖片／QR 匯入區。
- 儲存操作列新增「QR Code」按鈕。手機採兩欄排列，避免窄畫面擠壓「儲存並排盤」與觸控範圍；平板／桌面可同列排列。
- 點擊後顯示行動版選單：拍照（系統相機、後鏡頭 capture hint）、選圖（相簿／檔案，無 capture）、掃 QR Code（只於明確選擇後要求相機權限，對準後按「掃描」）。相機不錄音、不上傳影片、不定時向伺服器請求。
- 辨識結果先在選單內核對，按「填入命盤表單並核對」才修改原表單；不直接儲存。返回、關閉及取消拍照／選圖保留原輸入內容。
- 拍照、選圖、掃碼的標題列左側均有固定「← 返回」按鈕，回到三種來源選擇；右側 ✕ 才是關閉整個匯入視窗。返回不藏在可捲動內文中。
- 開啟選單時原表單 inert，支援 Escape、焦點限制及關閉後返回 QR 按鈕；關閉、切換方式、切背景或取消時停止相機及辨識。延後同意相機若選單已關閉，取得的 track 立即停止。
- 表單初始化在顯示前完成；移除延遲 100ms 搶焦點的計時器。觸控裝置不自動叫出鍵盤，避免快速填字或開啟 QR 選單時焦點被拉走。
- 從 iPhone 系統相機開啟的 `/import-chart#DZ1:...` 流程維持原有自動填入／核對，不額外強迫選匯入來源。

本機假資料站可驗證拍照選檔、圖片辨識與儲存；手機網頁內相機需要 HTTPS。另提供獨立 Vercel Preview 供行動裝置測試，不建立／合併正式 PR、不變更 Production。**Preview 沿用既有 Supabase 帳號與資料庫，登入後按儲存會真的新增或修改該帳號的命盤；若只驗收 UI／辨識可核對後按取消。** 自動測試使用隔離假後端與假影像，無正式帳號／客戶資料寫入。

新增 `tests/import-sheet-browser.test.mjs`，在 Chromium／WebKit 以 320×568、390×844、844×390、768×1024、1024×1366 檢查預設收起、來源選擇、capture 區分、取消保留、焦點及 footer 不溢出；另以合成相機串流傳入真正 QR 畫面，驗證掃碼、拒絕權限與延後授權的釋放。這些是瀏覽器模擬測試，不代替實體 iPhone/iPad 的鏡頭與系統選單驗收。

## 正式發布紀錄（2026-12-24）

使用者已在實體 iPhone 確認相機掃碼與匯入正常，並授權建立 PR、合併及部署正式環境。本分支以正式 `44f9061` 整合圖片／本機 OCR 匯入、QR 分享及相機連結匯入；先前 PWA 安全更新與登入重試限制保留，排盤引擎未改。以下「尚未部署／尚未套用」為先前各階段的歷史紀錄；發布結果以本次 PR 與 Vercel Production 狀態為準。

正式 Supabase 在備份結構、clients 的 RLS 設定及政策後，已套用 nullable `birth_source` 與封套格式 CHECK（交易、5 秒 lock timeout、30 秒 statement timeout），並通知 PostgREST 重載 schema。前後總列數均為 778，既有列的 `birth_source` 為 null，兩項原有 RLS 政策未修改。快照僅保留在本機忽略目錄 `.test-artifacts/production-backups/`，不包含客戶明細，也不提交備份至 Git。

本機隔離沙盒只透過明確測試指令啟動，不是正式 API，不會把假會員後端接到正式網站。`public/ocr` 於建置從已鎖定套件準備，排除 PWA 首次 precache。正式 QR 使用開啟該頁的 HTTPS origin，不採用本機區網網址；測試站先前產生的 QR 仍只適用該測試站，正式分享請重新產生。

Vercel 保留原有 cache headers 與 API／遺失資源排除，只在 SPA 明確白名單新增 `/import-chart` → `/index.html`。未使用全域 fallback，避免遺失 JS、未知 API 被回成 HTML。真實 Vercel route transformer 測試涵蓋相機匯入路由。

回滾：重新指派先前正式部署（`44f9061`／Vercel `GwheUDd5pXabSi37MbYLnkVDnCmY`），保留新增的 nullable 欄位及已保存的原始出生資料；不要 DROP 欄位、刪命盤、清除會員瀏覽器資料或撤回 PWA 安全修正。

## iPhone 相機掃碼開啟網站（2026-12-24，本機測試）

新產生的 QR 是 `<目前網站 origin>/import-chart#DZ1:...`，中央仍為「大寶」。內含完整、具 CRC 檢查的出生資料，不是資料庫 UUID，也不需查詢原命主帳號。舊的 `DZ1:...` 純資料 QR 仍可由網站圖片辨識／內建掃描器讀取；已寄出的舊圖不會自動變成相機連結，需重新產圖。

流程：iPhone 相機／行動條碼掃描 → 點開網站 → 未登入先登入 → 自動填入既有新增表單 → 逐項核對、勾選確認 → 儲存或儲存並排盤。保留原有配額、同出生條件重複提示及不覆蓋既有命盤的規則，不因掃碼自動儲存。取消不新增資料。

出生資料放在 URL fragment，不在 query/path，正常 HTTP 請求與 Referer 不包含 fragment。讀取後立即從網址列移除；匯入頁停用 Analytics/SpeedInsights。登入／重新載入接續使用當分頁 sessionStorage，30 分鐘到期，取消、成功與無效輸入即清除；不寫 localStorage，不上傳待核對資料。這不是加密，QR、剪貼簿及瀏覽器仍可接觸資料，請只分享給合適對象。首次開站需網路；已載入的網站圖碼辨識仍支援離線。

解析器只讀取資料、不開啟／fetch QR 的網址；只接受固定 `/import-chart`、無 query/帳密的正式來源或目前測試來源，拒絕任意外站連結、損壞、過長與未知版本。未來 Preview 產生的測試 QR 會指向該 Preview，不能當作永久正式 QR。若設定 `VITE_QR_IMPORT_ORIGIN`，只可用經確認已提供匯入頁的站點，不應提前指向尚未上線此功能的正式站。

### 同一 Wi-Fi 的手機測試

本次隔離站：`http://192.168.0.182:5182/list`（Mac 區網 IP 變更時需重新啟動）。Mac 與 iPhone 必須連同一網路，Mac 保持開機。**在 Mac 也開這個區網網址**，以假帳號登入，開「QR 示範命例」→「命例 QR」，再用 iPhone 相機掃描新圖。不要使用 `127.0.0.1:5180` 產生的圖給手機掃，手機的 loopback 不是這台 Mac。

假帳號 `qr-test@example.invalid`／`QR-local-test-123!`。區網站為 HTTP、只供假資料測試，**禁止輸入正式密碼或真實客戶資料**；不對網際網路發布，不連正式 Supabase、Vercel API，也不修改正式 schema。存檔獨立於 loopback 沙盒：`.test-artifacts/lan-qr/data.json`。

啟動範例（先執行 `npm run build`；只綁定明確的私人 IPv4，不對所有介面監聽）：

```sh
LOCAL_QR_PORT=5182 LOCAL_QR_LAN_HOST=192.168.0.182 LOCAL_QR_DATA_PATH=/absolute/path/to/lan-qr/data.json npm run test:local-qr
```

區網 HTTP 不提供安全來源限定的網站即時相機／剪貼簿功能；本次測的是 **iPhone 系統相機開網站**，PNG 下載與圖片上傳仍可測。正式版本部署後將使用正式 HTTPS；本次未部署。

本次驗證：50 項單元／登入／匯入與完整 App 測試通過（`/tmp/ziwei-qr-link-final-tests.log`，0 skipped）；另 Chromium/WebKit PWA 真實瀏覽器回歸與 iPhone/iPad 尺寸 WebKit 測試通過（`/tmp/ziwei-qr-link-tests.log`）；實際新 QR、舊 DZ1 圖片、壓縮及雙 QR、Worker/OCR 測試見 `/tmp/ziwei-qr-link-image-tests.log`。已以實際區網沙盒登入、產生帶「大寶」的 QR，解碼確認網址指向 `192.168.0.182:5182/import-chart#DZ1:...`。尚未代替使用者完成實體 iPhone 系統相機驗收。Build 通過；TypeScript 仍有先前既存 79 個錯誤，本次新增 link／page 無新增型別錯誤。

## 目前整合與本機測試（2026-12-24）

本次使用 `feature/qr-exchange-integration`，以最新正式 `44f9061` 建立獨立 worktree：`/Users/wuyikuan/.codex/worktrees/ziwei-qr-integration`。舊開發目錄保持原樣；未推送、未部署、未修改正式資料庫或套用 migration。

正式版的手動 PWA 更新、編輯保護、多視窗接管限制、重載熔斷、Auth 限制及 cache headers 均保留；沒有移入舊版 `autoUpdate`／registerSW。只在 custom SW 補入精確限縮的同源 OCR 公共靜態檔 CacheFirst，模型不在 initial precache，也沒有背景下載／重試計時器。App 的儲存成功事件會刷新列表，不依賴即時通知才能看見剛匯入的命盤。

### 開啟本機測試站

先在這台 Mac 的 Chrome 開啟 <http://127.0.0.1:5180/list>，使用以下**虛構測試帳號**（不是正式帳號）：

- 帳號：`qr-test@example.invalid`
- 密碼：`QR-local-test-123!`
- 內建兩筆虛構命例，可用「QR 示範命例」產生中央有「大寶」的 QR，再回列表上傳辨識、核對、另存。
- 新增／修改只存於 `.test-artifacts/local-qr/data.json`（owner-only 權限）；保留跨重啟測試資料，不自動清空。不寄信、不付款、不轉送正式 API，不套用正式 schema。
- 這是 loopback 沙盒，不是測試 Supabase RLS 的替代品；不使用真實會員密碼。iPad 自己的瀏覽器不能用此 Mac 的 `127.0.0.1` 網址。

重新啟動命令：在上述 worktree 執行 `npm run build`，再執行 `npm run test:local-qr`；原生 `npm run dev` 則沿用專案設定的後端，不是隔離沙盒，未核對 migration 前不要拿它做正式會員的匯入儲存測試。

`scripts/local-qr-sandbox.mjs` 只由手動指令啟動，不被 Vite／API／正式 bundle 引用；服務只綁定 `127.0.0.1`，拒絕跨 origin 變更及非 loopback Host，回應套用 connect-src 限制。HTTP／Realtime 均在本機，資料格式異常會停止而不覆寫舊資料。測試檔 `tests/qr-local-app.integration.test.mjs` 使用獨立暫存資料，驗證完整頁面的產碼、下載、上傳、人工確認、重複判斷、儲存與重新讀取。

正式上線仍須另取得同意、備份 schema 並核對／套用本文件後述新增欄位 migration；本機沙盒成功不代表正式 migration 或 iPad 實機驗收已完成。

### 本次重新整合驗證結果

- **123 項通過、0 失敗、0 skipped**。完整輸出：`/tmp/ziwei-qr-integration-final-tests.log`。涵蓋 Chromium／WebKit 完整頁面產碼、下載、直接上傳、不核對禁止儲存、重複命例不覆蓋、另存後立即顯示及重開讀取；測試資料與使用者本機沙盒各用獨立儲存檔。
- 實際帶「大寶」圖碼、附於完整命盤圖片、JPEG 壓縮、雙 QR、離線 QR、Tesseract WASM 中／英文辨識均通過。相機授權、HEIC、系統分享仍需實體 iPad 驗收。
- 保留的 PWA 測試包含多視窗同時確認、未儲存筆記／論命阻擋更新、實際舊版 SW 過渡、離線／503／缺快取及各 300 秒閒置。兩引擎 0 自動重載；閒置 Chromium 只有 1 次原生 SW 檢查，WebKit 0 請求。
- Production build 及 node config 型別檢查通過。App TypeScript 仍為基準相同的 79 個既有 diagnostics，無新增 exchange／PWA diagnostics；npm audit 仍為基準相同的 32 項，沒有任意升級其他功能依賴。
- 排盤引擎、PWA 更新控制／熔斷／診斷、Auth 保護與 Vercel cache headers 檔案和 `44f9061` 一致；custom SW 僅新增有界限的公共 OCR 檔案路由。OCR 靜態檔約 56 MB，不進首次 precache；主 JS 3,929,204 bytes，低於原有 4 MiB precache 單檔上限。
- 本機 Chrome 已實際登入虛構帳號、目視核對中央「大寶」QR 及分享按鈕，並把列表頁留供使用者測試。截圖位於 `.test-artifacts/results/qr-local-{chromium,webkit}-{share,saved}.png`。
- 原開發目錄與 Git 索引未重設。本分支尚未 commit／推送／建立 PR；未進行任何正式部署、migration、RLS 或會員資料修改。

本功能在既有 React／Vite PWA 中讀取出生資料，交給原 ZiWeiEngine 重新排盤，不匯入星曜、宮位、四化或運限結果。QR Code 中央為白底黑字「大寶」，預設匿名。照片及 OCR 原文只留在目前頁面記憶體，不上傳、不寫進命例資料表。

## 操作

1. 列表按「圖片／QR 匯入」（或新增命盤），直接顯示圖片匯入區，不需再點標題展開。按「選擇命盤圖片／QR Code」或「拍照」提供圖片。
2. 選圖、拖放、貼上圖片，或在手機選相簿／拍照。相機 QR 掃描需要 HTTPS、使用者授權；對準後按「掃描目前畫面」，可關閉預覽。
3. 按「開始辨識」。先掃描命例 QR；沒有支援的 QR 才在裝置執行 OCR。有多張 QR 時先選命例；損壞或不支援版本會報錯，可明確選擇改用 OCR。
4. 核對原圖、候選日期及辨識文字；必要時修改文字再解析。按「填入下方命例表單並核對」，修正姓名、性別、曆法、日期與時間。
5. 干支年必須選對西元年；閏月由現有萬年曆月份選單提供。分鐘未知請選「只知道小時，分鐘未知」；只有時辰請選「只知道十二時辰」。子時仍須確認早子或晚子，系統不代猜。
6. 勾選已核對後按「儲存」或「儲存並排盤」。相同出生條件會提示，不自動合併或覆蓋。可明確建立新命例，或使用既有命例。

姓名可空白，列表顯示「匿名命例」。辨識不完整時不預設性別或出生時間。真太陽時／校正後時間不能直接儲存，必須改填原始出生時間並確認。代表時間只用於原引擎計算，不冒充原始時分；列表、個人資料及網頁圖片會標明未知精確度。

在單人命盤按「命例 QR」可匿名／具名分享、複製圖片、儲存 PNG；平台支援時可系統分享。合盤提供 A／B 各自的 QR。分享採已儲存資料，不採臨時切換的試算時辰。

手動截圖或白板匯出時，可選「在命盤圖片中附加命例 QR Code」。預設不附加，既有無 QR 圖片格式不變。附加區域增加在圖片下方，不覆蓋十二宮或出生資料；合盤附兩張 QR。試算時辰尚未還原時，不允許把已存資料的 QR 附加到不同時辰圖片。QR 匿名只移除 QR 內姓名，不會遮掉原命盤畫面上的姓名。

## 技術與費用

| 用途 | 套件 | 授權 | 說明 |
| --- | --- | --- | --- |
| 本機 OCR | tesseract.js 7.0.0／tesseract.js-core | Apache-2.0 | Web Worker、WASM，繁中／簡中／英文模型 |
| 語言模型 | @tesseract.js-data/chi_tra、chi_sim、eng 1.0.0 | npm 封裝 MIT／原始模型 Apache-2.0 | 使用 4.0.0_best_int，隨本站部署 |
| 產 QR | qrcode 1.5.4 | MIT | H 容錯、四模組留白、整數像素、中央標誌 |
| 掃 QR | jsqr 1.4.0 | Apache-2.0 | inline worker、反色辨識、遮罩及重疊分區掃描 |
| TS 型別 | @types/qrcode 1.5.6 | MIT | 僅開發相依 |

沒有 AI API、辨識費或使用者金鑰。首次 OCR 要下載本站靜態 worker／WASM／語言模型；圖片不隨請求傳送。這些檔案使用既有網站的儲存與流量配額，不承諾代管平台永遠免費。PWA 以同源 CacheFirst 快取已用資源，未首次載入模型前不能離線 OCR；儲存空間被系統清掉後需重載。QR 產生與解碼完全本機，App 資源載入後可離線使用，不靠中央資料庫或帳號查詢。

`npm run prepare:ocr` 從 npm 已安裝套件複製資源至 `public/ocr`，不從 CDN 取客戶圖片或執行雲端辨識。`predev`／`prebuild` 自動執行。大模型不放進初始 PWA precache，避免首次安裝大量下載。取消／逾時會結束辨識 worker；關閉／隱藏相機會停止軌道。

## 交換模型 v1

```json
{
  "format": "dabao.ziwei.birth",
  "version": 1,
  "name": null,
  "gender": "女",
  "date": {"calendar":"solar","year":1985,"month":6,"day":15,"leap":false},
  "time": {"kind":"clock","hour":14,"minute":30},
  "timeBasis": "original"
}
```

- `name`：null 或最多 60 字；匿名永遠為 null。不放命盤 UUID、帳號、電話、email、備註或隨機 ID。
- `gender`：男／女，缺漏需補齊。
- `date.calendar`：solar／lunar；模型中的年份一律是西元紀年。民國輸入在解析時加 1911，只有干支時保留候選、不猜世紀。
- `leap`：國曆固定 false；農曆須通過既有 birthDate 萬年曆驗證閏月與月日。
- `time`：`{"kind":"clock","hour":14,"minute":null}` 表示分鐘未知，與 00 分不同；或 `{"kind":"branch","branch":"未","zi":null}`。子時 zi 為 early／late，未確定可解析但不能直接排盤。
- `timeBasis`：original／corrected／unknown。後兩種可承載資料，但必須人工確認原始時間後才適配引擎。沒有新增出生地、真太陽時或時區校正規則，因為現有引擎不接受這些設定。
- 日期、整數、字串長度、欄位名稱、枚舉都嚴格驗證，不接受外加可執行內容或網址。無效資料不寫入；適配後只傳既有六個排盤參數。

## QR 緊湊編碼

```
DZ1:<base64url(UTF-8(JSON tuple))>:<8 位小寫 CRC32>
```

tuple 固定 11 項：

| 索引 | 內容 |
| --- | --- |
| 0 | name，匿名 null |
| 1 | gender：0 女、1 男 |
| 2 | calendar：0 國曆、1 農曆 |
| 3、4、5 | 西元紀年年、月、日 |
| 6 | leap：0 否、1 是 |
| 7 | time kind：0 時分、1 時辰 |
| 8 | 小時 0–23，或地支索引 0–11（子起） |
| 9 | 分鐘 0–59／null，或子時 0 早、1 晚、null 未定（非子必須 null） |
| 10 | timeBasis：0 original、1 corrected、2 unknown |

範例 tuple `[null,0,0,1985,6,15,0,0,14,30,0]`：

```
DZ1:W251bGwsMCwwLDE5ODUsNiwxNSwwLDAsMTQsMzAsMF0:adbe9e91
```

CRC32 使用標準多項式 0xedb88320、初始及最後 XOR 0xffffffff，計算解碼後 UTF-8 bytes。它檢查意外損壞，**不是簽章、身分驗證或加密**；合法 QR 也必須人工核對。相同內容會產生相同碼。非本格式不採用、不開網址；DZ 未知版本明確拒絕，不能猜測未來欄位。上限 4096 字元；單圖最多回收 8 種不同內容。

## 模組與資料庫

- `src/logic/exchange/model.ts`：模型、驗證、引擎適配、原始精確度標示。
- `codec.ts`：緊湊格式及完整性檢查；`qr.ts`：黑白大寶 QR、附加圖片區域。
- `textParser.ts`：繁簡、民國、干支、月日、時辰及歧義解析，不依賴廠商版面。
- `imageImport.ts`、`imageWorker.ts`、`ocrWorker.ts`：解碼、預處理、取消與本機辨識。
- `ImageImportPanel.tsx`、`QRShareModal.tsx`：共用入口、預覽、選取及分享；確認及儲存沿用 AddChartModal、saveClient。

新增 migration：`supabase/migrations/202612020001_birth_source_exchange.sql`。只在 clients 加入 nullable jsonb `birth_source`、大小／封套 CHECK 與註解，不改原出生欄位、不刪資料、不改 RLS 或權限。舊命例欄位為 null，仍即時可產 QR。新命例原輸入儲存在這個欄位，既有數字欄位仍是引擎計算值；兩者不一致時阻止分享／產圖，要求重新核對，不能靜默變成精確時間。

**部署順序：**先備份 schema、套用 migration、確認 PostgREST schema reload，再發布前端／API。未套用時儲存會明確失敗，不會丟棄原始精確度假裝成功。回復只需回到前版程式；保留新增 nullable 欄位與資料，不 DROP 欄位、不刪客戶。migration 可重跑，已在隔離 PostgreSQL 測試保留原列與錯誤資料拒絕。

既有諮詢 PNG API 保持 v1 路徑、驗證、2560×1920 與無 QR 格式；產圖會讀入可用的原始精確度。既有回應數字出生欄位仍是引擎代表值；若原生 App 需要在選盤介面顯示未知分鐘，需另行擴充該介面的精確度支援，本次未修改原生 App。source_revision 也包含非空 birth_source，避免原始資訊變更卻沿用舊圖片。

## 平台限制及樣本

PNG／JPG／WEBP 可用；HEIC／其他原生格式由瀏覽器實際解碼能力決定，不能解碼時提示改用 JPG／PNG，不偷偷送雲端轉檔。SVG、動畫 GIF 不接受；檔案上限 20 MB、解碼尺寸上限 4000 萬像素，預處理長邊最多 2400 像素。小 QR、失焦、反光、低解析、手寫及縱排文字無法保證辨識，請裁切清楚的出生資料區或手動補正。

Tesseract 不是付費視覺語意模型，不可能保證任意命盤版面均準確。多組日期／性別／時間、混淆字元（如 3O）會要求核對，不能保證 OCR 認錯但仍合法的數字被自動發現，所以確認不可跳過。出生時間散落多行／特殊縮寫也可能需修正辨識文字。

尚待實機：iPad Chrome／Safari 的相簿、HEIC、相機權限、ClipboardItem、原生分享及長時間記憶體；未把桌面 headless 結果當成 iPad 實機通過。

尚需虛構或遮蔽個資的實際樣本：文墨天機各種版面、其他排盤軟體、紙本掃描／拍照、手寫、旋轉／反光／模糊圖、國農曆並列、原始／真太陽時並列、早晚子與閏月、通訊軟體實際壓縮後圖片。本次不宣稱已完整支援尚未取得的第三方樣本。

## 驗證指令

```sh
npm ci
npm run build
node --experimental-strip-types --test tests/*.test.mjs
# 實際 browser 測試：先另建測試用 HTML bundle，不會放入正式 dist
node scripts/build-exchange-test.mjs
npx vite preview --outDir .test-artifacts/exchange-web --host 127.0.0.1 --port 5177
# 另一個 terminal，指定獨立 headless shell；無路徑時 browser 整合會明確 skipped
EXCHANGE_TEST_ORIGIN=http://127.0.0.1:5177 CONSULTATION_CHROME_EXECUTABLE=/absolute/path/to/chrome-headless-shell node --test tests/exchange-browser.test.mjs
```

測試皆使用虛構資料、隔離資料庫及獨立測試瀏覽器，不重設正式帳號、不寫入真實客戶、不將圖片上傳第三方。

### 本次實測紀錄（2026-12-02）

- 完整測試：109 項通過、0 失敗、0 skipped，包含真正 Chromium QR／Tesseract WASM、完整本命盤附碼後重新讀取、JPEG 壓縮、雙 QR、離線 QR、取消辨識及隔離 PostgreSQL migration 重跑。
- Production build 通過。原工作目錄部分檔案為 iCloud 尚未下載狀態，因此在相同基線的隔離副本安裝依賴並核對修改檔後驗證，未覆寫原目錄的依賴。
- ZiWeiEngine 原檔雜湊與基線一致，未修改安星／四化／運限算法。
- 全專案 TypeScript 檢查仍有既有 79 筆診斷；與基線比對沒有新增診斷，不能宣稱全專案型別檢查通過。
- runtime audit 仍有既有 react-router／react-router-dom／ws 警示；沒有為此任意升級其他功能依賴。本次新增 OCR／QR 套件未列於 runtime audit 警示。
- 尚未套用正式 migration、PR 或部署，正式網站不會因本機開發自動更新。尚未完成 iPad 實機與第三方實際命盤樣本驗收。
- 原工作目錄 Git index 異常出現大量刪除標記，但來源檔仍在；未將這些刪除提交或重設。提交前必須先確認並處理索引，避免誤刪既有專案。

2026-12-03 操作修正：移除匯入區的收合步驟，開啟新增命盤即顯示選圖、拍照、貼上與相機掃描。整合測試以觸控視窗直接點選圖按鈕、開啟原生檔案選擇器並選取虛構 QR 圖，再確認辨識結果填入表單；完整 109 項測試再度通過、無失敗或略過。觸控模擬不代表 iPad 相機實機已驗收。

參考：[Tesseract 本機資源設定](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md)、[qrcode](https://github.com/soldair/node-qrcode)、[jsQR](https://github.com/cozmo/jsQR)。

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { imageCanvas, readImageQR, recognizeBirthImage, recognizeOCR } from '../../logic/exchange/imageImport';
import { draftFromQR, parseBirthText, type ImportDraft } from '../../logic/exchange/textParser';
import { birthTimeLabel, type BirthExchange } from '../../logic/exchange/model';

type Mode = 'choose' | 'photo' | 'image' | 'scan';
export function ImageImportPanel({ onDraft, onClose }: {
  onDraft: (draft: ImportDraft, index: number) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>('choose');
  const [preview, setPreview] = useState(''), [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(''), [error, setError] = useState('');
  const [draft, setDraft] = useState<ImportDraft | null>(null), [index, setIndex] = useState('');
  const [choices, setChoices] = useState<BirthExchange[]>([]), [camera, setCamera] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false), [videoReady, setVideoReady] = useState(false);
  const dialog = useRef<HTMLDivElement>(null), fileInput = useRef<HTMLInputElement>(null), photoInput = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null), urlRef = useRef('');
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null);
  const operation = useRef(0), cameraRequest = useRef(0), alive = useRef(true);
  const stop = () => {
    cameraRequest.current++;
    stream.current?.getTracks().forEach(t => t.stop()); stream.current = null;
    setCamera(false); setCameraStarting(false); setVideoReady(false);
  };
  useEffect(() => {
    alive.current = true;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return () => {
      alive.current = false; cameraRequest.current++; operation.current++;
      abortRef.current?.abort(); stream.current?.getTracks().forEach(t => t.stop());
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  const pick = (f: File) => {
    operation.current++; abortRef.current?.abort(); stop();
    setBusy(false); setError(''); setDraft(null); setChoices([]); setIndex('');
    setMode(current => current === 'photo' ? 'photo' : 'image');
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = URL.createObjectURL(f); setPreview(urlRef.current); setFile(f);
  };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
      if (f) { e.preventDefault(); pick(f); }
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  useEffect(() => {
    if (!camera || !video.current || !stream.current) return;
    const request = cameraRequest.current;
    video.current.srcObject = stream.current;
    void video.current.play().catch(() => { if (alive.current && request === cameraRequest.current) setError('相機預覽無法播放，請關閉相機後再試。'); });
  }, [camera]);
  const reset = () => {
    operation.current++; abortRef.current?.abort(); stop();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = ''; setPreview(''); setFile(null); setDraft(null); setIndex('');
    setChoices([]); setError(''); setProgress(''); setBusy(false); setMode('choose');
  };
  const accept = (value: ImportDraft) => { setDraft(value); setIndex(value.dates.length === 1 ? '0' : ''); };
  const recognize = async (ocrOnly = false) => {
    if (!file) return;
    const token = ++operation.current; abortRef.current?.abort();
    const controller = new AbortController(); abortRef.current = controller;
    setBusy(true); setError(''); setChoices([]);
    try {
      const canvas = await imageCanvas(file);
      if (!alive.current || operation.current !== token) return;
      const value = await (ocrOnly ? recognizeOCR : recognizeBirthImage)(canvas, controller.signal, message => {
        if (alive.current && operation.current === token) setProgress(message);
      });
      if (alive.current && operation.current === token) accept(value);
    } catch (failure) {
      if (!alive.current || operation.current !== token) return;
      if ((failure as Error).name !== 'AbortError') setError((failure as Error).message);
      if ((failure as { charts?: BirthExchange[] }).charts) setChoices((failure as { charts: BirthExchange[] }).charts);
    } finally { if (alive.current && operation.current === token) setBusy(false); }
  };
  const startCamera = async () => {
    setMode('scan'); setError(''); setCameraStarting(true);
    const request = ++cameraRequest.current;
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('secure-context');
      const acquired = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (!alive.current || request !== cameraRequest.current || document.hidden) {
        acquired.getTracks().forEach(t => t.stop()); return;
      }
      stream.current = acquired; setCamera(true);
    } catch (failure) {
      if (alive.current && request === cameraRequest.current) setError((failure as Error).message === 'secure-context'
        ? '掃 QR Code 需要 HTTPS 與相機支援；請改用拍照或選圖，或開啟 HTTPS 測試網址。'
        : (failure as Error).name === 'NotAllowedError'
          ? '相機權限未開啟，請於瀏覽器設定允許相機後再試，或改用拍照／選圖。'
          : '無法開啟相機，請確認相機沒有被其他 App 佔用，或改用拍照／選圖。');
    } finally { if (alive.current && request === cameraRequest.current) setCameraStarting(false); }
  };
  const scanCamera = async () => {
    if (!video.current?.videoWidth || busy) return;
    const token = ++operation.current; abortRef.current?.abort();
    const controller = new AbortController(); abortRef.current = controller;
    setBusy(true); setProgress('正在辨識 QR Code…'); setError('');
    try {
      const canvas = document.createElement('canvas'), ratio = Math.min(1, 1600 / video.current.videoWidth);
      canvas.width = Math.round(video.current.videoWidth * ratio); canvas.height = Math.round(video.current.videoHeight * ratio);
      canvas.getContext('2d')!.drawImage(video.current, 0, 0, canvas.width, canvas.height);
      const result = await readImageQR(canvas, controller.signal);
      if (!alive.current || operation.current !== token) return;
      if (result.charts.length === 1) { accept(draftFromQR(result.charts[0])); stop(); }
      else if (result.charts.length > 1) { setChoices(result.charts); stop(); }
      else setError(result.errors.join('；') || '尚未讀到命例 QR Code，請對準後再按掃描。');
    } catch (failure) {
      if (alive.current && operation.current === token && (failure as Error).name !== 'AbortError') setError((failure as Error).message);
    } finally { if (alive.current && operation.current === token) setBusy(false); }
  };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); return; }
    if (event.key !== 'Tab') return;
    const nodes = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), textarea:not(:disabled), input:not(:disabled):not([type="file"])') || [])]
      .filter(node => node.getClientRects().length > 0);
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  const photo = () => { setMode('photo'); photoInput.current?.click(); };
  const chooseImage = () => { setMode('image'); fileInput.current?.click(); };
  const title = mode === 'choose' ? 'QR Code 匯入' : mode === 'photo' ? '拍照匯入' : mode === 'image' ? '選圖匯入' : '掃 QR Code';
  const buttonClass = 'w-full min-h-14 rounded-xl border border-blue-200 bg-white px-4 py-3 text-left text-base text-blue-700 font-medium';
  return <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onKeyDown={keyDown}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-label="QR Code 匯入" className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92dvh] flex flex-col overflow-hidden">
      <header className="shrink-0 flex items-center justify-between border-b p-4 gap-2">
        {mode !== 'choose' && <button type="button" aria-label="返回選擇匯入方式" onClick={reset} className="min-h-11 shrink-0 px-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-medium">← 返回</button>}
        <h2 className={`font-bold text-lg flex-1 ${mode !== 'choose' ? 'text-center' : ''}`}>{title}</h2>
        <button type="button" aria-label="關閉 QR Code 匯入" onClick={onClose} className="min-h-11 min-w-11 text-xl rounded-lg">✕</button>
      </header>
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto min-h-0 space-y-4">
        <input ref={fileInput} aria-label="命盤圖片" type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/heif" className="hidden" onChange={e => { if (e.target.files?.[0]) pick(e.target.files[0]); e.target.value = ''; }}/>
        <input ref={photoInput} aria-label="拍照匯入命盤" type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { if (e.target.files?.[0]) pick(e.target.files[0]); e.target.value = ''; }}/>
        {mode === 'choose' ? <>
          <p className="text-sm text-slate-600">選擇匯入方式。辨識後會先讓你核對，不會直接儲存命盤。</p>
          <button type="button" className={buttonClass} onClick={photo}>拍照<span className="block text-xs text-slate-500 mt-1">拍下紙本或另一個畫面上的命盤</span></button>
          <button type="button" data-testid="select-chart-image" className={buttonClass} onClick={chooseImage}>選圖<span className="block text-xs text-slate-500 mt-1">從相簿或檔案選擇命盤圖片、QR Code</span></button>
          <button type="button" className={buttonClass} onClick={startCamera}>掃 QR Code<span className="block text-xs text-slate-500 mt-1">開啟相機，對準命例 QR Code</span></button>
        </> : <>
          <p className="text-xs text-slate-500">辨識在此裝置進行，不上傳命盤圖片；確認填入前不會改動原表單。</p>
          {mode !== 'scan' && <>
            <button type="button" data-testid="select-chart-image" onClick={mode === 'photo' ? photo : chooseImage} className="w-full min-h-11 p-3 rounded-lg bg-blue-600 text-white font-bold">{mode === 'photo' ? '重新拍照' : '重新選圖'}</button>
            {!file && <p className="text-sm text-slate-500">尚未選擇圖片，可重新選擇或返回。</p>}
          </>}
          {mode === 'scan' && <>
            {cameraStarting && <p role="status">正在開啟相機…</p>}
            {camera ? <>
              <video ref={video} playsInline muted onLoadedData={() => setVideoReady(true)} className="w-full max-h-[40dvh] rounded-lg bg-black object-contain"/>
              <p className="text-sm text-slate-600">請對準 QR Code，再按下方「掃描」。</p>
              <button type="button" disabled={busy || !videoReady} onClick={scanCamera} className="w-full min-h-12 bg-blue-600 text-white rounded-lg disabled:opacity-50">掃描</button>
              <button type="button" onClick={stop} className="min-h-11 text-blue-700">關閉相機</button>
            </> : !cameraStarting && !draft && !choices.length && <button type="button" onClick={startCamera} className="w-full min-h-11 border rounded-lg">重新開啟相機</button>}
          </>}
          {preview && <img src={preview} alt="待辨識的原始命盤" className="max-h-64 mx-auto object-contain"/>}
          {file && <button type="button" disabled={busy} onClick={() => recognize()} className="w-full min-h-11 bg-blue-600 text-white rounded-lg p-3 disabled:opacity-50">開始辨識</button>}
          {busy && <div role="status" className="text-sm">{progress}<button type="button" className="ml-3 underline min-h-11" onClick={() => { operation.current++; abortRef.current?.abort(); setBusy(false); setProgress('已取消'); }}>取消辨識</button></div>}
          {error && <p role="alert" className="text-sm text-red-700">{error}{file && <button type="button" disabled={busy} onClick={() => recognize(true)} className="underline ml-2 min-h-11">改用本機文字辨識</button>}</p>}
          {choices.map((value, i) => <button type="button" key={i} onClick={() => { accept(draftFromQR(value)); setChoices([]); }} className="block w-full min-h-11 border rounded-lg p-3 text-sm">命例 {i + 1}：{value.name || '匿名'}／{value.gender}／{value.date.year}-{value.date.month}-{value.date.day}／{birthTimeLabel(value)}</button>)}
          {draft && <div className="space-y-3">
            <p className="text-sm font-bold">辨識結果需核對，尚未儲存</p>
            {draft.warnings.map((message, i) => <p key={i} className="text-xs text-amber-800">{message}</p>)}
            {draft.text && <label className="block text-sm">辨識文字（可修正後重新解析）<textarea aria-label="辨識文字" value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} className="w-full h-28 border rounded p-2"/><button type="button" onClick={() => accept(parseBirthText(draft.text))} className="min-h-11 underline text-blue-700">重新解析文字</button></label>}
            <select aria-label="選擇辨識的出生日期" value={index} onChange={e => setIndex(e.target.value)} className="min-h-11 border rounded p-2 w-full text-base"><option value="">{draft.dates.length ? '請選出生日期' : '日期未辨識，請於表單補充'}</option>{draft.dates.map((date, i) => <option value={i} key={i}>{date.calendar === 'lunar' ? '農曆' : '國曆'} {date.label}</option>)}</select>
            <button type="button" disabled={draft.dates.length > 1 && index === ''} onClick={() => onDraft(draft, index === '' ? -1 : Number(index))} className="w-full min-h-12 bg-blue-600 p-3 rounded-lg font-medium text-white disabled:opacity-40">填入命盤表單並核對</button>
          </div>}
        </>}
      </div>
    </div>
  </div>;
}

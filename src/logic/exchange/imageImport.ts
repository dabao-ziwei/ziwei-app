import { decodeExchangeQR } from './link';
import type { BirthExchange } from './model';
import { draftFromQR, parseBirthText, type ImportDraft } from './textParser';
import BirthQRWorker from './imageWorker.ts?worker&inline';

export async function imageCanvas(file:File):Promise<HTMLCanvasElement>{
  if(file.size>20*1024*1024)throw new Error('圖片請小於 20 MB');
  if(!/^image\//.test(file.type)||/svg|gif/.test(file.type))throw new Error('請選 PNG、JPG、WEBP，或瀏覽器可解碼的靜態圖片');
  const url=URL.createObjectURL(file);
  try{const image=new Image();image.src=url;await image.decode();if(image.naturalWidth*image.naturalHeight>40000000)throw new Error('圖片超過 4000 萬像素，請先縮小');
    const ratio=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');
    canvas.width=Math.round(image.naturalWidth*ratio);canvas.height=Math.round(image.naturalHeight*ratio);
    const ctx=canvas.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);return canvas;
  }catch(e){if(e instanceof Error && e.message.includes('像素'))throw e;throw new Error('此圖片無法解碼；HEIC 支援取決於瀏覽器，請改存為 JPG 或 PNG');}
  finally{URL.revokeObjectURL(url);}
}
export async function readImageQR(canvas:HTMLCanvasElement, signal:AbortSignal):Promise<{charts:BirthExchange[];errors:string[]}> {
  const worker=new BirthQRWorker();
  const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height);
  const codes=await new Promise<string[]>((resolve,reject)=>{
    let timer:ReturnType<typeof setTimeout>;
    const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);worker.terminate();};
    const abort=()=>{clean();reject(new DOMException('已取消','AbortError'));};
    if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>{clean();reject(new Error('QR Code 掃描逾時，請裁切至 QR 區域後再試'));},20000);
    worker.onmessage=e=>{clean();resolve(e.data);};worker.onerror=()=>{clean();reject(new Error('圖片掃描失敗，請重新選圖'));};
    worker.postMessage({pixels:pixels.data,width:canvas.width,height:canvas.height},[pixels.data.buffer]);
  });
  const charts:BirthExchange[]=[],errors:string[]=[];
  for(const code of codes){if(!code.startsWith('DZ')&&!/^https?:\/\//.test(code))continue;try{charts.push(decodeExchangeQR(code,window.location.origin));}catch(e){errors.push((e as Error).message);}}
  return {charts,errors};
}
export async function recognizeBirthImage(canvas:HTMLCanvasElement, signal:AbortSignal,onProgress:(message:string)=>void):Promise<ImportDraft>{
  onProgress('正在檢查命例 QR Code…');
  const qr=await readImageQR(canvas,signal);
  if(qr.charts.length===1)return draftFromQR(qr.charts[0]);
  if(qr.charts.length>1)throw Object.assign(new Error('圖片有多張命例 QR Code，請選擇要匯入的命例'),{charts:qr.charts});
  if(qr.errors.length)throw new Error(qr.errors.join('；')+'。請重新取得完整 QR 圖片，或切換為文字辨識。');
  return recognizeOCR(canvas,signal,onProgress);
}
export async function recognizeOCR(canvas:HTMLCanvasElement,signal:AbortSignal,onProgress:(s:string)=>void):Promise<ImportDraft>{
  onProgress('載入本機 OCR（首次需下載本站辨識資源）…');
  if(signal.aborted)throw new DOMException('已取消','AbortError');
  const image=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('無法準備辨識圖片')),'image/png'));
  // Owning worker wraps the SDK's nested worker so cancel/timeout also stops
  // initialization (the SDK does not expose its handle until initialization ends).
  const worker=new Worker(new URL('./ocrWorker.ts',import.meta.url),{type:'module'});
  return new Promise<ImportDraft>((resolve,reject)=>{
    let timer:ReturnType<typeof setTimeout>;
    const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);worker.terminate();};
    const abort=()=>{clean();reject(new DOMException('已取消','AbortError'));};
    if(signal.aborted)return abort();signal.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>{clean();reject(new Error('本機辨識逾時，請裁切出生資料區或改用更清楚的圖片'));},120000);
    worker.onerror=()=>{clean();reject(new Error('此瀏覽器無法載入本機 OCR，請檢查 WASM／Worker 支援或改為手動輸入'));};
    worker.onmessage=e=>{const m=e.data;if(m.error){clean();reject(new Error(m.error));}else if(typeof m.text==='string'){
      clean();const draft=parseBirthText(m.text);draft.warnings.unshift(`本機 OCR 可信度 ${Math.round(m.confidence)}%，請逐項核對；不保證手寫或模糊圖片正確`);resolve(draft);
    }else onProgress(`本機文字辨識 ${m.progress||0}%（${m.status==='recognizing text'?'讀取文字':'準備資源'}）`);};
    worker.postMessage(image);
  });
}

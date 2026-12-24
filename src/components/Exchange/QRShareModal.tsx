import { useEffect, useState } from 'react';
import type { Client } from '../../db';
import { downloadImage, renderBirthQR } from '../../logic/exchange/qr';

export function QRShareModal({client,onClose}:{client:Client;onClose:()=>void}) {
  const [includeName,setIncludeName]=useState(false),[preview,setPreview]=useState(''),[blob,setBlob]=useState<Blob|null>(null),[status,setStatus]=useState('');
  useEffect(()=>{let active=true,url='';setBlob(null);setPreview('');setStatus('');
    renderBirthQR(client,includeName).then(canvas=>new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('無法產生圖片')),'image/png'))).then(b=>{
      if(!active)return;url=URL.createObjectURL(b);setPreview(url);setBlob(b);
    }).catch(e=>{if(active)setStatus(e.message);});return()=>{active=false;if(url)URL.revokeObjectURL(url);};
  },[client,includeName]);
  const copy=async()=>{try{if(blob){await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);setStatus('已複製 QR Code 圖片');}}catch{setStatus('此瀏覽器不支援複製圖片，請改用儲存 PNG');}};
  const share=async()=>{if(!blob)return;try{await navigator.share({files:[new File([blob],'大寶_命例QR.png',{type:'image/png'})],title:'大寶命例分享'});}catch(e){if((e as Error).name!=='AbortError')setStatus('分享未完成，請改用儲存 PNG');}};
  return <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="命例分享">
    <div className="bg-white rounded-2xl shadow-xl p-5 max-w-md w-full max-h-[95dvh] overflow-auto space-y-4">
      <div className="flex justify-between"><h2 className="font-bold text-lg">命例分享 QR Code</h2><button onClick={onClose} aria-label="關閉命例分享">✕</button></div>
      <fieldset className="flex gap-4 text-sm"><legend className="sr-only">分享姓名設定</legend><label><input type="radio" checked={!includeName} onChange={()=>setIncludeName(false)}/> 匿名分享（預設）</label><label><input type="radio" checked={includeName} onChange={()=>setIncludeName(true)}/> 包含命主姓名</label></fieldset>
      {preview?<img src={preview} alt="中央為大寶字樣的命例 QR Code" className="w-full"/>:<p className="text-sm text-slate-500">{status||'產生 QR Code…'}</p>}
      <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-lg">可用 iPhone 相機掃描開啟網站，登入並核對後匯入；首次開啟需網路。網站內仍可離線辨識圖碼。QR 含出生資料（非加密），匿名不代表完全去識別化，請確認分享對象。不包含備註、聯絡方式或諮詢紀錄。</p>
      <div className="flex flex-wrap gap-2 text-sm"><button disabled={!blob} onClick={copy} className="border rounded-lg p-2 disabled:opacity-40">複製圖片</button><button disabled={!blob} onClick={()=>blob&&downloadImage(blob,'大寶_命例QR.png')} className="bg-blue-600 text-white rounded-lg p-2 disabled:opacity-40">儲存 PNG</button>{blob&&navigator.canShare?.({files:[new File([blob],'大寶_命例QR.png',{type:'image/png'})]})&&<button onClick={share} className="border rounded-lg p-2">系統分享</button>}</div>
      {status&&<p role="status" className="text-sm text-slate-600">{status}</p>}
    </div>
  </div>;
}
export interface QRExportOptions {appendQR:boolean;includeName:boolean}
export function ExportOptionsModal({onClose,onExport}:{onClose:()=>void;onExport:(options:QRExportOptions)=>Promise<void>}) {
  const [appendQR,setAppendQR]=useState(false),[includeName,setIncludeName]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <div className="fixed inset-0 z-[110] bg-black/50 p-4 flex items-center justify-center" role="dialog" aria-modal="true" aria-label="命盤匯出選項"><div className="bg-white p-5 rounded-2xl shadow-xl max-w-sm w-full space-y-4">
    <h2 className="text-lg font-bold">命盤圖片匯出</h2><label className="flex gap-2 text-sm"><input type="checkbox" checked={appendQR} onChange={e=>setAppendQR(e.target.checked)}/>在命盤圖片中附加命例 QR Code</label>
    {appendQR&&<><label className="block text-sm"><input type="checkbox" checked={includeName} onChange={e=>setIncludeName(e.target.checked)}/> QR Code 包含命主姓名（預設匿名）</label><p className="text-xs text-amber-800">QR Code 包含出生資料，匿名不代表完全去識別化。只會匿名 QR 內容，不會隱藏原命盤畫面上的姓名。</p></>}
    {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}<div className="flex justify-end gap-3"><button disabled={busy} onClick={onClose}>取消</button><button disabled={busy} onClick={async()=>{setBusy(true);try{await onExport({appendQR,includeName});onClose();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}} className="rounded-lg bg-blue-600 text-white p-2 disabled:opacity-50">{busy?'產生圖片…':'匯出圖片'}</button></div>
  </div></div>;
}

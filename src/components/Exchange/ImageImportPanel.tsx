import { useEffect, useRef, useState } from 'react';
import { imageCanvas, readImageQR, recognizeBirthImage, recognizeOCR } from '../../logic/exchange/imageImport';
import { draftFromQR, parseBirthText, type ImportDraft } from '../../logic/exchange/textParser';
import { birthTimeLabel, type BirthExchange } from '../../logic/exchange/model';

export function ImageImportPanel({onDraft}:{onDraft:(draft:ImportDraft,index:number)=>void}){
  const [preview,setPreview]=useState(''),[file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[draft,setDraft]=useState<ImportDraft|null>(null),[index,setIndex]=useState(''),[choices,setChoices]=useState<BirthExchange[]>([]),[camera,setCamera]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const abortRef=useRef<AbortController|null>(null),urlRef=useRef(''),video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),operation=useRef(0),cameraRequest=useRef(0),alive=useRef(true);
  const stop=()=>{cameraRequest.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setCamera(false);};
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;cameraRequest.current++;operation.current++;abortRef.current?.abort();stream.current?.getTracks().forEach(t=>t.stop());if(urlRef.current)URL.revokeObjectURL(urlRef.current);};},[]);
  const pick=(f:File)=>{operation.current++;abortRef.current?.abort();stop();setBusy(false);setError('');setDraft(null);setChoices([]);setIndex('');if(urlRef.current)URL.revokeObjectURL(urlRef.current);urlRef.current=URL.createObjectURL(f);setPreview(urlRef.current);setFile(f);};
  useEffect(()=>{const paste=(e:ClipboardEvent)=>{const f=[...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'));if(f){e.preventDefault();pick(f);}};window.addEventListener('paste',paste);return()=>window.removeEventListener('paste',paste);},[]);
  useEffect(()=>{const hide=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide);},[]);
  const accept=(d:ImportDraft)=>{setDraft(d);setIndex(d.dates.length===1?'0':'');};
  const recognize=async(ocrOnly=false)=>{if(!file)return;const token=++operation.current;abortRef.current?.abort();const controller=new AbortController();abortRef.current=controller;setBusy(true);setError('');setChoices([]);
    try{const canvas=await imageCanvas(file);const d=await (ocrOnly?recognizeOCR:recognizeBirthImage)(canvas,controller.signal,s=>{if(operation.current===token)setProgress(s);});if(operation.current===token)accept(d);}
    catch(e){if(operation.current!==token)return;if((e as Error).name!=='AbortError')setError((e as Error).message);if((e as any).charts)setChoices((e as any).charts);}
    finally{if(operation.current===token)setBusy(false);}};
  const startCamera=async()=>{const request=++cameraRequest.current;setError('');try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('此平台沒有相機介面，請改用拍照選圖');const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});if(!alive.current||request!==cameraRequest.current||document.hidden){acquired.getTracks().forEach(t=>t.stop());return;}stream.current=acquired;setCamera(true);requestAnimationFrame(()=>{if(video.current){video.current.srcObject=acquired;void video.current.play().catch(()=>setError('請再次開啟相機預覽'));}});}catch{if(alive.current)setError('無法開啟相機，請確認 HTTPS 與相機權限，或改用相簿／拍照。');}};
  const scanCamera=async()=>{if(!video.current||!video.current.videoWidth)return;const controller=new AbortController();abortRef.current=controller;setBusy(true);setError('');try{const c=document.createElement('canvas');const ratio=Math.min(1,1600/video.current.videoWidth);c.width=video.current.videoWidth*ratio;c.height=video.current.videoHeight*ratio;c.getContext('2d')!.drawImage(video.current,0,0,c.width,c.height);const result=await readImageQR(c,controller.signal);if(result.charts.length===1){accept(draftFromQR(result.charts[0]));stop();}else if(result.charts.length>1){setChoices(result.charts);stop();}else setError(result.errors.join('；')||'尚未讀到命例 QR Code，請對準並再按掃描');}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
  return <section className="border border-blue-100 rounded-xl p-3 bg-blue-50/40 space-y-3">
    <h3 className="font-bold text-blue-700 text-sm">圖片／QR Code 辨識匯入</h3>
    <div className="space-y-3" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)pick(f);}}>
      <p className="text-xs text-slate-600">拖入圖片、選相簿／拍照，或直接貼上圖片。辨識在此裝置進行，不上傳命盤圖片。</p>
      <button type="button" data-testid="select-chart-image" onClick={()=>fileInput.current?.click()} className="w-full min-h-11 p-3 rounded-lg bg-blue-600 text-white font-bold text-sm">選擇命盤圖片／QR Code</button>
      <input ref={fileInput} aria-label="命盤圖片" type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/heif" className="sr-only" onChange={e=>{if(e.target.files?.[0])pick(e.target.files[0]);e.target.value='';}}/>
      <div className="flex flex-wrap gap-2 text-xs"><label className="p-3 min-h-11 border rounded-lg bg-white cursor-pointer">拍照<input aria-label="拍照匯入命盤" type="file" accept="image/*" capture="environment" className="sr-only" onChange={e=>{if(e.target.files?.[0])pick(e.target.files[0]);e.target.value='';}}/></label><button type="button" onClick={async()=>{try{const items=await navigator.clipboard.read();for(const i of items){const type=i.types.find(t=>t.startsWith('image/'));if(type){pick(new File([await i.getType(type)],'貼上的命盤',{type}));return;}}setError('剪貼簿中沒有圖片');}catch{setError('此瀏覽器限制讀取剪貼簿，請用貼上快捷鍵或選擇圖片');}}} className="border bg-white rounded-lg p-3 min-h-11">貼上圖片</button><button type="button" disabled={camera} onClick={startCamera} className="border bg-white rounded-lg p-3 min-h-11">相機掃描 QR</button></div>
      {camera&&<div><video ref={video} playsInline muted className="w-full rounded-lg"/><button type="button" disabled={busy} onClick={scanCamera} className="p-2 text-blue-700">掃描目前畫面</button><button type="button" onClick={stop}>關閉相機</button></div>}
      {preview&&<img src={preview} alt="待辨識的原始命盤" className="max-h-64 mx-auto object-contain"/>}
      {file&&<button type="button" disabled={busy} onClick={()=>recognize()} className="bg-blue-600 text-white text-sm rounded-lg p-2 disabled:opacity-50">開始辨識</button>}
      {busy&&<div role="status" className="text-xs">{progress}<button type="button" className="ml-3 underline" onClick={()=>{operation.current++;abortRef.current?.abort();setBusy(false);setProgress('已取消');}}>取消</button></div>}
      {error&&<p role="alert" className="text-xs text-red-700">{error}{file&&<button type="button" disabled={busy} onClick={()=>recognize(true)} className="underline ml-2">改用本機文字辨識</button>}</p>}
      {choices.map((v,i)=><button type="button" key={i} onClick={()=>{accept(draftFromQR(v));setChoices([]);}} className="block border rounded-lg p-2 text-sm">命例 {i+1}：{v.name||'匿名'}／{v.gender}／{v.date.year}-{v.date.month}-{v.date.day}／{birthTimeLabel(v)}</button>)}
      {draft&&<div className="space-y-2"><p className="text-xs font-bold">辨識結果需核對，尚未儲存</p>{draft.warnings.map((s,i)=><p key={i} className="text-xs text-amber-800">{s}</p>)}
        {draft.text&&<label className="block text-xs">辨識文字（可修正後重新解析）<textarea aria-label="辨識文字" value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})} className="w-full h-28 border rounded p-2"/><button type="button" onClick={()=>accept(parseBirthText(draft.text))} className="underline text-blue-700">重新解析文字</button></label>}
        <select aria-label="選擇辨識的出生日期" value={index} onChange={e=>setIndex(e.target.value)} className="border rounded p-2 w-full text-sm"><option value="">{draft.dates.length?'請選出生日期':'日期未辨識，請於下方補充'}</option>{draft.dates.map((d,i)=><option value={i} key={i}>{d.calendar==='lunar'?'農曆':'國曆'} {d.label}</option>)}</select>
        <button type="button" disabled={draft.dates.length>1&&index===''} onClick={()=>onDraft(draft,index===''?-1:Number(index))} className="bg-white border border-blue-300 p-2 rounded text-sm text-blue-700 disabled:opacity-40">填入下方命例表單並核對</button>
      </div>}
    </div>
  </section>;
}

import QRCode from 'qrcode';
import { encodeExchangeLink } from './link';
import { exchangeFromClient } from './model';
import type { Client } from '../../db';
export async function renderBirthQR(client:Client, includeName=false):Promise<HTMLCanvasElement> {
  const payload=encodeExchangeLink(exchangeFromClient(client,includeName), import.meta.env.VITE_QR_IMPORT_ORIGIN || window.location.origin);
  const qr=QRCode.create(payload,{errorCorrectionLevel:'H'});
  const module=12, margin=4, n=qr.modules.size, canvas=document.createElement('canvas');
  canvas.width=canvas.height=(n+margin*2)*module;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.modules.get(y,x))ctx.fillRect((x+margin)*module,(y+margin)*module,module,module);
  // Small, high-contrast logo + H correction. Decoder tests include the actual logo.
  const width=Math.floor(n*.16)*module, height=Math.floor(n*.12)*module;
  const x=(canvas.width-width)/2,y=(canvas.height-height)/2;
  await document.fonts.ready;
  ctx.fillStyle='#fff';ctx.fillRect(x,y,width,height);
  ctx.fillStyle='#000';ctx.font=`bold ${Math.floor(width*.39)}px "Noto Sans TC", sans-serif`;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('大寶',canvas.width/2,canvas.height/2,width*.9);
  return canvas;
}
export async function appendBirthQR(image:string|Blob, clients:Client[], includeName=false):Promise<Blob> {
  const url=typeof image==='string'?image:URL.createObjectURL(image);
  try {
    const img=new Image();img.src=url;await img.decode();
    const codes=await Promise.all(clients.map(c=>renderBirthQR(c,includeName)));
    const side=Math.max(420,Math.min(650,Math.floor(img.width/Math.max(clients.length,2))));
    const c=document.createElement('canvas');c.width=Math.max(img.width,side*codes.length);c.height=img.height+side+70;
    const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0);
    codes.forEach((code,i)=>{const x=i*(c.width/codes.length)+(c.width/codes.length-side)/2;
      ctx.imageSmoothingEnabled=false;ctx.drawImage(code,x,img.height,side,side);ctx.fillStyle='#000';ctx.font='24px sans-serif';ctx.textAlign='center';ctx.fillText(clients.length>1?`命例 ${i+1}｜${includeName?clients[i].name:'匿名'}`:`大寶命例｜${includeName?clients[i].name:'匿名分享'}`,x+side/2,img.height+side+35);});
    return await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('無法附加 QR Code')),'image/png'));
  } finally {if(typeof image!=='string')URL.revokeObjectURL(url);}
}
export function downloadImage(blob:Blob, filename:string){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}

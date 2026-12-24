// Development test fixture only. No real authentication or database writes.
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '../../src/index.css';
import {AddChartModal} from '../../src/components/AddChartModal';
import {QRShareModal} from '../../src/components/Exchange/QRShareModal';
import {renderBirthQR,appendBirthQR} from '../../src/logic/exchange/qr';
import {readImageQR,recognizeBirthImage,recognizeOCR} from '../../src/logic/exchange/imageImport';
import {exchangeFromClient,exchangeToEngine} from '../../src/logic/exchange/model';
import {encodeExchange,decodeExchange} from '../../src/logic/exchange/codec';
import {parseBirthText} from '../../src/logic/exchange/textParser';
import QRCode from 'qrcode';
const client={id:'11111111-1111-4111-8111-111111111111',name:'虛構測試甲',gender:'女' as const,birthYear:1985,birthMonth:6,birthDay:15,birthHour:14,birthMinute:30};
(window as any).exchangeTest={client,renderBirthQR,appendBirthQR,readImageQR,recognizeBirthImage,recognizeOCR,exchangeFromClient,exchangeToEngine,encodeExchange,decodeExchange,parseBirthText,QRCode};
(window as any).saved=[];
(window as any).existingClients=[];
function Harness(){const [open,setOpen]=useState(true),[qr,setQR]=useState(false);return <div className="p-6"><h1>虛構命例本機測試，不寫入資料庫</h1><button onClick={()=>setOpen(true)}>新增測試命例</button><button onClick={()=>setQR(true)} className="ml-4">QR 分享預覽</button><AddChartModal isOpen={open} loadExistingClients={async()=>(window as any).existingClients} onClose={()=>setOpen(false)} onSave={async(c,action)=>{(window as any).saved.push({c,action});setOpen(false);}}/>{qr&&<QRShareModal client={client} onClose={()=>setQR(false)}/>}</div>}
createRoot(document.getElementById('root')!).render(<Harness/>);

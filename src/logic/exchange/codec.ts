import { BRANCHES, validateExchange, type BirthExchange } from './model';
// CRC32 detects accidental corruption, NOT identity/authenticity or encryption.
export function crc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let i=0;i<8;i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8,'0');
}
export function encodeExchange(input: BirthExchange): string {
  const v = validateExchange(input), t=v.time;
  // Versioned compact tuple keeps the QR sparse enough for a branded center and
  // compressed chart screenshots. The public model stays readable and extensible.
  const tuple=[v.name,v.gender==='女'?0:1,v.date.calendar==='solar'?0:1,v.date.year,v.date.month,v.date.day,v.date.leap?1:0,
    t.kind==='clock'?0:1,t.kind==='clock'?t.hour:BRANCHES.indexOf(t.branch),t.kind==='clock'?t.minute:t.zi==='early'?0:t.zi==='late'?1:null,
    ['original','corrected','unknown'].indexOf(v.timeBasis)];
  const bytes = new TextEncoder().encode(JSON.stringify(tuple));
  const base = btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  return `DZ1:${base}:${crc32(bytes)}`;
}
export function decodeExchange(text: string): BirthExchange {
  if (text.length > 4096) throw new Error('QR Code 內容過長');
  if (!text.startsWith('DZ')) throw new Error('不是大寶命例 QR Code');
  if (!text.startsWith('DZ1:')) throw new Error('不支援此命例版本，請更新軟體');
  const match = /^DZ1:([A-Za-z0-9_-]+):([0-9a-f]{8})$/.exec(text);
  if (!match) throw new Error('QR Code 格式不完整');
  try {
    const bytes = Uint8Array.from(atob(match[1].replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
    if (crc32(bytes) !== match[2]) throw new Error('QR Code 完整性檢查失敗，圖片可能損壞');
    const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(!Array.isArray(v)||v.length!==11)throw new Error('命例資料欄位不完整');
    if(![1,2,6,7].every(i=>Number.isInteger(v[i])&&(v[i]===0||v[i]===1)) || !Number.isInteger(v[10]) || v[10]<0 || v[10]>2 || (v[7]===1&&(!Number.isInteger(v[8])||v[8]<0||v[8]>11||![null,0,1].includes(v[9]))))throw new Error('命例編碼欄位型別不正確');
    return validateExchange({format:'dabao.ziwei.birth',version:1,name:v[0],gender:['女','男'][v[1]],
      date:{calendar:['solar','lunar'][v[2]],year:v[3],month:v[4],day:v[5],leap:[false,true][v[6]]},
      time:v[7]===0?{kind:'clock',hour:v[8],minute:v[9]}:v[7]===1?{kind:'branch',branch:BRANCHES[v[8]],zi:v[9]===null?null:['early','late'][v[9]]}:{kind:'unsupported'},
      timeBasis:['original','corrected','unknown'][v[10]]});
  } catch (e) { throw new Error(e instanceof Error ? e.message : '無法解析 QR Code'); }
}

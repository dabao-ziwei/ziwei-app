import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reserveReload, isConsultationPath, safeReturnPath, COOLDOWN_MS, CIRCUIT_MS } from '../src/pwa/policy.ts';
import { reserveRedirect, takeReturnPath, createAuthSafeFetch, resumeAuthTransport, authTransportPaused } from '../src/logic/authSafety.ts';
import { diagnostic } from '../src/pwa/diagnostics.ts';
const storage = () => {const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m};};
test('update requires a new version, bounded cooldown, shared durable ledger and circuit',()=>{
  const first=reserveReload(null,'pwa-a',1_000_000);assert.ok(first.allowed);
  assert.equal(reserveReload(JSON.stringify(first.ledger),'pwa-a',2_000_000).reason,'already-reloaded');
  assert.equal(reserveReload(JSON.stringify(first.ledger),'pwa-b',1_000_001).reason,'cooldown');
  const second=reserveReload(JSON.stringify(first.ledger),'pwa-b',1_000_000+COOLDOWN_MS+1);assert.ok(second.allowed);
  const third=reserveReload(JSON.stringify(second.ledger),'pwa-c',1_000_000+COOLDOWN_MS*2+2);assert.equal(third.reason,'circuit-open');
  assert.equal(third.ledger.blockedUntil,1_000_000+COOLDOWN_MS*2+2+CIRCUIT_MS);
  assert.equal(reserveReload('broken','pwa-a',1).reason,'storage-invalid');
});
test('consultation routes are always protected; return target excludes login, external, encoded and token URLs',()=>{
  for(const p of ['/chart/a','/dual-chart','/divination','/compatibility'])assert.ok(isConsultationPath(p));
  assert.equal(isConsultationPath('/list'),false);
  for(const p of ['/login','//example.invalid','https://example.invalid','/\\evil','/%2flogin','/list?access_token=secret'])assert.equal(safeReturnPath(p),null);
  assert.equal(safeReturnPath('/store'),'/store');
  const s=storage();s.setItem('redirectTarget','/login');assert.equal(takeReturnPath(s),null);assert.equal(s.getItem('redirectTarget'),null);
});
test('automatic redirect budget stops both sides of an authentication bounce without clearing customer data',()=>{
  const s=storage();s.setItem('whiteboard-draft','keep');
  for(let n=0;n<4;n++)assert.equal(reserveRedirect(s,n%2?'already-signed-in':'auth-required',1000+n),true);
  assert.equal(reserveRedirect(s,'auth-required',1005),false);assert.equal(s.getItem('whiteboard-draft'),'keep');
});
test('transient Auth failures stop network after three attempts; user retry can recover; 429 pauses immediately',async()=>{
  resumeAuthTransport();let calls=0;
  const wrapped=createAuthSafeFetch('https://auth.invalid',async()=>{calls++;return new Response('{}',{status:503});});
  for(let n=0;n<15;n++)await wrapped('https://auth.invalid/auth/v1/token?grant_type=refresh_token');
  assert.equal(calls,3);assert.ok(authTransportPaused());
  resumeAuthTransport();const good=createAuthSafeFetch('https://auth.invalid',async()=>new Response('{}'));assert.equal((await good('https://auth.invalid/auth/v1/user')).status,200);
  const limited=createAuthSafeFetch('https://auth.invalid',async()=>new Response('{}',{status:429}));await limited('https://auth.invalid/auth/v1/user');assert.ok(authTransportPaused());resumeAuthTransport();
});
test('authentication denial is not converted into success or an automatic login retry',async()=>{
  let calls=0;const wrapped=createAuthSafeFetch('https://auth.invalid',async()=>{calls++;return new Response('{"error":"denied"}',{status:401});});
  assert.equal((await wrapped('https://auth.invalid/auth/v1/user')).status,401);assert.equal(calls,1);assert.equal(authTransportPaused(),true);resumeAuthTransport();
});
test('diagnostics are opt-in local-only, rate-limited and reject arbitrary data',()=>{
  const old=globalThis.localStorage;const s=storage();globalThis.localStorage=s;
  diagnostic('reload','pwa-a','user');assert.equal(s.getItem('dabao:pwa:diagnostics-v1'),null);
  s.setItem('dabao:pwa:diagnostics-enabled','on');for(let n=0;n<100;n++)diagnostic('reload','pwa-0123456789abcdef','user');
  diagnostic('password=secret','pwa-a','user');diagnostic('reload','pwa-a','access_token=secret');
  const rows=JSON.parse(s.getItem('dabao:pwa:diagnostics-v1'));assert.equal(rows.length,1);assert.deepEqual(Object.keys(rows[0]).sort(),['at','kind','reason','version']);globalThis.localStorage=old;
});
test('Vercel policy never publicly caches API; only hashed JS/CSS/fonts are immutable; missing assets cannot become SPA HTML',()=>{
  const c=JSON.parse(readFileSync('vercel.json'));
  assert.ok(c.headers.find(h=>h.source==='/api/:path*').headers.some(h=>h.value==='private, no-store'));
  assert.equal(c.headers.filter(h=>h.headers.some(v=>v.value.includes('immutable'))).length,1);
  assert.ok(c.headers[0].source.includes('{8,}'));
  assert.ok(c.rewrites.some(r=>r.source==='/chart/:id'));
  assert.equal(c.rewrites.some(r=>['/(.*)','/:path*'].includes(r.source)),false);
  const sw=readFileSync('src/pwa/sw.js','utf8');assert.equal(sw.includes('clients.claim('),false);assert.equal(sw.includes('location.reload('),false);
});

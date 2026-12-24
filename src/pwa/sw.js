import { PrecacheController, PrecacheRoute } from 'workbox-precaching';
import { registerRoute, NavigationRoute, setCatchHandler } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';

const VERSION = __APP_VERSION__;
const CACHE = `dabao-static-${VERSION}`;
const controller = new PrecacheController({ cacheName: CACHE, fallbackToNetwork: false });
const manifest = self.__WB_MANIFEST;
controller.precache(manifest);
registerRoute(new PrecacheRoute(controller));
registerRoute(new NavigationRoute(controller.createHandlerBoundToURL('/index.html'), {
  denylist: [/^\/api(?:\/|$)/, /^\/_vercel(?:\/|$)/, /^\/auth(?:\/|$)/, /\.[a-z0-9]+$/i],
}));

// OCR models are public, same-origin, loaded only on explicit recognition.
// Never precache these large files or add background refresh/retry mechanisms.
registerRoute(({ url, request }) => request.method === 'GET' && url.origin === self.location.origin &&
  /^\/ocr\/(?:worker\.min\.js|core\/tesseract-core[a-z0-9-]*\.wasm(?:\.js)?|lang\/(?:chi_tra|chi_sim|eng)\.traineddata\.gz)$/.test(url.pathname),
new CacheFirst({ cacheName: 'dabao-public-ocr-v1', plugins: [
  new CacheableResponsePlugin({ statuses: [200] }),
  new ExpirationPlugin({ maxEntries: 32, maxAgeSeconds: 31_536_000 }),
] }));

// No skipWaiting/clients.claim on install or activation, no update interval,
// no BackgroundSync, and no message that can cause clients to reload.
let activationPending = false;
self.addEventListener('message', event => {
  if (event.data?.protocol !== 1 || !event.ports[0] || !event.source?.id) return;
  if (!['PWA_UPDATE_STATUS', 'PWA_ACTIVATE_CONFIRMED'].includes(event.data.type)) return;
  event.waitUntil((async () => {
    const reply = (ok, reason) => event.ports[0].postMessage({ protocol: 1, ok, reason, version: VERSION });
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // This also protects legacy tabs whose autoUpdate JS would otherwise reload
    // upon activation. They must be closed/saved before a takeover is possible.
    if (windows.length !== 1 || windows[0].id !== event.source.id) return reply(false, 'other-windows');
    if (event.data.type === 'PWA_UPDATE_STATUS') return reply(true);
    if (activationPending) return reply(false, 'cooldown');
    activationPending = true;
    const finalWindows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (finalWindows.length !== 1 || finalWindows[0].id !== event.source.id) { activationPending = false; return reply(false, 'other-windows'); }
    await self.skipWaiting();
    reply(true);
  })());
});

const failedUntil = new Map();
const recovering = new Map();
const known = new Set(manifest.map(entry => new URL(typeof entry === 'string' ? entry : entry.url, self.registration.scope).href));
const unavailable = () => new Response('<!doctype html><html lang="zh-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>暫時無法載入</title><h1>暫時無法載入</h1><p>網路或離線資源暫時無法使用。請稍後手動重試；系統不會自動刷新，也不會清除你的資料。</p></html>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' } });
setCatchHandler(async ({ request, event }) => {
  const url = new URL(request.url);
  const navigation = request.mode === 'navigate';
  const asset = navigation ? new URL('index.html', self.registration.scope).href : url.href;
  if (url.origin !== self.location.origin || !known.has(asset) || request.method !== 'GET') return Response.error();
  if ((failedUntil.get(asset) || 0) > Date.now()) return navigation ? unavailable() : Response.error();
  if (!recovering.has(asset)) recovering.set(asset, (async () => {
    try {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 8000);
      let response;
      try { response = await fetch(asset, { cache: 'no-cache', credentials: 'same-origin', redirect: 'error', signal: abort.signal }); }
      finally { clearTimeout(timer); }
      const type = response.headers.get('Content-Type') || '';
      if (response.status !== 200) throw Error();
      if (navigation || new URL(asset).pathname === '/index.html') {
        const text = await response.clone().text();
        if (!type.includes('text/html') || !text.includes(`name="dabao-build" content="${VERSION}"`)) throw Error();
      } else if (/\.js$/.test(asset) && !/javascript/.test(type)) throw Error();
      else if (/\.css$/.test(asset) && !type.includes('text/css')) throw Error();
      const key = controller.getCacheKeyForURL(asset);
      if (!key) throw Error();
      await (await caches.open(CACHE)).put(key, response.clone());
      failedUntil.delete(asset);
      return response;
    } catch {
      if (failedUntil.size > 32) failedUntil.clear();
      failedUntil.set(asset, Date.now() + 60_000);
      return null;
    } finally { recovering.delete(asset); }
  })());
  const response = await recovering.get(asset);
  if (event.clientId) {
    const client = await self.clients.get(event.clientId);
    client?.postMessage({ type: 'PWA_CACHE_RESULT', ok: !!response });
  }
  return response ? response.clone() : navigation ? unavailable() : Response.error();
});

// Retain the previous hotfix static bundle; never touch legacy Workbox caches,
// IndexedDB, localStorage, login sessions, whiteboard drafts, or member data.
self.addEventListener('activate', event => event.waitUntil((async () => {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.length !== 0) return; // Never remove any old static cache while a page can still need it.
  const names = (await caches.keys()).filter(name => name.startsWith('dabao-static-') && name !== CACHE);
  for (const name of names.slice(0, -1)) await caches.delete(name);
})()));

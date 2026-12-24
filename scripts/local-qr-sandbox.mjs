// Explicit local-only test backend. Not imported by Vite, API routes or builds.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

export const sandboxAccount = { email: 'qr-test@example.invalid', password: 'QR-local-test-123!' };
const uid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const user = { id: uid, email: sandboxAccount.email, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const seed = () => [
  { id: '11111111-1111-4111-8111-111111111111', user_id: uid, name: '本機測試帳號', gender: '女', birth_year: 1985, birth_month: 6, birth_day: 15, birth_hour: 14, birth_minute: 30, type: '我', is_deleted: false, is_favorite: false, created_at: '2026-01-01T00:00:00Z' },
  { id: '22222222-2222-4222-8222-222222222222', user_id: uid, name: 'QR 示範命例', gender: '男', birth_year: 1990, birth_month: 3, birth_day: 12, birth_hour: 10, birth_minute: 20, type: '客戶', is_deleted: false, is_favorite: true, created_at: '2026-01-02T00:00:00Z' },
];
function session() {
  const now = Math.floor(Date.now() / 1000);
  return { access_token: `fixture.${Buffer.from(JSON.stringify({ sub: uid, session_id: 'local-qr-only', exp: now + 3600, iat: now, aud: 'authenticated', role: 'authenticated' })).toString('base64url')}.fixture`, refresh_token: 'local-qr-refresh-only', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user };
}

export async function startLocalQRSandbox({ port = 5180, root = process.cwd(), dataPath = path.join(root, '.test-artifacts/local-qr/data.json'), lanHost = '' } = {}) {
  if (lanHost && !/^(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(lanHost)) throw Error('測試站僅允許明確的私人區網 IPv4');
  const validHost = host => /^(127\.0\.0\.1|localhost):\d+$/.test(host) || (lanHost && host === `${lanHost}:${server.address()?.port}`);
  const validRemote = remote => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote) || (lanHost && /^(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test((remote || '').replace(/^::ffff:/, '')));
  const diagnostics = { connections: 0, joins: 0, notifications: 0, rejectedFrames: 0 };
  let data;
  try { data = JSON.parse(await readFile(dataPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; data = { clients: seed(), relationships: [] }; }
  if (!Array.isArray(data.clients) || !Array.isArray(data.relationships)) throw Error('本機測試資料格式異常，已停止，未覆寫資料');
  let saving = Promise.resolve();
  const persist = () => {
    const snapshot = JSON.stringify(data);
    saving = saving.then(async () => { await mkdir(path.dirname(dataPath), { recursive: true, mode: 0o700 }); await writeFile(dataPath + '.pending', snapshot, { mode: 0o600 }); await rename(dataPath + '.pending', dataPath); });
    return saving;
  };
  await persist();
  const sockets = new WebSocketServer({ noServer: true });
  const notify = (table, record, type) => {
    if (table !== 'clients') return;
    for (const socket of sockets.clients) if (socket.readyState === 1 && socket.topic) {
      const payload = { ids: [1], data: { schema: 'public', table, type, record, old_record: {}, commit_timestamp: new Date().toISOString(), errors: null } };
      socket.send(JSON.stringify(socket.array ? [socket.joinRef, null, socket.topic, 'postgres_changes', payload] : { topic: socket.topic, event: 'postgres_changes', payload, ref: null }));
      diagnostics.notifications++;
    }
  };
  const server = http.createServer(async (req, res) => {
    const reply = (value, status = 200, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store', ...headers }); res.end(req.method === 'HEAD' ? undefined : JSON.stringify(value)); };
    try {
      if (!validRemote(req.socket.remoteAddress)) return reply({ message: 'Local only' }, 403);
      const host = req.headers.host || '';
      if (!validHost(host)) return reply({ message: 'Invalid host' }, 403);
      const origin = `http://${host}`, url = new URL(req.url, origin);
      if (req.headers.origin && req.headers.origin !== origin) return reply({ message: 'Cross-origin requests refused' }, 403);
      if (url.pathname.startsWith('/auth/v1/') || url.pathname.startsWith('/rest/v1/')) {
        let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 262144) return reply({ message: 'Too large' }, 413); }
        const payload = body ? JSON.parse(body) : {};
        if (url.pathname === '/auth/v1/token') {
          const refresh = url.searchParams.get('grant_type') === 'refresh_token' && payload.refresh_token === 'local-qr-refresh-only';
          if (!refresh && (payload.email !== sandboxAccount.email || payload.password !== sandboxAccount.password)) return reply({ message: '請使用本機測試帳號，不是真實排盤帳號', code: 'invalid_credentials' }, 400);
          return reply(session());
        }
        if (url.pathname === '/auth/v1/logout') return reply({});
        if (!/^Bearer fixture\./.test(req.headers.authorization || '')) return reply({ message: 'Local test login required' }, 401);
        if (url.pathname === '/auth/v1/user') return reply(user);
        if (url.pathname.startsWith('/auth/')) return reply({ message: '本機沙盒不提供註冊、寄信或更改正式密碼' }, 400);
        if (url.pathname === '/rest/v1/profiles') return reply([{ id: uid, email: user.email, role: 'student', max_charts: 200, max_edits_per_chart: 5, is_banned: false, has_claimed_welcome_gift: true, feature_flags: { screenshot: true, whiteboard: true, twin: true, flip: true, xiaoxian: true, flying_star: true, dual_chart: true } }]);
        if (url.pathname.endsWith('/password_reset_status')) return reply({ state: 'normal' });
        if (url.pathname.endsWith('/get_paywall_phase')) return reply('ANNOUNCE_ONLY');
        if (url.pathname.endsWith('/issue_guest_token')) return reply('local-sandbox-only');
        const table = url.pathname.split('/').pop();
        if (table === 'clients' || table === 'relationships') {
          const matching = row => {
            for (const [key, value] of url.searchParams) {
              if (value.startsWith('eq.') && String(row[key]) !== value.slice(3)) return false;
              if (value.startsWith('in.(') && !value.slice(4, -1).split(',').includes(String(row[key]))) return false;
            }
            return true;
          };
          if (req.method === 'POST') {
            const rows = (Array.isArray(payload) ? payload : [payload]).map(row => ({ ...row, id: randomUUID(), ...(table === 'clients' ? { user_id: uid, is_deleted: false, created_at: new Date().toISOString() } : {}) }));
            data[table].push(...rows); await persist(); rows.forEach(row => notify(table, row, 'INSERT'));
            return reply(req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] : rows, 201);
          }
          if (req.method === 'PATCH') { const changed = []; data[table] = data[table].map(row => { if (!matching(row)) return row; const next = { ...row, ...payload }; changed.push(next); return next; }); await persist(); changed.forEach(row => notify(table, row, 'UPDATE')); return reply(null); }
          if (req.method !== 'GET' && req.method !== 'HEAD') return reply({ message: 'Unsupported local operation' }, 405);
          const rows = data[table].filter(matching), offset = Number(url.searchParams.get('offset') || 0), limit = Number(url.searchParams.get('limit') || 1000);
          return reply(req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] ?? null : rows.slice(offset, offset + limit), 200, { 'Content-Range': `${offset}-${Math.max(offset, rows.length - 1)}/${rows.length}` });
        }
        if (req.method === 'GET' || req.method === 'HEAD') return reply([]);
        return reply({ message: '本機沙盒未提供此操作，不會連線正式服務' }, 400);
      }
      // No functions, webhooks, payments, messages or real member APIs can run.
      if (url.pathname.startsWith('/api/')) return reply({ message: '本機測試不呼叫正式 API' }, 503);
      if (req.method !== 'GET' && req.method !== 'HEAD') return reply({}, 405);
      const relative = decodeURIComponent(url.pathname).includes('.') ? decodeURIComponent(url.pathname) : '/index.html';
      const filename = path.resolve(root, 'dist', '.' + relative);
      if (!filename.startsWith(path.join(root, 'dist') + path.sep)) return reply({}, 404);
      let bytes; try { bytes = await readFile(filename); } catch { return reply({}, 404); }
      if (relative.endsWith('.js')) bytes = Buffer.from(bytes.toString().replace(/https:\/\/[a-z0-9]+\.supabase\.co/g, origin));
      const mime = relative.endsWith('.js') ? 'application/javascript' : relative.endsWith('.css') ? 'text/css' : relative.endsWith('.wasm') ? 'application/wasm' : relative.endsWith('.gz') ? 'application/gzip' : relative.endsWith('.png') ? 'image/png' : relative.endsWith('.webmanifest') ? 'application/manifest+json' : relative.endsWith('.ico') ? 'image/x-icon' : 'text/html';
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache', 'Content-Security-Policy': `connect-src 'self' ws://${host}; form-action 'self'`, 'X-Local-QR-Sandbox': 'isolated' }); res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch { if (!res.headersSent) reply({ message: '本機測試操作失敗，未連線正式服務' }, 500); else res.end(); }
  });
  server.on('upgrade', (req, socket, head) => {
    const host = req.headers.host || '';
    if (!validRemote(req.socket.remoteAddress) || !validHost(host) || !req.url.startsWith('/realtime/v1/') || req.headers.origin !== `http://${host}`) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => {
      diagnostics.connections++;
      ws.on('message', bytes => {
        try {
          const raw = JSON.parse(bytes.toString()), array = Array.isArray(raw);
          const message = array ? { join_ref: raw[0], ref: raw[1], topic: raw[2], event: raw[3], payload: raw[4] } : raw;
          if (message.event === 'phx_join') { ws.topic = message.topic; ws.array = array; ws.joinRef = message.join_ref; diagnostics.joins++; }
          if (['phx_join', 'phx_leave', 'heartbeat'].includes(message.event)) {
            const response = message.event === 'phx_join' ? { postgres_changes: [{ id: 1, event: '*', schema: 'public', table: 'clients' }] } : {};
            const reply = { topic: message.topic, event: 'phx_reply', payload: { status: 'ok', response }, ref: message.ref, join_ref: message.join_ref };
            ws.send(JSON.stringify(array ? [reply.join_ref, reply.ref, reply.topic, reply.event, reply.payload] : reply));
          }
        } catch { diagnostics.rejectedFrames++; ws.close(1003); }
      });
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, lanHost || '127.0.0.1', resolve); });
  return { server, origin: `http://${lanHost || '127.0.0.1'}:${server.address().port}`, dataPath, diagnostics };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await startLocalQRSandbox({ port: Number(process.env.LOCAL_QR_PORT || 5180), lanHost: process.env.LOCAL_QR_LAN_HOST || '', dataPath: process.env.LOCAL_QR_DATA_PATH || undefined });
  console.log(`QR 本機隔離測試站：${result.origin}/list\n僅存本機，不使用正式帳號或正式資料庫。\n測試帳號：${sandboxAccount.email}\n測試密碼：${sandboxAccount.password}\n本機資料：${result.dataPath}`);
}

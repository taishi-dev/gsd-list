// A small stand-in for a Supabase project, for local tests only.
// Real Postgres with supabase/schema.sql behind the handful of HTTP and websocket calls the app makes through supabase-js:
// sign-in (auth/v1), table reads and function calls (rest/v1), and live row changes (realtime/v1).
// It also serves the built site/ folder, pointing it at this stand-in.
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { Pool, Client } = require('pg'), { WebSocketServer } = require('ws');

const ROOT = path.join(__dirname, '..'), PGDIR = '/var/lib/postgresql/gsd-test', PGPORT = 54329, BIN = '/usr/lib/postgresql/16/bin';
const SECRET = 'local-test-secret', ANON = 'sb_publishable_local_test_key';
const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = p => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(p); return h + '.' + crypto.createHmac('sha256', SECRET).update(h).digest('base64url'); };
const verify = t => {
  const a = String(t || '').split('.'); if (a.length !== 3) return null;
  if (crypto.createHmac('sha256', SECRET).update(a[0] + '.' + a[1]).digest('base64url') !== a[2]) return null;
  try { const p = JSON.parse(Buffer.from(a[1], 'base64url').toString()); return p.exp * 1000 > Date.now() ? p : null; } catch (e) { return null; }
};
const asPg = cmd => execFileSync('runuser', ['-u', 'postgres', '--', 'bash', '-c', cmd], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

/** Starts a throwaway Postgres with the Supabase stand-in schema and the app schema. */
function startDb() {
  try { asPg(`${BIN}/pg_ctl -D ${PGDIR}/data stop -m immediate`); } catch (e) { /* not running */ }
  execFileSync('bash', ['-c', `rm -rf ${PGDIR} && mkdir -p ${PGDIR} && chown -R postgres:postgres ${PGDIR} && chmod 755 ${PGDIR}`]);
  asPg(`${BIN}/initdb -D ${PGDIR}/data -U postgres --auth=trust >/dev/null && ${BIN}/pg_ctl -D ${PGDIR}/data -o '-p ${PGPORT} -k ${PGDIR} -c listen_addresses= -c timezone=UTC' -l ${PGDIR}/log -w start`);
  asPg(`${BIN}/psql -h ${PGDIR} -p ${PGPORT} -q -c 'create database gsd'`);
  for (const f of ['test/sql/supabase_stub.sql', 'supabase/schema.sql', 'supabase/import.sql', 'test/sql/test_notify.sql']) {
    const tmp = path.join(PGDIR, path.basename(f)); fs.copyFileSync(path.join(ROOT, f), tmp); fs.chmodSync(tmp, 0o644);
    asPg(`${BIN}/psql -h ${PGDIR} -p ${PGPORT} -d gsd -q -v ON_ERROR_STOP=1 -f ${tmp}`);
  }
}
function stopDb() { try { asPg(`${BIN}/pg_ctl -D ${PGDIR}/data stop -m fast`); } catch (e) { /* ignore */ } }

async function start({ apiPort = 54330, sitePort = 54331, expiresIn = 3600 } = {}) {
  const pool = new Pool({ host: PGDIR, port: PGPORT, user: 'postgres', database: 'gsd', max: 8 });
  const refresh = new Map(), sockets = new Set(), log = [];
  const state = { down: false, fail: null };       // down: every API call fails like a dead network; fail: { path, status, body } to inject one error
  const asRole = async (claims, fn) => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('set local role ' + (claims ? 'authenticated' : 'anon'));
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims || { role: 'anon' })]);
      const r = await fn(c); await c.query('commit'); return r;
    } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
  };
  const session = u => {
    const now = Math.floor(Date.now() / 1000), rt = crypto.randomBytes(12).toString('hex');
    const user = { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    refresh.set(rt, u);
    return { access_token: sign({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + expiresIn, session_id: crypto.randomUUID() }), token_type: 'bearer', expires_in: expiresIn, expires_at: now + expiresIn, refresh_token: rt, user };
  };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Expose-Headers': 'content-range', 'Access-Control-Max-Age': '600' };
  const send = (res, status, body, extra) => { res.writeHead(status, { 'Content-Type': 'application/json', ...cors, ...(extra || {}) }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const pgError = (res, e) => send(res, e.code === '42501' ? 403 : 400, { code: e.code || 'XX000', message: e.message, details: e.detail || null, hint: e.hint || null });
  const RPC = { gsd_apply: ['ops'], gsd_setup_state: [], gsd_claim_owner: ['p_email', 'p_password', 'p_code'], gsd_import: ['p_token', 'p_docs'], gsd_import_dump: ['p_token'], gsd_is_owner: [] };
  const CAST = { ops: '::jsonb', p_docs: '::jsonb' };

  const api = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), chunks = [];
    for await (const c of req) chunks.push(c);
    let body = {}; try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch (e) { body = {}; }
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    log.push(req.method + ' ' + u.pathname);
    if (state.down) { req.socket.destroy(); return; }
    if (state.fail && u.pathname.includes(state.fail.path)) { const f = state.fail; if (f.once) state.fail = null; send(res, f.status, f.body || { message: 'injected failure' }); return; }
    const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''), claims = bearer && bearer !== ANON ? verify(bearer) : null;
    if (bearer && bearer !== ANON && !claims) { send(res, 401, { code: 'PGRST303', message: 'JWT expired' }); return; }
    try {
      if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
        const r = await pool.query('select id, email, (encrypted_password = extensions.crypt($2, encrypted_password)) ok from auth.users where email = lower($1)', [body.email || '', body.password || '']);
        if (!r.rows[0] || !r.rows[0].ok) { send(res, 400, { code: 'invalid_credentials', message: 'Invalid login credentials' }); return; }
        send(res, 200, session(r.rows[0])); return;
      }
      if (u.pathname === '/auth/v1/token' && u.searchParams.get('grant_type') === 'refresh_token') {
        const usr = refresh.get(body.refresh_token); if (!usr) { send(res, 400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' }); return; }
        refresh.delete(body.refresh_token); send(res, 200, session(usr)); return;
      }
      if (u.pathname === '/auth/v1/logout') { res.writeHead(204, cors); res.end(); return; }
      if (u.pathname === '/auth/v1/user') {
        if (!claims) { send(res, 401, { code: 'no_authorization', message: 'This endpoint requires a Bearer token' }); return; }
        if (req.method === 'PUT' && body.password) await pool.query("update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 10)) where id = $1", [claims.sub, body.password]);
        send(res, 200, { id: claims.sub, aud: 'authenticated', role: 'authenticated', email: claims.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }); return;
      }
      const m = /^\/rest\/v1\/rpc\/(\w+)$/.exec(u.pathname);
      if (m) {
        const args = RPC[m[1]]; if (!args) { send(res, 404, { code: 'PGRST202', message: 'Could not find the function public.' + m[1] }); return; }
        const sql = 'select public.' + m[1] + '(' + args.map((a, i) => '$' + (i + 1) + (CAST[a] || '')).join(', ') + ') as r';
        const vals = args.map(a => (CAST[a] ? JSON.stringify(body[a] === undefined ? null : body[a]) : body[a] === undefined ? null : body[a]));
        const r = await asRole(claims, c => c.query(sql, vals));
        send(res, 200, r.rows[0].r); return;
      }
      if (u.pathname === '/rest/v1/docs' && req.method === 'GET') {
        const where = [], vals = [];
        for (const [k, v] of u.searchParams) {
          if (k === 'deleted' && v === 'eq.false') where.push('not deleted');
          else if (k === 'updated_at' && v.startsWith('gt.')) { vals.push(v.slice(3)); where.push('updated_at > $' + vals.length + '::timestamptz'); }
          else if (!['select', 'order', 'offset', 'limit'].includes(k)) { send(res, 400, { code: 'PGRST100', message: 'The test stand-in does not know the filter ' + k + '=' + v }); return; }
        }
        const w = where.length ? ' where ' + where.join(' and ') : '', off = Number(u.searchParams.get('offset') || 0), lim = Math.min(Number(u.searchParams.get('limit') || 1000), 1000);
        const r = await asRole(claims, async c => ({
          rows: (await c.query("select coalesce(json_agg(t), '[]'::json) j from (select col, id, data, deleted, updated_at from public.docs" + w + ' order by updated_at asc, col asc, id asc offset ' + off + ' limit ' + lim + ') t', vals)).rows[0].j,
          total: Number((await c.query('select count(*) n from public.docs' + w, vals)).rows[0].n) }));
        send(res, 200, r.rows, { 'Content-Range': (r.rows.length ? off + '-' + (off + r.rows.length - 1) : '*') + '/' + r.total }); return;
      }
      send(res, 404, { message: 'The test stand-in has no ' + req.method + ' ' + u.pathname });
    } catch (e) { pgError(res, e); }
  });

  // ---- live row changes (Phoenix channels, text frames, protocol 1.0.0 and 2.0.0)
  const wss = new WebSocketServer({ noServer: true });
  api.on('upgrade', (req, sock, head) => {
    if (state.down || !req.url.startsWith('/realtime/v1/websocket')) { sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, ws => {
      const s = { ws, v2: false, joins: new Map() }; sockets.add(s);
      s.send = (joinRef, ref, topic, event, payload) => { if (ws.readyState === 1) ws.send(s.v2 ? JSON.stringify([joinRef, ref, topic, event, payload]) : JSON.stringify({ topic, event, payload, ref, join_ref: joinRef })); };
      ws.on('close', () => sockets.delete(s));
      ws.on('message', raw => {
        let m; try { m = JSON.parse(raw.toString()); } catch (e) { return; }
        if (Array.isArray(m)) { s.v2 = true; m = { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4] }; }
        const p = m.payload || {};
        if (m.topic === 'phoenix' && m.event === 'heartbeat') { s.send(null, m.ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }); return; }
        if (m.event === 'phx_join') {
          const pc = (((p.config || {}).postgres_changes) || []).map((b, i) => ({ id: 1000 + i, event: b.event, schema: b.schema, table: b.table, ...(b.filter ? { filter: b.filter } : {}) }));
          s.joins.set(m.topic, { joinRef: m.join_ref, claims: verify(p.access_token), pc });
          s.send(m.join_ref, m.ref, m.topic, 'phx_reply', { status: 'ok', response: { postgres_changes: pc } });
          s.send(m.join_ref, null, m.topic, 'system', { status: 'ok', message: 'Subscribed to PostgreSQL', channel: m.topic.replace(/^realtime:/, ''), extension: 'postgres_changes' });
        } else if (m.event === 'access_token') { const j = s.joins.get(m.topic); if (j) j.claims = verify(p.access_token); }
        else if (m.event === 'phx_leave') { s.joins.delete(m.topic); s.send(m.join_ref, m.ref, m.topic, 'phx_reply', { status: 'ok', response: {} }); }
      });
    });
  });
  const listener = new Client({ host: PGDIR, port: PGPORT, user: 'postgres', database: 'gsd' });
  await listener.connect(); await listener.query('listen gsd_docs');
  const COLUMNS = [{ name: 'col', type: 'text' }, { name: 'id', type: 'text' }, { name: 'data', type: 'jsonb' }, { name: 'deleted', type: 'bool' }, { name: 'updated_at', type: 'timestamptz' }];
  listener.on('notification', async n => {
    try {
      const k = JSON.parse(n.payload);
      const row = (await pool.query('select col, id, data, deleted, to_json(updated_at) #>> \'{}\' as updated_at from public.docs where col = $1 and id = $2', [k.col, k.id])).rows[0];
      const owner = (await pool.query('select user_id from private.gsd_owner')).rows[0];
      const data = { schema: 'public', table: 'docs', commit_timestamp: new Date().toISOString(), type: k.op, columns: COLUMNS, record: k.op === 'DELETE' ? null : row, old_record: k.op === 'INSERT' ? null : { col: k.col, id: k.id }, errors: null };
      for (const s of sockets) for (const [topic, j] of s.joins) {
        if (!j.claims || !owner || j.claims.sub !== owner.user_id || !j.pc.length) continue;       // row level security: only the owner hears about changes
        s.send(j.joinRef, null, topic, 'postgres_changes', { ids: j.pc.map(b => b.id), data });
      }
    } catch (e) { console.error('notify', e.message); }
  });

  // ---- the built site, pointed at this stand-in
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
  const apiOrigin = 'http://localhost:' + apiPort;
  const site = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname);
    if (!p.startsWith('/gsd/')) { res.writeHead(p === '/gsd' ? 302 : 404, p === '/gsd' ? { Location: '/gsd/' } : {}); res.end(); return; }
    p = p.slice(5) || 'index.html';
    const file = path.join(ROOT, 'site', p);
    if (!file.startsWith(path.join(ROOT, 'site')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    let buf = fs.readFileSync(file);
    if (p === 'sw.js' && state.swDown) { res.writeHead(503); res.end('down'); return; }                      // a test can take the version file away
    const own = p === 'sw.js' && req.headers['service-worker'] === 'script';                                  // the browser's own look at the version file (not the page's)
    for (let i = 0; own && state.swHoldOwn && i < 1200; i++) await new Promise(r => setTimeout(r, 50));       // a test can leave it without an answer for a while,
    if (p === 'sw.js' && !own && state.swPark) { const how = await new Promise(r => state.swPark.push(r)); if (how === 503) { res.writeHead(503); res.end('down'); return; } }   // park each of the page's requests until the test answers it (503 or 200),
    if (p === 'sw.js' && state.swVersion && !(own && state.swOldOwn)) buf = Buffer.from(buf.toString().replace(/VERSION = '[0-9a-f]+'/, "VERSION = '" + state.swVersion + "'"));   // or publish a newer version (swOldOwn: the browser's own look still gets the older one),
    if (p === 'index.html' && state.swVersion) buf = Buffer.from(buf.toString().replace(/(name="gsd-version" content=")[0-9a-f]+"/, '$1' + state.swVersion + '"'));   // whose page says which one it is,
    if (state.siteFail === p) { res.writeHead(503); res.end('down'); return; }                                 // make one of its files fail,
    for (let i = 0; state.siteHold === p && i < 1200; i++) await new Promise(r => setTimeout(r, 50));          // or hold one back for a while
    if (p === 'config.js') buf = Buffer.from('window.GSD_CONFIG = ' + JSON.stringify({ url: apiOrigin, key: ANON }) + ';\n');
    if (p === 'index.html') buf = Buffer.from(buf.toString().replace(/connect-src 'self'[^;]*;/, "connect-src 'self' " + apiOrigin + ' ws://localhost:' + apiPort + ';'));
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(buf);
  });
  await new Promise(r => api.listen(apiPort, '127.0.0.1', r)); await new Promise(r => site.listen(sitePort, '127.0.0.1', r));
  return {
    pool, state, log, sockets, ANON, apiOrigin, siteUrl: 'http://localhost:' + sitePort + '/gsd/',
    sql: (q, v) => pool.query(q, v),
    setSetupCode: code => pool.query('insert into private.gsd_setup (code_hash) values ($1) on conflict (one) do update set code_hash = excluded.code_hash, used_at = null, created_at = now()', [crypto.createHash('sha256').update(code).digest('hex')]),
    setImportToken: tok => pool.query("insert into private.gsd_import_token (token_hash, expires_at) values ($1, now() + interval '1 hour') on conflict (one) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at", [crypto.createHash('sha256').update(tok).digest('hex')]),
    dropSockets: () => { for (const s of sockets) s.ws.terminate(); },
    stop: async () => { for (const s of sockets) s.ws.terminate(); await listener.end().catch(() => {}); await pool.end().catch(() => {}); await new Promise(r => api.close(r)); await new Promise(r => site.close(r)); },
  };
}
module.exports = { startDb, stopDb, start, ANON };

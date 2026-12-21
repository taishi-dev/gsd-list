/* ===== Standalone backend: sign-in, offline cache, outbox and live sync on Supabase =====
   Gives the store the same small database interface the Claude page provides
   (collection().onSnapshot / doc().set, update, delete), so the rest of the app is unchanged.
   Local first: a write lands in the local outbox at once and is sent when there is a connection. */
const GSD = (() => {
  const CFG = window.GSD_CONFIG || {};
  const COLN = ['tasks', 'projects', 'sections', 'labels', 'filters', 'meta'];
  const TAB = Math.random().toString(36).slice(2, 8);
  const st = { auth: 'checking', email: '', online: navigator.onLine !== false, pending: 0, syncing: false, live: false, fresh: false, lastSync: null, error: null, owner: null, open: null, setupCode: null, configured: !!(CFG.url && CFG.key) };
  let client = null, uidNow = null, idb = null, chan = null, cacheLoaded = false, signingOut = false;
  let hooks = { onChange() {}, toast() {} };
  const srv = {}; COLN.forEach(c => { srv[c] = new Map(); });   // last known server rows: id -> { col, id, data, deleted, updated_at }
  let outbox = [];                 // unsent writes, oldest first: { seq, col, id, op, data }
  const inflight = new Set();      // writes not yet stored in the local database
  let cursor = null;               // newest updated_at received by a pull
  const colSubs = new Map(), docSubs = new Map(), views = new Map(), dirty = new Set();
  let emitQ = false;

  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const merge = (a, b) => { if (!isObj(a) || !isObj(b)) return b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = isObj(b[k]) && isObj(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
  const clone = d => JSON.parse(JSON.stringify(d));
  const bySeq = (a, b) => (a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0);
  // Timestamps arrive as ISO strings with microseconds; compare them as numbers.
  const tsMs = s => { const ms = Date.parse(String(s || '').replace(' ', 'T').replace(/\.(\d{3})\d+/, '.$1').replace(/([+-]\d\d)$/, '$1:00')); return isNaN(ms) ? 0 : ms; };
  const tsNum = s => { const ms = tsMs(s); if (!ms) return 0; const m = /\.(\d+)/.exec(String(s)); return Math.floor(ms / 1000) * 1e6 + (m ? Number((m[1] + '000000').slice(0, 6)) : 0); };
  const notify = () => { st.pending = outbox.length; try { hooks.onChange(); } catch (e) { /* ignore */ } };

  /* ---- local database (IndexedDB) ---- */
  const idbOpen = () => new Promise(res => {
    try {
      const rq = indexedDB.open('gsd-list', 1);
      rq.onupgradeneeded = () => { const d = rq.result; ['docs', 'outbox', 'kv'].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n); }); };
      rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); rq.onblocked = () => res(null);
    } catch (e) { res(null); }
  });
  const tx = (stores, mode, fn) => new Promise((res, rej) => {
    if (!idb) { res(undefined); return; }
    try { const t = idb.transaction(stores, mode); let out; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); out = fn(t); } catch (e) { rej(e); }
  });
  const idbAll = store => new Promise(res => {
    if (!idb) { res([]); return; }
    try { const rq = idb.transaction([store], 'readonly').objectStore(store).getAll(); rq.onsuccess = () => res(rq.result || []); rq.onerror = () => res([]); } catch (e) { res([]); }
  });
  const kvGet = k => new Promise(res => {
    if (!idb) { res(undefined); return; }
    try { const rq = idb.transaction(['kv'], 'readonly').objectStore('kv').get(k); rq.onsuccess = () => res(rq.result); rq.onerror = () => res(undefined); } catch (e) { res(undefined); }
  });
  const kvSet = (k, v) => tx(['kv'], 'readwrite', t => { t.objectStore('kv').put(v, k); }).catch(() => {});
  async function loadCache() {
    cacheLoaded = true;
    const rows = await idbAll('docs'), old = Date.now() - 45 * 864e5, stale = [];
    for (const r of rows) {
      if (!r || !srv[r.col]) continue;
      if (r.deleted && Date.parse(r.updated_at) < old) { stale.push(r); continue; }    // forget old tombstones
      srv[r.col].set(r.id, r);
    }
    if (stale.length) tx(['docs'], 'readwrite', t => { const s = t.objectStore('docs'); stale.forEach(r => s.delete(r.col + '/' + r.id)); }).catch(() => {});
    outbox = (await idbAll('outbox')).sort(bySeq);
    cursor = (await kvGet('cursor')) || null;
    COLN.forEach(touch); notify();
  }
  async function wipe() {
    COLN.forEach(c => srv[c].clear()); outbox = []; cursor = null; views.clear(); st.fresh = false;
    await tx(['docs', 'outbox', 'kv'], 'readwrite', t => { ['docs', 'outbox', 'kv'].forEach(n => t.objectStore(n).clear()); }).catch(() => {});
    COLN.forEach(touch);
  }

  // A different account id can only be the owner's re-created sign-in (there is one owner): reload the documents, keep unsent writes.
  async function forgetDocs() {
    COLN.forEach(c => srv[c].clear()); cursor = null; views.clear(); st.fresh = false;
    await tx(['docs', 'kv'], 'readwrite', t => { t.objectStore('docs').clear(); t.objectStore('kv').delete('cursor'); }).catch(() => {});
    COLN.forEach(touch);
  }

  /* ---- what the app sees: server rows with the unsent writes on top ---- */
  function view(col) {
    let v = views.get(col); if (v) return v;
    v = new Map();
    for (const r of srv[col].values()) if (!r.deleted) v.set(r.id, r.data);
    for (const o of outbox) {
      if (o.col !== col) continue;
      if (o.op === 'set') v.set(o.id, o.data);
      else if (o.op === 'update') { if (v.has(o.id)) v.set(o.id, merge(v.get(o.id), o.data)); else if (col === 'meta') v.set(o.id, o.data); }
      else v.delete(o.id);
    }
    views.set(col, v); return v;
  }
  const meta = col => ({ fromCache: !st.fresh, hasPendingWrites: outbox.some(o => o.col === col) });
  const colSnap = col => ({ docs: [...view(col)].map(([id, data]) => ({ id, exists: true, data: () => data })), metadata: meta(col) });
  const docSnap = (col, id) => { const d = view(col).get(id); return { id, exists: d !== undefined, data: () => d, metadata: meta(col) }; };
  function touch(col) { views.delete(col); dirty.add(col); if (emitQ) return; emitQ = true; Promise.resolve().then(fire); }
  function fire() {
    emitQ = false; const cols = [...dirty]; dirty.clear();
    for (const c of cols) {
      (colSubs.get(c) || []).forEach(f => { try { f(); } catch (e) { console.error(e); } });
      for (const [path, set] of docSubs) if (path.slice(0, path.indexOf('/')) === c) set.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    }
  }
  const sub = (map, key, f) => { let s = map.get(key); if (!s) map.set(key, s = new Set()); s.add(f); setTimeout(f, 0); return () => s.delete(f); };
  const mkId = () => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', r = crypto.getRandomValues(new Uint8Array(20)); let s = ''; for (const b of r) s += a[b % 62]; return s; };
  const docRef = (col, id) => ({ id, path: col + '/' + id,
    get: () => Promise.resolve(docSnap(col, id)),
    set: data => write('set', col, id, data), update: data => write('update', col, id, data), delete: () => write('delete', col, id, null),
    onSnapshot: next => sub(docSubs, col + '/' + id, () => next(docSnap(col, id))) });
  const db = {
    doc: p => { const i = p.indexOf('/'); return docRef(p.slice(0, i), p.slice(i + 1)); },
    collection: col => ({ path: col, doc: id => docRef(col, id || mkId()), onSnapshot: next => sub(colSubs, col, () => next(colSnap(col))) }),
  };

  /* ---- writes: outbox first, server when possible ---- */
  let lastMs = 0, seqN = 0;
  const nextSeq = () => { lastMs = Math.max(lastMs, Date.now()); return lastMs.toString(36).padStart(9, '0') + '-' + TAB + '-' + (seqN++).toString(36).padStart(6, '0'); };
  function write(op, col, id, data) {
    if (!srv[col] || id == null || id === '') return Promise.reject({ code: 'invalid_argument', message: 'Unknown document ' + col + '/' + id });
    const o = { seq: nextSeq(), col, id: String(id), op, data: data == null ? null : clone(data) };
    outbox.push(o); inflight.add(o.seq); touch(col); notify();
    return tx(['outbox'], 'readwrite', t => { t.objectStore('outbox').put(o, o.seq); }).catch(() => {}).then(() => { inflight.delete(o.seq); ping(); kick(0); });
  }
  let bc = null;
  try { if ('BroadcastChannel' in window) { bc = new BroadcastChannel('gsd-list'); bc.onmessage = e => { const m = e.data || {}; if (m.from === TAB) return; if (m.bye) { location.reload(); return; } if (m.rows) applyRows(m.rows); reloadOutbox(); }; } } catch (e) { bc = null; }
  const ping = rows => { if (bc) try { bc.postMessage({ from: TAB, rows: rows || null }); } catch (e) { /* ignore */ } };
  async function reloadOutbox() {
    if (!idb) return;
    const list = await idbAll('outbox'), have = new Set(list.map(o => o.seq)), cols = new Set(outbox.map(o => o.col));
    outbox = [...list, ...outbox.filter(o => !have.has(o.seq) && inflight.has(o.seq))].sort(bySeq);
    outbox.forEach(o => cols.add(o.col)); cols.forEach(touch); notify();
  }
  function applyRows(rows, fromPull) {
    const put = [];
    for (const r of rows || []) {
      if (!r || !srv[r.col] || r.id == null || !tsNum(r.updated_at)) continue;
      const cur = srv[r.col].get(r.id);
      if (cur && tsNum(cur.updated_at) > tsNum(r.updated_at)) continue;          // we already hold something newer
      const row = { col: r.col, id: r.id, data: r.deleted ? null : r.data, deleted: !!r.deleted, updated_at: r.updated_at };
      if (!row.deleted && !isObj(row.data)) continue;
      srv[r.col].set(r.id, row); put.push(row); touch(r.col);
      if (fromPull && (!cursor || tsNum(r.updated_at) > tsNum(cursor))) cursor = r.updated_at;
    }
    if (put.length || fromPull) tx(['docs', 'kv'], 'readwrite', t => { const s = t.objectStore('docs'); put.forEach(r => s.put(r, r.col + '/' + r.id)); if (fromPull && cursor) t.objectStore('kv').put(cursor, 'cursor'); }).catch(() => {});
  }
  let flushing = false, retryT = null, backoff = 0;
  function kick(ms) { clearTimeout(retryT); retryT = setTimeout(flush, ms || 0); }
  const withLock = (name, fn) => (navigator.locks && navigator.locks.request ? navigator.locks.request(name, fn) : fn());
  const transient = e => !e || !e.status || e.status >= 500 || e.status === 408 || e.status === 429 || e.status === 401;
  async function flush() {
    if (flushing || !client || !uidNow || !outbox.length) return;
    flushing = true; st.syncing = true; notify();
    try {
      await withLock('gsd-list-flush', async () => {
        for (;;) {
          const list = idb ? (await idbAll('outbox')).sort(bySeq) : outbox.filter(o => !inflight.has(o.seq));
          if (!list.length) break;
          const batch = list.slice(0, 40);
          const { data, error, status } = await client.rpc('gsd_apply', { ops: batch.map(o => ({ op: o.op === 'delete' ? 'remove' : o.op, col: o.col, id: o.id, data: o.data })) });
          if (error) throw Object.assign(new Error(error.message || 'The server did not accept the change.'), { status: status || 0, code: error.code });
          const rows = (data && data.rows) || [], seqs = new Set(batch.map(o => o.seq));
          await tx(['outbox'], 'readwrite', t => { const s = t.objectStore('outbox'); batch.forEach(o => s.delete(o.seq)); }).catch(() => {});
          outbox = outbox.filter(o => !seqs.has(o.seq));
          applyRows(rows); batch.forEach(o => touch(o.col)); ping(rows);
          const bad = (data && data.rejected) || [];
          if (bad.length) hooks.toast(bad.length === 1 ? 'One change could not be saved and was undone.' : bad.length + ' changes could not be saved and were undone.');
          st.lastSync = Date.now(); notify();
        }
      });
      backoff = 0; st.error = null;
    } catch (e) {
      st.error = transient(e) ? null : (e.message || 'The server did not accept a change.');
      backoff = Math.min(backoff ? backoff * 2 : 2000, 60000); kick(backoff);
    } finally { flushing = false; st.syncing = false; notify(); }
  }

  /* ---- reads: one full load, then only what changed, plus live updates ---- */
  let pulling = null, pullAgain = false, seenLive = null;      // seenLive: documents that changed live while a full load was running
  function pull() {
    if (pulling) { pullAgain = true; return pulling; }
    pulling = doPull().catch(e => { seenLive = null; if (!transient(e)) st.error = e.message || 'Could not load your tasks.'; })
      .then(() => { pulling = null; notify(); if (pullAgain) { pullAgain = false; return pull(); } });
    return pulling;
  }
  async function doPull() {
    if (!client || !uidNow) return;
    const full = !cursor, since = full ? null : new Date(tsMs(cursor) - 60000).toISOString(), got = [];
    if (full) seenLive = new Set();
    for (let from = 0, total = null; ;) {
      let q = client.from('docs').select('col,id,data,deleted,updated_at', { count: 'exact' }).order('updated_at', { ascending: true }).order('col', { ascending: true }).order('id', { ascending: true }).range(from, from + 499);
      q = full ? q.eq('deleted', false) : q.gt('updated_at', since);
      const { data, error, status, count } = await q;
      if (error) throw Object.assign(new Error(error.message || 'Could not load your tasks.'), { status: status || 0 });
      if (total == null) total = count == null ? null : count;
      got.push(...(data || [])); from += (data || []).length;
      if (!data || !data.length || (total != null ? from >= total : data.length < 500)) break;
    }
    if (full) {                       // a first load is the whole truth: forget rows the server no longer has
      const keep = new Set(got.map(r => r.col + '/' + r.id)), gone = [];
      for (const c of COLN) for (const id of [...srv[c].keys()]) if (!keep.has(c + '/' + id) && !seenLive.has(c + '/' + id)) { srv[c].delete(id); gone.push(c + '/' + id); touch(c); }
      seenLive = null;
      if (gone.length) tx(['docs'], 'readwrite', t => { const s = t.objectStore('docs'); gone.forEach(k => s.delete(k)); }).catch(() => {});
    }
    applyRows(got, true);
    if (!cursor && !got.length) { cursor = new Date(Date.now() - 300000).toISOString(); kvSet('cursor', cursor); }
    const first = !st.fresh; st.fresh = true; st.lastSync = Date.now(); st.error = null;
    if (first) COLN.forEach(touch);
  }
  function listen() {
    if (chan || !client) return;
    chan = client.channel('gsd-docs').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => {
      const r = p && p.new, o = p && p.old;
      if (p && p.eventType === 'DELETE' && o && srv[o.col] && o.id != null) { srv[o.col].delete(o.id); tx(['docs'], 'readwrite', t => { t.objectStore('docs').delete(o.col + '/' + o.id); }).catch(() => {}); touch(o.col); }
      else if (r && srv[r.col] && r.id != null && tsNum(r.updated_at) && (r.deleted || isObj(r.data))) { if (seenLive) seenLive.add(r.col + '/' + r.id); applyRows([r]); }
      else pull();
    }).subscribe(s => { const live = s === 'SUBSCRIBED'; if (live !== st.live) { st.live = live; notify(); } if (live) { pull(); kick(0); } });
  }
  function unlisten() { if (chan && client) { try { client.removeChannel(chan); } catch (e) { /* ignore */ } } chan = null; st.live = false; }

  /* ---- sign-in ---- */
  const nice = e => {
    const m = (e && e.message) || '', s = e && e.status;
    if (/invalid login credentials/i.test(m)) return 'Wrong email or password.';
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(m) || s === 0) return 'No connection. Try again when you are online.';
    if (s === 429 || /rate limit|too many/i.test(m)) return 'Too many tries. Wait a minute, then try again.';
    if (/email not confirmed/i.test(m)) return 'This account is not confirmed yet. Ask Claude to check the app setup.';
    return m || 'Something went wrong. Try again.';
  };
  const fail = e => { throw new Error(nice(e)); };
  async function onAuth(event, session) {
    if (session && session.user) {
      const id = session.user.id;
      if (uidNow === id) return;
      const cached = await kvGet('uid');
      if (cached && cached !== id) await forgetDocs();
      await kvSet('uid', id); await kvSet('email', session.user.email || '');
      if (!cacheLoaded) await loadCache();
      uidNow = id; st.email = session.user.email || ''; st.auth = 'in'; st.error = null; notify();
      listen(); pull(); kick(0);
    } else if (event === 'SIGNED_OUT') {
      uidNow = null; unlisten();
      if (!signingOut) { st.auth = 'out'; notify(); checkSetup(); }
    }
  }
  function checkSetup() {
    if (!client) return Promise.resolve();
    return client.rpc('gsd_setup_state').then(({ data, error }) => { if (!error && data) { st.owner = !!data.owner; st.open = !!data.open; notify(); } }, () => {});
  }
  async function start(h) {
    hooks = { ...hooks, ...h };
    // One-time setup link (…/#setup=CODE): keep the code in memory and take it out of the address.
    const takeCode = () => {
      const m = /^#setup=([A-Za-z0-9_-]{16,200})$/.exec(location.hash || ''); if (!m) return false;
      st.setupCode = m[1]; try { history.replaceState(null, '', location.pathname + location.search + '#today'); } catch (e) { location.hash = 'today'; }
      return true;
    };
    takeCode();
    window.addEventListener('hashchange', () => { if (takeCode()) { notify(); checkSetup(); } });
    idb = await idbOpen();
    const cachedUid = await kvGet('uid');
    if (cachedUid) { await loadCache(); st.email = (await kvGet('email')) || ''; st.auth = 'in'; notify(); }     // saved tasks show at once, also offline
    if (!st.configured || !window.supabase || !window.supabase.createClient) { if (!cachedUid) { st.auth = 'out'; notify(); } return; }
    client = window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'gsd.auth' } });
    client.auth.onAuthStateChange((event, session) => { setTimeout(() => onAuth(event, session), 0); });
    let res; try { res = await client.auth.getSession(); } catch (e) { res = { data: { session: null }, error: e }; }
    const session = res && res.data && res.data.session, err = res && res.error;
    if (session) await onAuth('INITIAL_SESSION', session);
    else if (!(cachedUid && err && /fetch|network|retry/i.test((err.name || '') + ' ' + (err.message || '')))) { st.auth = 'out'; notify(); checkSetup(); }
    window.addEventListener('online', () => { st.online = true; notify(); pull(); kick(0); });
    window.addEventListener('offline', () => { st.online = false; notify(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { pull(); kick(0); } });
    setInterval(() => { if (!document.hidden && navigator.onLine !== false) { pull(); kick(0); } }, 180000);
  }
  async function signIn(email, password) {
    if (!client) throw new Error('This copy of the app is not connected to a database yet.');
    const { data, error } = await client.auth.signInWithPassword({ email: String(email || '').trim(), password }).catch(e => ({ error: e }));
    if (error) fail(error);
    if (data && data.session) await onAuth('SIGNED_IN', data.session);
  }
  async function claim(email, password) {
    if (!client) throw new Error('This copy of the app is not connected to a database yet.');
    const { error, status } = await client.rpc('gsd_claim_owner', { p_email: String(email || '').trim(), p_password: password, p_code: st.setupCode }).then(r => r, e => ({ error: e }));
    if (error) fail(Object.assign(error, { status }));
    st.setupCode = null; st.owner = true; st.open = false;
    await signIn(email, password);
  }
  async function signOut() {
    signingOut = true;
    try { if (client) await client.auth.signOut({ scope: 'local' }); } catch (e) { /* ignore */ }
    await wipe();
    if (bc) try { bc.postMessage({ from: TAB, bye: true }); } catch (e) { /* ignore */ }
    location.reload();
  }
  async function changePassword(password) {
    if (!client || !uidNow) throw new Error('Go online and sign in first.');
    const { error } = await client.auth.updateUser({ password }).catch(e => ({ error: e }));
    if (error) fail(error);
  }

  /* ---- backup file ---- */
  function exportAll() {
    const docs = []; for (const c of COLN) for (const [id, data] of view(c)) docs.push({ col: c, id, data });
    return { app: 'GSD list', format: 1, exportedAt: new Date().toISOString(), docs };
  }
  /** Reads a backup made by exportAll (or by the Claude page). Adds or replaces documents by id; never deletes. */
  function importAll(file) {
    const docs = file && Array.isArray(file.docs) ? file.docs.filter(d => d && srv[d.col] && d.id != null && isObj(d.data)) : null;
    if (!docs) throw new Error('This file is not a GSD list backup.');
    docs.forEach(d => { write('set', d.col, String(d.id), d.data); });
    return docs.length;
  }
  return { start, db, signIn, claim, signOut, changePassword, checkSetup, exportAll, importAll, status: () => st, syncNow: () => { pull(); kick(0); }, kv: { get: kvGet, set: kvSet } };
})();

// Standalone app, end to end: real schema in a local Postgres, the real Supabase client library, and two devices
// (a phone and a computer) that sign in, sync live, work offline and merge their changes.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const fake = require('./fake-supabase');
const { buildSeed } = require('./seed');
const SP = process.env.GSD_TEST_OUT || path.join(__dirname, '..', '.test-out');
const SHOTS = path.join(SP, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
// The made-up list, dated from today in Tokyo (the devices in this test use the real clock).
const seed = buildSeed({ today: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), ownerOnly: false });
const EMAIL = 'tester@example.com', PW = 'correct horse 42', PW2 = 'another horse 43', CODE = 'Setup_Code-0123456789abcdefXYZ';
let failed = 0;
const check = (label, ok, extra) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + label + (extra && !ok ? '  ' + String(extra).slice(0, 400) : '')); };
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const yk = (page, fn, arg) => page.evaluate(fn, arg);
const until = (page, fn, arg, ms) => page.waitForFunction(fn, arg, { timeout: ms || 8000 }).then(() => true, () => false);
const taskBy = (page, content) => yk(page, c => { const t = [...window.__yk.S.tasks.values()].find(x => x.content === c); return t ? JSON.parse(JSON.stringify(t)) : null; }, content);
const hasTask = (page, content, ms) => until(page, c => [...window.__yk.S.tasks.values()].some(x => x.content === c), content, ms);
const pending = page => yk(page, () => window.__yk.GSD.status().pending);
const settled = (page, ms) => until(page, () => { const s = window.__yk.GSD.status(); return s.pending === 0 && !s.syncing; }, null, ms || 10000);
const idOf = (page, content) => yk(page, c => { const t = [...window.__yk.S.tasks.values()].find(x => x.content === c); return t ? t.id : null; }, content);
const closedLike = (page, id, want, ms) => until(page, ([i, w]) => { const t = window.__yk.S.tasks.get(i); return !!t && Object.keys(w).every(k => (t[k] == null ? null : t[k]) === w[k]); }, [id, want], ms);

(async () => {
  fake.startDb();
  const srv = await fake.start();
  const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });   // UTF-8 locale: the test folder must accept Japanese file names, as a real vault does
  const errs = [];
  const device = async (name, opts) => {
    const ctx = await browser.newContext({ timezoneId: 'Asia/Tokyo', locale: 'en-US', ...opts });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|WebSocket connection|net::ERR/.test(m.text())) errs.push(name + ' console: ' + m.text()); });
    return { ctx, page };
  };
  const phone = await device('phone', { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const desk = await device('computer', { viewport: { width: 1360, height: 860 } });
  const A = phone.page, B = desk.page;

  // ---- 1. before setup
  await A.goto(srv.siteUrl); await A.waitForSelector('.auth-card');
  check('before setup: the app says it is not set up', await until(A, () => /not set up yet/.test(document.querySelector('.auth-card').textContent)), await A.locator('.auth-card').innerText());
  await shot(A, 'web-1-not-set-up');

  // ---- 2. the data is moved in before the owner exists (as in the real migration)
  const docs = [];
  for (const col of ['tasks', 'projects', 'sections', 'labels', 'filters', 'meta']) for (const [id, data] of Object.entries(seed[col] || {})) docs.push({ col, id, data });
  await srv.setImportToken('import-tok');
  for (let i = 0; i < docs.length; i += 40) {
    const r = await fetch(srv.apiOrigin + '/rest/v1/rpc/gsd_import', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: srv.ANON, Authorization: 'Bearer ' + srv.ANON }, body: JSON.stringify({ p_token: 'import-tok', p_docs: docs.slice(i, i + 40) }) });
    if (!r.ok) throw new Error('import failed ' + (await r.text()));
  }
  const anonRead = await fetch(srv.apiOrigin + '/rest/v1/docs?select=id', { headers: { apikey: srv.ANON, Authorization: 'Bearer ' + srv.ANON } });
  check('imported data is not readable without signing in', anonRead.status === 403 || (await anonRead.json()).length === 0, anonRead.status);

  // ---- 3. one-time setup link on the phone
  await srv.setSetupCode(CODE);
  await A.goto(srv.siteUrl + '#setup=' + CODE);                 // opened in the tab that already shows the app
  check('setup link opens "Create your sign-in"', await until(A, () => /Create your sign-in/.test(document.body.textContent)));
  check('the code is taken out of the address', !(await A.evaluate(() => location.href)).includes(CODE), await A.evaluate(() => location.href));
  await shot(A, 'web-2-create-sign-in');
  await A.fill('#au-email', EMAIL); await A.fill('#au-pw', PW); await A.fill('#au-pw2', PW + 'x'); await A.locator('.auth-card button[type=submit]').tap();
  check('different passwords are caught', await until(A, () => /not the same/.test(document.querySelector('.auth-err') ? document.querySelector('.auth-err').textContent : '')));
  await A.fill('#au-pw2', PW); await A.locator('.auth-card button[type=submit]').tap();
  check('account created, app opens with every task', await until(A, n => window.__yk.S.phase === 'ready' && window.__yk.S.tasks.size === n, Object.keys(seed.tasks).length, 15000), await yk(A, () => window.__yk.S.phase + ' ' + window.__yk.S.tasks.size + ' ' + JSON.stringify(window.__yk.GSD.status())));
  const counts = await yk(A, () => ({ tasks: window.__yk.S.tasks.size, projects: window.__yk.S.projects.size, sections: window.__yk.S.sections.size, labels: window.__yk.S.labels.size, filters: window.__yk.S.filters.size, name: window.__yk.S.settings.displayName, review: !!window.__yk.S.review }));
  check('projects, sections, labels, filters and settings arrived', counts.projects === 5 && counts.sections === 4 && counts.labels === 4 && counts.filters === 3 && counts.name === seed.meta.settings.displayName && counts.review, JSON.stringify(counts));
  await A.waitForTimeout(300); await shot(A, 'web-3-phone-today');
  await A.evaluate(() => { location.hash = 'matrix'; }); await A.waitForSelector('.bx .mq'); await A.waitForTimeout(200); await shot(A, 'web-4-phone-matrix');
  check('matrix shows the four blocks in the standalone app', (await A.locator('.bx .mq').count()) === 4 && (await A.locator('.tbtn', { hasText: 'Sort with Claude' }).count()) === 0);
  const setup2 = await (await fetch(srv.apiOrigin + '/rest/v1/rpc/gsd_setup_state', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: srv.ANON, Authorization: 'Bearer ' + srv.ANON }, body: '{}' })).json();
  check('setup is closed after the first account', setup2.owner === true && setup2.open === false, JSON.stringify(setup2));

  // ---- 4. the computer signs in
  await B.goto(srv.siteUrl + '#setup=' + CODE);
  check('second device gets the plain sign-in form', await until(B, () => /Sign in/.test(document.querySelector('.auth-card h1') ? document.querySelector('.auth-card h1').textContent : '')));
  await B.fill('#au-email', EMAIL); await B.fill('#au-pw', 'wrong password'); await B.locator('.auth-card button[type=submit]').click();
  check('wrong password is refused with a clear message', await until(B, () => /Wrong email or password/.test(document.querySelector('.auth-err') ? document.querySelector('.auth-err').textContent : '')));
  await shot(B, 'web-5-sign-in-error');
  await B.fill('#au-pw', PW); await B.locator('.auth-card button[type=submit]').click();
  check('computer opens with every task', await until(B, n => window.__yk.S.phase === 'ready' && window.__yk.S.tasks.size === n, Object.keys(seed.tasks).length, 15000));
  await B.waitForTimeout(300); await shot(B, 'web-6-computer-today');
  await until(A, () => window.__yk.GSD.status().live); await until(B, () => window.__yk.GSD.status().live);

  // ---- 5. live sync both ways
  await A.evaluate(() => { location.hash = 'inbox'; }); await A.waitForSelector('.vh h1');
  await A.locator('.fab').tap(); await A.waitForSelector('.qa textarea'); await A.keyboard.type('Typed on the phone tomorrow p1'); await A.keyboard.press('Enter'); await A.keyboard.press('Escape');
  check('a task typed on the phone appears on the computer', await hasTask(B, 'Typed on the phone'), JSON.stringify(await yk(A, () => window.__yk.GSD.status())));
  const tp = await taskBy(B, 'Typed on the phone');
  check('with its date and priority', !!tp && tp.priority === 1 && !!tp.due && /^\d{4}-\d\d-\d\d$/.test(tp.due.date), JSON.stringify(tp && { p: tp.priority, due: tp.due }));
  await yk(B, id => window.__yk.A.toggleTask(id), tp.id);
  check('completing it on the computer shows on the phone, closed as done', await closedLike(A, tp.id, { checked: true, closedAs: 'done', closedBy: 'you', closedWhy: null }), JSON.stringify(await yk(A, id => window.__yk.S.tasks.get(id), tp.id)));
  await settled(A); await settled(B);

  // ---- 5b. not needed, on the phone: the reason is optional for the owner, and can be added later
  const row1 = async id => (await srv.sql("select data, deleted from public.docs where col = 'tasks' and id = $1", [id])).rows[0];
  const laundry = await idOf(A, 'Do the laundry');
  await yk(A, id => window.__yk.A.closeTask(id, 'notneeded'), laundry);
  check('"not needed" without a reason, set on the phone, reaches the computer', await closedLike(B, laundry, { checked: true, closedAs: 'notneeded', closedWhy: null, closedBy: 'you' }), JSON.stringify(await yk(B, id => window.__yk.S.tasks.get(id), laundry)));
  await settled(A);
  let sr = (await row1(laundry)).data;
  check('the database took it as the owner wrote it', sr.checked === true && sr.closedAs === 'notneeded' && sr.closedBy === 'you' && !sr.closedWhy && !!sr.completedAt && (await yk(A, () => window.__yk.GSD.status().error)) == null, JSON.stringify(sr));
  await yk(B, id => window.__yk.A.closeTask(id, 'notneeded', 'Solved itself: a friend lent me clean clothes'), laundry);
  check('a reason added later on the computer shows on the phone', await closedLike(A, laundry, { closedAs: 'notneeded', closedWhy: 'Solved itself: a friend lent me clean clothes' }));
  await yk(A, id => window.__yk.A.reopenTask(id), laundry); await settled(A);
  sr = (await row1(laundry)).data;
  check('reopening clears the outcome on the server too', (await closedLike(B, laundry, { checked: false, closedAs: null, closedWhy: null, closedBy: null, completedAt: null })) && sr.checked === false && !('closedAs' in sr) && !('closedWhy' in sr) && !('closedBy' in sr) && sr.completedAt == null, JSON.stringify(sr));
  await settled(B);

  // ---- 6. offline on the phone
  await phone.ctx.setOffline(true);
  await until(A, () => window.__yk.GSD.status().online === false, null, 5000);
  const first = await yk(A, () => { const t = [...window.__yk.S.tasks.values()].find(x => !x.checked && !x.content.startsWith('* ') && x.content.length > 8); return { id: t.id, content: t.content, priority: t.priority }; });
  await yk(A, f => { const a = window.__yk.A; a.addTask({ content: 'Offline one' }); a.addTask({ content: 'Offline two', priority: 2 }); a.updateTask(f.id, { content: f.content + ' (renamed offline)' }); }, first);
  await A.waitForTimeout(400);
  check('offline changes are kept on the device', (await pending(A)) === 3, await pending(A));
  await A.evaluate(() => { location.hash = 'today'; }); await A.waitForTimeout(300); await shot(A, 'web-7-phone-offline');
  check('the phone says it is offline', (await A.locator('.netchip').count()) === 1 && /Offline/.test(await A.locator('.netchip').innerText()));
  check('nothing reached the computer yet', !(await hasTask(B, 'Offline one', 800)));
  await yk(B, f => window.__yk.A.updateTask(f.id, { priority: 1, labels: ['merge-test'] }), first);     // the computer edits other fields of the same task meanwhile
  await settled(B);
  const sw = await A.evaluate(() => navigator.serviceWorker.ready.then(r => !!r.active).catch(() => false));
  await A.reload().catch(() => {});
  const back = await until(A, () => window.__yk && window.__yk.S.phase === 'ready', null, 10000);
  check('the app opens again with no connection (service worker ' + (sw ? 'active' : 'missing') + ')', back && sw);
  check('offline tasks and the unsent changes survive a restart', (await hasTask(A, 'Offline one', 3000)) && (await hasTask(A, 'Offline two', 500)) && (await pending(A)) === 3, await pending(A));
  await phone.ctx.setOffline(false);
  check('back online: the changes are sent', (await settled(A, 15000)) && (await hasTask(B, 'Offline one')) && (await hasTask(B, 'Offline two')), JSON.stringify(await yk(A, () => window.__yk.GSD.status())));
  const mergedOk = await until(B, f => { const t = window.__yk.S.tasks.get(f.id); return !!t && t.content === f.content + ' (renamed offline)' && t.priority === 1 && (t.labels || []).includes('merge-test'); }, first);
  const mergedA = await until(A, f => { const t = window.__yk.S.tasks.get(f.id); return !!t && t.content === f.content + ' (renamed offline)' && t.priority === 1 && (t.labels || []).includes('merge-test'); }, first);
  check('edits to different fields of one task are both kept, on both devices', mergedOk && mergedA, JSON.stringify(await yk(A, f => window.__yk.S.tasks.get(f.id), first)));

  // ---- 7. delete and undo
  const off1 = await taskBy(A, 'Offline one');
  await yk(A, id => window.__yk.A.deleteTask(id), off1.id);
  check('a deleted task disappears on the other device', await until(B, id => !window.__yk.S.tasks.has(id), off1.id));
  await A.locator('.toast button', { hasText: 'Undo' }).tap();
  check('undo brings it back everywhere', await until(B, id => window.__yk.S.tasks.has(id), off1.id));

  // ---- 8. a change written straight into the database (what Claude's nightly review does)
  await srv.sql("update public.docs set data = public.gsd_jsonb_merge(data, $2::jsonb) where col = 'tasks' and id = $1", [off1.id, JSON.stringify({ eis: { important: true, urgent: 'yes', cat: 'career', reason: 'Set by the nightly review', by: 'claude', at: new Date().toISOString() } })]);
  await srv.sql("insert into public.docs (col, id, data) values ('meta', 'review', $1::jsonb) on conflict (col, id) do update set data = excluded.data", [JSON.stringify({ at: new Date().toISOString(), by: 'Claude', summary: 'Test review note.', changes: [] })]);
  check('a database-side change shows up live on both devices', (await until(A, id => { const t = window.__yk.S.tasks.get(id); return !!t && !!t.eis && t.eis.reason === 'Set by the nightly review'; }, off1.id)) && (await until(B, () => !!window.__yk.S.review && window.__yk.S.review.summary === 'Test review note.')));

  // ---- 8b. how a Claude session closes a task: it has to say done or not needed, and it can never erase one
  const refused = async (q, v) => { try { await srv.sql(q, v); return ''; } catch (e) { return e.message || 'refused'; } };
  const MERGE = "update public.docs set data = public.gsd_jsonb_merge(data, $2::jsonb) where col = 'tasks' and id = $1";
  const UPSERT = "insert into public.docs (col, id, data) values ('tasks', $1, $2::jsonb) on conflict (col, id) do update set data = public.gsd_jsonb_merge(public.docs.data, excluded.data)";
  const gym = await idOf(A, 'Renew the gym membership'), cleaning = await idOf(A, 'Pick up the dry cleaning'), nDocs = async () => Number((await srv.sql("select count(*) n from public.docs where col = 'tasks' and not deleted")).rows[0].n), n8 = await nDocs();
  const r1 = await refused(MERGE, [gym, JSON.stringify({ checked: true })]), r2 = await refused(UPSERT, [gym, JSON.stringify({ checked: true, completedAt: new Date().toISOString() })]);
  check('closing without saying done or not needed is refused, with the way to do it', /without saying whether it is done or not needed/.test(r1) && /"closedAs": "done" or "notneeded"/.test(r1) && /without saying whether it is done or not needed/.test(r2), r1 + ' || ' + r2);
  const r3 = await refused(MERGE, [gym, JSON.stringify({ checked: true, closedAs: 'notneeded' })]), r4 = await refused(MERGE, [gym, JSON.stringify({ checked: true, closedAs: 'cancelled', closedWhy: 'x' })]);
  check('"not needed" from a session needs its reason, and only the two outcomes exist', /needs the reason in closedWhy/.test(r3) && /must be "done" or "notneeded"/.test(r4), r3 + ' || ' + r4);
  const r5 = await refused("update public.docs set deleted = true where col = 'tasks' and id = $1", [gym]), r6 = await refused("delete from public.docs where col = 'tasks' and id = $1", [gym]);
  check('a session cannot erase a task', /never erases a task/.test(r5) && /never deleted/.test(r6), r5 + ' || ' + r6);
  await sleep(600);
  check('after the refusals the task is still open everywhere and nothing is gone', (await nDocs()) === n8 && (await row1(gym)).data.checked === false && (await yk(A, id => window.__yk.S.tasks.get(id).checked, gym)) === false && (await yk(B, id => window.__yk.S.tasks.get(id).checked, gym)) === false);
  const nowIso = new Date().toISOString();
  await srv.sql(UPSERT, [gym, JSON.stringify({ checked: true, closedAs: 'notneeded', closedWhy: 'Plan changed: moving to the campus gym', log: { cl8b0001: { at: nowIso, by: 'claude', text: 'Not needed: he is moving to the campus gym, so there is nothing to renew.' } } })]);
  check('a session closes a task as not needed with its reason: both devices show it, closed by Claude', (await closedLike(A, gym, { checked: true, closedAs: 'notneeded', closedWhy: 'Plan changed: moving to the campus gym', closedBy: 'claude' })) && (await closedLike(B, gym, { checked: true, closedAs: 'notneeded', closedBy: 'claude' })), JSON.stringify((await row1(gym)).data));
  await srv.sql(MERGE, [cleaning, JSON.stringify({ checked: true, closedAs: 'done', closedWhy: 'Picked up on Tuesday' })]);
  check('a session closes a task as done; the time is filled in for it', (await closedLike(B, cleaning, { checked: true, closedAs: 'done', closedWhy: 'Picked up on Tuesday', closedBy: 'claude' })) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test((await row1(cleaning)).data.completedAt), JSON.stringify((await row1(cleaning)).data));
  const tl8 = await yk(B, ids => ids.map(id => window.__yk.timelineOf(window.__yk.S.tasks.get(id)).filter(e => /Not needed|Completed/.test(e.text)).map(e => e.by + ': ' + e.text).join(' + ')), [gym, cleaning]);
  check('the history shows who closed each and why, once', tl8[0] === 'claude: Not needed: he is moving to the campus gym, so there is nothing to renew.' && tl8[1] === 'claude: Completed: Picked up on Tuesday', JSON.stringify(tl8));
  await B.evaluate(() => { try { localStorage.setItem('yk.closedf', JSON.stringify('all')); } catch (e) { /* ignore */ } location.hash = 'completed'; }); await B.waitForSelector('.closed-f');
  const rowB = async c => (await B.locator('.task', { hasText: c }).first().innerText()).replace(/\s*\n\s*/g, ' / ');
  check('the Closed list on the computer says it in words', /Why: Plan changed: moving to the campus gym/.test(await rowB('Renew the gym membership')) && /Not needed · .* · by Claude/.test(await rowB('Renew the gym membership')) && /Result: Picked up on Tuesday/.test(await rowB('Pick up the dry cleaning')) && /Done · .* · by Claude/.test(await rowB('Pick up the dry cleaning')), (await rowB('Renew the gym membership')) + ' || ' + (await rowB('Pick up the dry cleaning')));
  await B.waitForTimeout(150); await shot(B, 'web-8b-closed-list');
  // he disagrees on the phone: the task comes back, and a session cannot quietly drop the outcome of the other one
  await yk(A, id => window.__yk.A.reopenTask(id), gym);
  check('he can reopen what Claude closed', (await closedLike(B, gym, { checked: false, closedAs: null, closedBy: null })) && (await settled(A)));
  const r7 = await refused("update public.docs set data = data - 'closedAs' where col = 'tasks' and id = $1", [cleaning]);
  check('a session cannot remove the outcome of a closed task', /outcome of a closed task cannot be removed/.test(r7), r7);
  // an app version from before this change only sends "checked": the database files it as done, by him
  const umbrella = await idOf(A, 'Sort the photos from the summer'), token = await A.evaluate(() => JSON.parse(localStorage.getItem('gsd.auth')).access_token);
  const oldApp = await fetch(srv.apiOrigin + '/rest/v1/rpc/gsd_apply', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: srv.ANON, Authorization: 'Bearer ' + token }, body: JSON.stringify({ ops: [{ op: 'update', col: 'tasks', id: umbrella, data: { checked: true, completedAt: nowIso, updatedAt: nowIso } }] }) });
  check('an older copy of the app that only ticks the box still works: filed as done, by him', oldApp.ok && (await closedLike(A, umbrella, { checked: true, closedAs: 'done', closedBy: 'you' })) && (await closedLike(B, umbrella, { checked: true, closedAs: 'done', closedBy: 'you' })), oldApp.status + ' ' + JSON.stringify((await row1(umbrella)).data));
  await B.evaluate(() => { location.hash = 'today'; }); await settled(A); await settled(B);

  // ---- 9. a server hiccup does not lose a change
  srv.state.fail = { path: 'gsd_apply', status: 503, once: true };
  await yk(A, () => window.__yk.A.addTask({ content: 'Survives a server error' }));
  check('a failed save is retried until it lands', (await hasTask(B, 'Survives a server error', 12000)) && (await settled(A)));

  // ---- 10. a missed live update is caught by the next check
  srv.dropSockets();
  await srv.sql("insert into public.docs (col, id, data) values ('tasks', 'missed-live', $1::jsonb)", [JSON.stringify({ content: 'Added while the live line was down', projectId: 'inbox', priority: 4, labels: [], checked: false, comments: [], order: 9999 })]);
  await yk(B, () => window.__yk.GSD.syncNow());
  check('"Sync now" fetches what the live line missed', await hasTask(B, 'Added while the live line was down'));

  // ---- 11. two windows on the same device
  const A2 = await phone.ctx.newPage(); await A2.goto(srv.siteUrl + '#inbox');
  check('a second window on the same device opens signed in', await until(A2, () => window.__yk && window.__yk.S.phase === 'ready', null, 10000));
  await yk(A2, () => window.__yk.A.addTask({ content: 'From the second window' }));
  check('windows on one device stay in step', (await hasTask(A, 'From the second window')) && (await settled(A2)) && (await hasTask(B, 'From the second window')));
  await A2.close();

  // ---- 11b. history, status, story, and the Obsidian notes
  const hx = await taskBy(A, 'Offline two');
  await yk(A, id => { const a = window.__yk.A; a.updateTask(id, { content: 'Offline two, renamed' }); a.updateTask(id, { due: { date: '2026-12-01', time: null, string: '', recurring: false } }); a.updateTask(id, { due: { date: '2026-12-05', time: null, string: '', recurring: false } }); a.addComment(id, 'Moved because the shop is closed until Dec 4. See [the chat](https://claude.ai/chat/example).'); }, hx.id);
  await settled(A);
  const tlA = await yk(A, id => window.__yk.timelineOf(window.__yk.S.tasks.get(id)).map(e => e.text), hx.id);
  check('edits are written into the task history', tlA[0] === 'Added' && tlA.some(x => /^Renamed\. Before: "Offline two"/.test(x)) && tlA.some(x => /^Date set to/.test(x)) && tlA.some(x => /^Date moved from .* to /.test(x)) && tlA.some(x => /shop is closed/.test(x)), JSON.stringify(tlA));
  check('the history reaches the other device', await until(B, id => { const t = window.__yk.S.tasks.get(id); return !!t && Object.keys(t.log || {}).length >= 4 && window.__yk.statusOf(t) === 'doing'; }, hx.id));
  // the computer mirrors the notes into the vault folder (a private browser folder stands in for the picked one)
  const vaultOk = await B.evaluate(async () => { const root = await navigator.storage.getDirectory(), v = await root.getDirectoryHandle('SecondBrain', { create: true }); await v.getDirectoryHandle('.obsidian', { create: true }); await window.__yk.Vault.adopt(v, true); return window.__yk.Vault.state(); });
  const readVault = () => B.evaluate(async () => {
    const out = {}, root = await navigator.storage.getDirectory(), v = await root.getDirectoryHandle('SecondBrain');
    const walk = async (d, p) => { for await (const [name, h] of d.entries()) { if (h.kind === 'directory') await walk(h, p + name + '/'); else out[p + name] = await (await h.getFile()).text(); } };
    await walk(v, ''); return out;
  });
  let files = await readVault();
  const nNotes = await yk(B, () => [...window.__yk.S.tasks.values()].filter(t => !t.content.startsWith('* ')).length);
  const noteFiles = Object.keys(files).filter(f => f.startsWith('GSD list/Tasks/') && !/\/(INDEX|DONE)\.md$/.test(f));
  check('one note per task, plus the index notes, lands in the vault', vaultOk.connected && noteFiles.length === nNotes && !!files['GSD list/INDEX.md'] && !!files['GSD list/Tasks/INDEX.md'] && !!files['GSD list/Tasks/DONE.md'], noteFiles.length + ' vs ' + nNotes + ' ' + JSON.stringify(vaultOk));
  const hxNote = Object.entries(files).find(([f]) => f.endsWith(' - ' + hx.id.slice(-6) + '.md'));
  check('a task note has status, a link back to the task, an outline and the folded full history',
    !!hxNote && /^---\ntitle: "Offline two, renamed"/.test(hxNote[1]) && /status: "Ongoing"/.test(hxNote[1]) && hxNote[1].includes('#task-' + hx.id + ')') && /## What happened and why/.test(hxNote[1]) && /The date was moved once/.test(hxNote[1]) && /> \[!note\]- Full history \(\d+ entries\)/.test(hxNote[1]) && /shop is closed/.test(hxNote[1]) && /\nUp: \[Open tasks\]\(INDEX\.md\)/.test(hxNote[1]), hxNote ? hxNote[1] : 'no note');
  check('the vault name and each note name are shared with the phone', (await until(A, () => (window.__yk.S.settings.obsidian || {}).vault === 'SecondBrain')) && (await until(A, id => !!window.__yk.S.tasks.get(id).note, hx.id)));
  // Claude writes the story straight into the database; the task is finished on the phone
  await srv.sql("update public.docs set data = public.gsd_jsonb_merge(data, $2::jsonb) where col = 'tasks' and id = $1", [hx.id, JSON.stringify({ story: { text: 'I planned this for Dec 1. I moved it to Dec 5 because the shop is closed until Dec 4.', at: new Date(Date.now() + 2000).toISOString(), by: 'claude' } })]);
  await until(A, id => { const t = window.__yk.S.tasks.get(id); return !!t && !!t.story; }, hx.id);
  await yk(A, id => window.__yk.A.updateTask(id, { status: 'waiting' }), hx.id);
  const waitNote = async re => { for (let i = 0; i < 24; i++) { files = await readVault(); const n = Object.entries(files).find(([f]) => f.endsWith(' - ' + hx.id.slice(-6) + '.md')); if (n && re.test(n[1])) return n[1]; await sleep(500); } return null; };
  const n2 = await waitNote(/status: "Waiting"/);
  check('the note follows the task: story from Claude and the new status', !!n2 && /I moved it to Dec 5 because the shop is closed/.test(n2) && /Summary written/.test(n2) && /Status set to waiting/.test(n2), n2 || 'note not updated');
  check('the file keeps its name after the task was renamed', hxNote && Object.keys(files).filter(f => f.endsWith(' - ' + hx.id.slice(-6) + '.md')).length === 1 && Object.keys(files).some(f => f === hxNote[0]));
  await yk(A, id => window.__yk.A.toggleTask(id), hx.id);
  const n3 = await waitNote(/status: "Done"/);
  files = await readVault();
  const doneMd = () => files['GSD list/Tasks/DONE.md'] || '', part = (md, name) => { const i = md.indexOf('[' + name + ']'), d = md.indexOf('\n## Done ('), n = md.indexOf('\n## Not needed ('); return i < 0 || d < 0 || n < 0 ? 'missing' : i > n ? 'notneeded' : i > d ? 'done' : 'above'; };
  check('finishing the task moves it to the closed list in the vault, under Done', !!n3 && /\nclosed_as: done\n/.test(n3) && /\nclosed_by: you\n/.test(n3) && /\nUp: \[Closed tasks\]\(DONE\.md\)/.test(n3) && part(doneMd(), 'Offline two, renamed') === 'done' && !files['GSD list/Tasks/INDEX.md'].includes('Offline two, renamed'), (n3 || 'no note').slice(0, 400) + ' ' + part(doneMd(), 'Offline two, renamed'));
  await yk(B, id => window.__yk.A.closeTask(id, 'notneeded', 'Plan changed: the shop closed for good'), hx.id);
  const n4 = await waitNote(/status: "Not needed"/);
  files = await readVault();
  check('changed to not needed: the note says why, and the vault lists it under Not needed', !!n4 && /\nclosed_as: notneeded\n/.test(n4) && /\nclosed_why: "Plan changed: the shop closed for good"\n/.test(n4) && /\*\*Status:\*\* Not needed\. \*\*Why:\*\* Plan changed: the shop closed for good\./.test(n4) && /Changed to not needed: Plan changed: the shop closed for good/.test(n4) && part(doneMd(), 'Offline two, renamed') === 'notneeded' && part(doneMd(), 'Renew the gym membership') === 'missing' && part(doneMd(), 'Pick up the dry cleaning') === 'done', (n4 || 'no note').slice(0, 500) + ' ' + part(doneMd(), 'Offline two, renamed'));
  await settled(B); await until(A, id => window.__yk.S.tasks.get(id).closedAs === 'notneeded', hx.id);
  await B.goto(srv.siteUrl + '#task-' + hx.id); await B.waitForSelector('.detail');
  check('the link in a note opens that task in the app', /Offline two, renamed/.test(await B.locator('.dt-title').innerText()) && !(await B.evaluate(() => location.hash)).includes('task-'));
  check('the task screen shows the story and unfolds the full history', /because the shop is closed/.test(await B.locator('.dt-sec.story').innerText()) && (await B.locator('.dt-sec.story .tl li').count()) === 0);
  await B.locator('.dt-sec.story .st-more').click();
  check('full history is one click away', (await B.locator('.dt-sec.story .tl li').count()) >= 6);
  await B.waitForTimeout(150); await shot(B, 'web-9-task-story');
  await B.locator('.detail [aria-label="Close"]').click();
  fs.rmSync(path.join(SP, 'vault-out'), { recursive: true, force: true });
  for (const [f, text] of Object.entries(files)) { const p = path.join(SP, 'vault-out', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); }
  // the phone has no folder access: "Open in Obsidian" hands the note over through the clipboard
  await phone.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const opened = []; A.on('request', r => { if (r.url().startsWith('obsidian:')) opened.push(r.url()); }); A.on('requestfailed', r => { if (r.url().startsWith('obsidian:')) opened.push(r.url()); });
  await yk(A, id => window.__yk.A.toggleTask(id), hx.id);
  await A.evaluate(id => { location.hash = 'task-' + id; }, hx.id); await A.waitForSelector('.detail');
  const navTry = A.waitForEvent('framenavigated', { timeout: 3000 }).catch(() => null);
  await A.locator('.dt-sec.story .lnk').tap(); await navTry; await A.waitForTimeout(400);
  const clip = await A.evaluate(() => navigator.clipboard.readText()).catch(e => 'clipboard read failed: ' + e.message);
  check('on the phone the note is handed to Obsidian through the clipboard', /^---\ntitle: "Offline two, renamed"/.test(clip) && /> \[!note\]- Full history/.test(clip), clip.slice(0, 200) + ' | ' + opened.join(','));
  if (opened.length) check('with an obsidian link that names the vault and the note', /^obsidian:\/\/new\?vault=SecondBrain&file=GSD%20list%2FTasks%2F/.test(opened[0]) && /&clipboard&overwrite$/.test(opened[0]), opened[0]);
  await A.goto(srv.siteUrl + '#inbox').catch(() => {}); await until(A, () => window.__yk && window.__yk.S.phase === 'ready', null, 10000);

  // ---- 11c. which version the app runs, and "Check for a new version"
  const built = (/VERSION = '([0-9a-f]+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'site', 'sw.js'), 'utf8')) || [])[1];
  const toastSays = (page, re, ms) => until(page, src => [...document.querySelectorAll('.toast')].some(t => new RegExp(src).test(t.textContent)), re.source, ms);
  const openAccount = async page => { await page.locator('.side-top .me').click(); await page.locator('.menu .mi', { hasText: 'Account and sync' }).click(); await page.waitForSelector('#set-account'); };
  const askVersion = page => page.locator('.set-b button', { hasText: 'Check for a new version' }).click();
  await openAccount(B);
  check('settings name the version this device runs', !!built && (await B.locator('#set-version').innerText()).includes(built), built + ' / ' + (await B.locator('#set-version').innerText().catch(() => 'no line')));
  await askVersion(B);
  check('nothing newer is out: it says so and stays where it is', (await toastSays(B, /newest version of GSD list/)) && (await B.locator('#set-version').count()) === 1);
  srv.state.swDown = true;
  await askVersion(B);
  check('the version cannot be read: it says so and changes nothing', (await toastSays(B, /could not be checked/)) && (await B.locator('#set-version').count()) === 1 && !(await B.locator('.set-b button', { hasText: 'Check for a new version' }).isDisabled()));
  const checkBtn = B.locator('.set-b button', { hasText: 'Check for a new version' }), restartBtn = B.locator('.set-b button', { hasText: 'Restart GSD list' });
  const versionLine = () => B.locator('#set-version').innerText().catch(() => 'no line');
  // The time limit of a check runs from his tap (45 s; a test sets its own). A check never hangs without a word.
  const limit = ms => B.evaluate(n => { window.__YK_UPD_WAIT__ = n; }, ms);
  const toasts = () => B.locator('.toast').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' ').trim()).join(' / '));
  const quietB = () => until(B, () => !document.querySelector('.toast'), null, 9000);
  await quietB();
  srv.state.swDown = false; srv.state.siteHold = 'sw.js'; await limit(1500);                        // the version file is asked for and no answer comes
  await askVersion(B); await B.waitForTimeout(300);
  const held = (await checkBtn.isDisabled()) && (await toasts()) === '';
  const gaveUp = await toastSays(B, /could not be checked/, 10000), free1 = !(await checkBtn.isDisabled());
  srv.state.siteHold = null; await B.waitForTimeout(1200);                                          // the answer comes after all
  const late = await toasts();
  check('a version file that is never answered: the check ends at its time limit, says so and frees the button; the late answer says nothing more',
    held && gaveUp && free1 && (late === '' || late === 'The version could not be checked. This needs a connection.') && (await restartBtn.count()) === 0, [held, gaveUp, free1, late].join(' :: '));
  await quietB();
  srv.state.swVersion = 'feedfacecafe'; srv.state.swOldOwn = true; await limit(20000);              // a newer version is out, but the browser's own look is still handed the older file
  await askVersion(B);
  const notYet = await toastSays(B, /not ready yet/, 8000);
  check('the page reads a newer version while the browser is still handed the older one: nothing is called ready, and no restart is offered',
    notYet && !(await checkBtn.isDisabled()) && (await restartBtn.count()) === 0 && !/newer one is ready/.test(await versionLine()) && (await versionLine()).includes(built), notYet + ' :: ' + (await toasts()) + ' :: ' + (await versionLine()));
  await quietB();
  srv.state.swOldOwn = false; srv.state.swHoldOwn = true; await limit(1500);                        // now the browser's own fetch of the newer version gets no answer
  await askVersion(B);
  const notYet2 = await toastSays(B, /not ready yet/, 10000), free2 = !(await checkBtn.isDisabled());
  check('the browser\'s own fetch of the newer version gets no answer: the check ends at its time limit, says that the newer version is not ready yet and frees the button',
    notYet2 && free2 && (await restartBtn.count()) === 0, notYet2 + ' :: ' + free2 + ' :: ' + (await toasts()));
  srv.state.siteFail = 'app.js'; srv.state.swHoldOwn = false;                                       // the answer comes after all: the fetch goes on unseen, and one of the files cannot be fetched
  await B.waitForTimeout(1500);
  for (let i = 0; i < 60 && !(await B.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !r || (!r.installing && !r.waiting)))); i++) await B.waitForTimeout(250);
  const silent = await toasts();
  check('a fetch that fails after its check has ended says nothing', silent === '' || /not ready yet/.test(silent), silent);
  await quietB(); await limit(20000);
  srv.state.swDown = false; srv.state.swVersion = 'feedfacecafe'; srv.state.siteFail = 'app.js';   // a newer version is published, but one of its files cannot be fetched
  await B.evaluate(() => { window.__before = true; });
  await askVersion(B);
  const notLoaded = await toastSays(B, /could not be loaded/, 30000);
  check('a newer version that cannot be fetched completely: it says so, the button is free again and the app stays as it is',
    notLoaded && !(await checkBtn.isDisabled()) && (await restartBtn.count()) === 0 && (await versionLine()).includes(built) && (await B.evaluate(() => window.__before === true)), notLoaded + ' ' + (await versionLine()));
  srv.state.siteFail = null; srv.state.siteHold = 'app.js';                                         // now it can, slowly
  await quietB(); await limit(4000);
  await askVersion(B);
  const loading = await toastSays(B, /newer version is loading/, 30000);
  // he does not wait for it: he closes the settings and types a task
  await B.keyboard.press('Escape'); await B.waitForSelector('.set', { state: 'detached' });
  await B.keyboard.press('q'); await B.waitForSelector('#qa-name'); await B.keyboard.type('Typed while the new version loads');
  srv.state.siteHold = null;                                                                        // the files arrive and the newer version takes over
  const ready = await toastSays(B, /new version of GSD list is ready/, 30000);
  await B.waitForTimeout(4500);                                                                     // longer than the time limit of the check: an ended check says nothing more
  check('a newer version that arrives while he types does not restart the app: his text stays, the restart is on offer, and the ended check says nothing more',
    loading && ready && (await B.evaluate(() => window.__before === true)) && (await B.locator('#qa-name').inputValue().catch(() => 'no field')) === 'Typed while the new version loads' && (await B.locator('.toast button', { hasText: 'Reload' }).count()) === 1 && (await toasts()) === 'A new version of GSD list is ready. Reload',
    loading + ' ' + ready + ' ' + (await B.locator('#qa-name').inputValue().catch(() => 'no field')) + ' :: ' + (await toasts()));
  await B.keyboard.press('Enter');
  const typed = await until(B, () => [...window.__yk.S.tasks.values()].some(t => t.content === 'Typed while the new version loads'));
  await B.keyboard.press('Escape'); await B.waitForSelector('.qa', { state: 'detached' }).catch(() => {});
  await openAccount(B);
  check('the settings say that a newer version is ready and offer the restart instead of the check', typed && /newer one is ready/.test(await versionLine()) && (await versionLine()).includes(built) && (await restartBtn.count()) === 1 && (await checkBtn.count()) === 0, await versionLine());
  await settled(B);
  await restartBtn.click();
  const restarted = await until(B, () => !window.__before && !!window.__yk && window.__yk.S.phase === 'ready', null, 30000);
  const kept = await B.evaluate(() => caches.keys()).catch(e => ['error ' + e.message]);
  await openAccount(B);
  check('the restart starts the newer version, and the settings name it', restarted && kept.length === 1 && kept[0] === 'gsd-list-feedfacecafe' && (await versionLine()).includes('feedfacecafe') && (await checkBtn.count()) === 1 && (await restartBtn.count()) === 0, restarted + ' ' + JSON.stringify(kept) + ' ' + (await versionLine()));
  await askVersion(B);
  check('asked again it is the newest one', await toastSays(B, /newest version of GSD list/));
  // The restart button comes where the check button was. A second tap that was meant for "Check for a new version" (here:
  // a click in the very moment the restart button is there) must not restart the app. A tap a second later does.
  await quietB();
  srv.state.swVersion = 'c0ffee123456';
  await B.evaluate(() => { window.__before = true; window.__hit = 0;
    const tick = () => { const b = [...document.querySelectorAll('.set-b button')].find(x => /Restart GSD list/.test(x.textContent)); if (b) { b.click(); window.__hit = 1; } else requestAnimationFrame(tick); };
    requestAnimationFrame(tick); });
  await askVersion(B);
  const hit = await until(B, () => window.__hit === 1, null, 15000);
  await B.waitForTimeout(600);
  const stayed = await B.evaluate(() => window.__before === true && window.__hit === 1).catch(() => false);
  await B.waitForTimeout(700);                                                                      // its first second is over
  const offered = (await restartBtn.count()) === 1 && !(await restartBtn.isDisabled());
  if (offered) await restartBtn.click();
  const restarted2 = await until(B, () => !window.__before && !!window.__yk && window.__yk.S.phase === 'ready', null, 30000);
  await openAccount(B);
  check('a click in the moment the restart button appears does not restart the app; a click a second later does',
    hit && stayed && offered && restarted2 && (await versionLine()).includes('c0ffee123456'), [hit, stayed, offered, restarted2, await versionLine()].join(' :: '));
  // An answer that comes after its check has ended never touches a later check, also when it is a failure.
  await quietB();
  srv.state.swPark = []; await limit(1500);
  await askVersion(B);                                                                              // check 1: its request gets no answer and the check ends at its limit
  const ended1 = await toastSays(B, /could not be checked/, 10000);
  await quietB(); await limit(20000);
  await askVersion(B);                                                                              // check 2 asks too
  for (let i = 0; i < 100 && srv.state.swPark.length < 2; i++) await B.waitForTimeout(50);
  const parked = srv.state.swPark.length;
  if (parked === 2) srv.state.swPark[0](503);                                                       // check 1's request fails at last
  await B.waitForTimeout(700);
  const busy2 = await checkBtn.isDisabled(), quiet2 = await toasts();
  const park = srv.state.swPark; srv.state.swPark = null; park.slice(1).forEach(f => f(200));       // check 2 gets its answer
  const own2 = await toastSays(B, /newest version of GSD list/, 8000);
  check('a failure that arrives after its check has ended does not end the next check: that one goes on and gives its own answer',
    ended1 && parked === 2 && busy2 && quiet2 === '' && own2 && !(await checkBtn.isDisabled()), [ended1, parked, busy2, quiet2, own2].join(' :: '));
  // A worker that an earlier check watched is replaced by a still newer version during a later check: that is no failed
  // fetch. Only a page that opened without a worker gets there (after a takeover any other page offers the restart, not
  // the check), so this device forgets its worker and opens the app anew.
  await quietB();
  await B.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r && r.unregister()));
  await B.reload();
  const anew = await until(B, () => !!window.__yk && window.__yk.S.phase === 'ready', null, 30000);
  for (let i = 0; i < 80 && !(await B.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!(r && r.active)))); i++) await B.waitForTimeout(250);
  const noWorker = await B.evaluate(() => window.__yk && true).then(() => true, () => false);
  await openAccount(B);
  srv.state.swVersion = 'deadbeef0001'; srv.state.siteHold = 'app.js'; await limit(1500);          // the next version arrives slowly: check 1 watches its worker and ends at its limit
  await askVersion(B);
  const l1 = await toastSays(B, /newer version is loading/, 10000), n1 = await toastSays(B, /not ready yet/, 10000);
  srv.state.siteHold = null;                                                                        // it arrives and takes over
  for (let i = 0; i < 80 && !(await B.evaluate(() => caches.keys().then(k => k.length === 1 && k[0] === 'gsd-list-deadbeef0001'))); i++) await B.waitForTimeout(250);
  await quietB();
  srv.state.swVersion = 'deadbeef0002'; await limit(20000);                                         // a still newer one: it replaces the worker that check 1 watched
  const asks = (await checkBtn.count()) === 1;
  if (asks) await askVersion(B);
  const end2 = await until(B, () => [...document.querySelectorAll('.toast')].some(t => /is ready|could not be loaded|could not be checked|not ready yet/.test(t.textContent)), null, 20000), said2 = await toasts();
  check('a worker that an earlier check watched is replaced by a still newer version during a later check: the later check says "ready", not "could not be loaded"',
    anew && noWorker && l1 && n1 && asks && end2 && said2 === 'A new version of GSD list is ready. Reload' && (await restartBtn.count()) === 1, [anew, l1, n1, asks, end2, said2].join(' :: '));
  await B.keyboard.press('Escape'); await B.waitForSelector('.set', { state: 'detached' });
  check('the restart loses nothing', (await settled(B)) && (await settled(A)) && (await yk(B, () => window.__yk.S.tasks.size)) === (await yk(A, () => window.__yk.S.tasks.size)) && (await yk(A, () => [...window.__yk.S.tasks.values()].some(t => t.content === 'Typed while the new version loads'))) && (await B.locator('.auth-card').count()) === 0);

  // ---- 12. account: backup, password, sign out
  await B.locator('.side-top .me').click(); await B.locator('.menu .mi', { hasText: 'Account and sync' }).click(); await B.waitForSelector('#set-account');
  await B.waitForTimeout(200); await shot(B, 'web-8-account-settings');
  check('settings show the account and that everything is saved', /Signed in as/.test(await B.locator('.set-b').innerText()) && /Everything is saved/.test(await B.locator('.set-b').innerText()), (await B.locator('.set-b').innerText()).slice(0, 200));
  const [dl] = await Promise.all([B.waitForEvent('download'), B.locator('.set-b button', { hasText: 'Save a backup file' }).click()]);
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const nTasks = await yk(B, () => window.__yk.S.tasks.size);
  check('the backup file holds every document', backup.app === 'GSD list' && backup.docs.filter(d => d.col === 'tasks').length === nTasks && backup.docs.some(d => d.col === 'meta' && d.id === 'settings'), backup.docs.length);
  await B.locator('.set-b button', { hasText: 'Change password' }).click(); await B.fill('#f-pw', PW2); await B.locator('.dlg button[type=submit]').click();
  check('password change is confirmed', await until(B, () => [...document.querySelectorAll('.toast')].some(t => /Password changed/.test(t.textContent))));
  await B.locator('.set-b button', { hasText: 'Sign out' }).click(); await B.locator('.dlg .btn.pri').click();
  check('sign out returns to the sign-in screen', await until(B, () => !!document.querySelector('.auth-card h1') && /Sign in/.test(document.querySelector('.auth-card h1').textContent), null, 10000),
    await B.evaluate(() => JSON.stringify({ body: document.body.innerText.slice(0, 300), st: window.__yk && window.__yk.GSD.status(), auth: window.__yk && window.__yk.S.auth })).catch(e => 'eval failed: ' + e.message));
  const left = await B.evaluate(() => new Promise(res => { const rq = indexedDB.open('gsd-list'); rq.onsuccess = () => { const d = rq.result; if (!d.objectStoreNames.contains('docs')) { res(0); return; } const c = d.transaction(['docs'], 'readonly').objectStore('docs').count(); c.onsuccess = () => res(c.result); c.onerror = () => res(-1); }; rq.onerror = () => res(-1); }));
  check('the device forgets its saved copy on sign out', left === 0, left);
  await B.fill('#au-email', EMAIL); await B.fill('#au-pw', PW); await B.locator('.auth-card button[type=submit]').click();
  check('the old password no longer works', await until(B, () => /Wrong email or password/.test(document.querySelector('.auth-err') ? document.querySelector('.auth-err').textContent : '')));
  await B.fill('#au-pw', PW2); await B.locator('.auth-card button[type=submit]').click();
  check('the new password signs in and loads everything again', await until(B, n => window.__yk.S.phase === 'ready' && window.__yk.S.tasks.size === n, nTasks, 15000), await yk(B, () => window.__yk.S.tasks.size) + ' vs ' + nTasks);

  // ---- 12b. forgotten password: a new setup link gives the same account a new sign-in
  const uidBefore = (await srv.sql('select user_id from private.gsd_owner')).rows[0].user_id;
  await srv.setSetupCode('Recovery_Code-abcdefghijklmnop123');
  const fresh = await device('new phone', { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const C = fresh.page;
  await C.goto(srv.siteUrl + '#setup=Recovery_Code-abcdefghijklmnop123');
  check('a new setup link offers "Set a new sign-in"', await until(C, () => /Set a new sign-in/.test(document.querySelector('.auth-card h1') ? document.querySelector('.auth-card h1').textContent : '')), await C.locator('.auth-card').innerText().catch(() => ''));
  await C.fill('#au-email', 'second@example.com'); await C.fill('#au-pw', 'brand new pass 9'); await C.fill('#au-pw2', 'brand new pass 9'); await C.locator('.auth-card button[type=submit]').tap();
  check('the new sign-in opens the same tasks', await until(C, n => window.__yk.S.phase === 'ready' && window.__yk.S.tasks.size === n, nTasks, 15000), await yk(C, () => window.__yk && window.__yk.S.tasks.size).catch(() => 'no app'));
  const after = (await srv.sql('select (select user_id from private.gsd_owner) uid, (select count(*) from auth.users) n, (select email from auth.users) email')).rows[0];
  check('it is the same single account', after.uid === uidBefore && Number(after.n) === 1 && after.email === 'second@example.com', JSON.stringify(after));
  await fresh.ctx.close();

  // ---- 13. what is on the server equals what the devices show
  const server = (await srv.sql("select id, data from public.docs where col = 'tasks' and not deleted")).rows;
  const local = await yk(A, () => [...window.__yk.S.tasks.values()].map(t => { const { id, ...rest } = t; return [id, rest]; }));
  const canon = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => { a[x] = v[x]; return a; }, {}) : v));
  const sm = new Map(server.map(r => [r.id, canon(r.data)])), diff = local.filter(([id, d]) => sm.get(id) !== canon(d)).map(x => x[0]);
  check('server and phone hold identical tasks', server.length === local.length && diff.length === 0, server.length + ' vs ' + local.length + ' diff ' + diff.slice(0, 5).join(','));
  check('no page errors', errs.length === 0, errs.slice(0, 6).join('\n     '));

  await browser.close(); await srv.stop(); fake.stopDb();
  console.log(failed ? failed + ' check(s) FAILED' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', (e.stack || e.message).split('\n').slice(0, 8).join('\n')); try { fake.stopDb(); } catch (x) { /* ignore */ } process.exit(2); });

// Standalone app, end to end: real schema in a local Postgres, the real Supabase client library, and two devices
// (a phone and a computer) that sign in, sync live, work offline and merge their changes.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const fake = require('./fake-supabase');
const { buildSeed } = require('./seed');
const SP = process.env.GSD_TEST_OUT || path.join(__dirname, '..', '.test-out');
const SHOTS = path.join(SP, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
// The made-up list, dated from today in Tokyo (the devices in this test use the real clock).
const seed = buildSeed({ today: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), legacy: false });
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
  check('completing it on the computer shows on the phone', await until(A, id => { const t = window.__yk.S.tasks.get(id); return !!t && t.checked === true; }, tp.id));
  await settled(A); await settled(B);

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
  check('finishing the task moves it to the finished list in the vault', !!n3 && /\nUp: \[Finished tasks\]\(DONE\.md\)/.test(n3) && files['GSD list/Tasks/DONE.md'].includes('Offline two, renamed') && !files['GSD list/Tasks/INDEX.md'].includes('Offline two, renamed'));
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

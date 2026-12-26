/* ===== App shell: dialogs, search, settings, keyboard, phone navigation ===== */
/* A question that is open over the page lies above the messages (300) and below cards and menus (310): a message about
   the task closed before must never cover one of its buttons or take a tap that was meant for it. */
/** The dimmed surround of such a question covers the messages, and a tap on it closes the question. A message that is
    still drawn there is not part of that surround: a tap on its button presses the button (the Undo of the task closed
    before), a tap elsewhere on it does nothing, and the question stays open with what was typed into it. */
function toastUnder(e) {
  if (!document.elementsFromPoint) return false;
  for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
    if (!el.closest || !el.closest('.toast')) continue;
    const b = el.closest('.toast button'); if (b) b.click();
    return true;
  }
  return false;
}
const offBox = (e, close) => { if (e.target === e.currentTarget && !toastUnder(e)) close(); };
function ConfirmDialog({ o, close }) {
  return html`<div class="scrim" style="z-index:305" onMouseDown=${e => offBox(e, close)}><div class="dlg" role="alertdialog" aria-label=${o.title}>
    <h2>${o.title}</h2><p>${o.text}</p>
    <div class="row"><button class="btn sec" onClick=${close}>Cancel</button>${o.alt ? html`<button class="btn sec" onClick=${() => { close(); o.alt.fn(); }}>${o.alt.label}</button>` : null}<button class=${cx('btn pri')} onClick=${() => { close(); o.onOk(); }}>${o.ok || 'OK'}</button></div></div></div>`;
}
/** "Not needed": the task leaves the list without being done. The reason is optional: one tap on a ready one, a few words, or nothing.
    A repeating task is skipped for this time unless he stops it for good. On a task already closed as not needed it edits the reason. */
function NotNeededDialog({ id, close, then }) {
  const t = S.tasks.get(id), edit = !!t && t.closedAs === 'notneeded' && t.checked, cur = edit ? closedWhy(t) : '';
  const c0 = CLOSE_REASONS.find(r => cur === r || cur.startsWith(r + ': ')) || '';
  const [chip, setChip] = useState(c0), [txt, setTxt] = useState(c0 ? cur.slice(c0.length + 2) : cur), [once, setOnce] = useState(true), [, again] = useState(0), ref = useFocus();
  useEffect(() => { if (!t) { close(); UI.toast('This task was deleted elsewhere while this box was open. Nothing was saved.'); } }, [!t]);
  useEffect(() => () => { if (then) then(); }, []);      // the close step that opened this box gets the keyboard back when it closes
  if (!t) return null;
  const rec = !t.checked && !!nextDate(t), why = [chip, txt.trim()].filter(Boolean).join(': ');      // on its last date a repeating task closes like any other
  // what else saving does, said before he saves: open sub-tasks close with it, and a change of outcome takes along the sub-tasks that were closed with it
  const kids = !t.checked && !(rec && once) ? descendants(id).filter(k => !k.checked).length : 0, along = t.checked && !edit ? turnedWith(t).length : 0;
  const also = kids ? 'Also closes its ' + kids + (kids === 1 ? ' open sub-task.' : ' open sub-tasks.') : along ? 'Also changes the ' + along + (along === 1 ? ' sub-task' : ' sub-tasks') + ' closed with it.' : '';
  const submit = e => {
    e.preventDefault();
    // "Skip this time" was offered because the task had a next date. When that is gone at the moment of saving (the day
    // has turned, its last date has come), nothing is saved: the box shows what saving means now, and he decides again.
    if (rec && once && !nextDate(S.tasks.get(id))) { again(n => n + 1); UI.toast('It does not repeat after this time any more. Look again before you save.'); return; }
    close(); if (!(rec && once && A.nextRound(id, 'skip', why))) A.closeTask(id, 'notneeded', why);
  };
  return html`<div class="scrim" style="z-index:305" onMouseDown=${e => offBox(e, close)}><form class="dlg nn-dlg" role="dialog" aria-label="Not needed" onSubmit=${submit}>
    <h2>${edit ? 'Why it was not needed' : 'Not needed'}</h2>
    <p><b>${clip(plainText(titleOf(t)) || 'This task', 90)}</b>${edit ? '' : t.checked ? ' changes from done to not needed.' : rec ? ' repeats (' + t.due.string + ').' : ' leaves the list without being done. It stays under Closed, marked as not needed.'}</p>
    ${rec ? html`<div class="seg" role="group" aria-label="How long">
        <button type="button" class=${cx(once && 'on')} aria-pressed=${once ? 'true' : 'false'} onClick=${() => setOnce(true)}>Skip this time</button>
        <button type="button" class=${cx(!once && 'on')} aria-pressed=${once ? 'false' : 'true'} onClick=${() => setOnce(false)}>Stop for good</button></div>
      <p class="nn-note">${once ? 'It moves to its next date and keeps repeating.' : 'It stops repeating and stays under Closed, marked as not needed.'}</p>` : null}
    ${also ? html`<p class="nn-note nn-also">${also}</p>` : null}
    <div class="nn-lb">Why? <span>Optional</span></div>
    <div class="chips">${CLOSE_REASONS.map(r => html`<button type="button" key=${r} class=${cx('chip', chip === r && 'on')} aria-pressed=${chip === r ? 'true' : 'false'} onClick=${() => setChip(chip === r ? '' : r)}>${r}</button>`)}</div>
    <input ref=${ref} id="nn-why" class="fld" value=${txt} maxlength="200" autocomplete="off" aria-label="Reason in your own words" placeholder=${chip ? 'Add a few words' : 'Or say it in your own words'} onInput=${e => setTxt(e.target.value)}/>
    <div class="row" style="margin-top:16px"><button type="button" class="btn sec" onClick=${close}>Cancel</button><button type="submit" class="btn pri">${edit ? 'Save' : rec && once ? 'Skip this time' : 'Mark not needed'}</button></div>
  </form></div>`;
}
function FormDialog({ f, close }) {
  const [v, setV] = useState({ ...f.initial }), ref = useFocus();
  const ok = f.fields.every(x => !x.required || String(v[x.key] || '').trim());
  const submit = e => { e.preventDefault(); if (!ok) return; close(); f.onOk(v); };
  return html`<div class="scrim" style="z-index:305" onMouseDown=${e => offBox(e, close)}><form class="dlg" onSubmit=${submit}>
    <h2>${f.title}</h2>
    ${f.fields.map((x, i) => (x.type === 'check'
      ? html`<label style="display:flex;gap:8px;align-items:center;margin:12px 0"><input id=${'f-' + x.key} type="checkbox" checked=${!!v[x.key]} onChange=${e => setV({ ...v, [x.key]: e.target.checked })}/>${x.label}</label>`
      : html`<div style="margin:10px 0"><label for=${'f-' + x.key} style="display:block;font-size:12px;font-weight:600;color:var(--fg-2);margin-bottom:4px">${x.label}</label>
        ${x.type === 'select'
          ? html`<select id=${'f-' + x.key} class="fld" onChange=${e => setV({ ...v, [x.key]: e.target.value })}>${x.options.map(([val, lb]) => html`<option value=${val} selected=${v[x.key] === val}>${lb}</option>`)}</select>`
          : html`<input id=${'f-' + x.key} ref=${i === 0 ? ref : null} class="fld" type=${x.type === 'password' ? 'password' : 'text'} autocomplete=${x.type === 'password' ? 'new-password' : 'off'} value=${v[x.key] || ''} placeholder=${x.placeholder || ''} onInput=${e => setV({ ...v, [x.key]: e.target.value })}/>`}</div>`))}
    <div class="row" style="margin-top:16px"><button type="button" class="btn sec" onClick=${close}>Cancel</button><button type="submit" class="btn pri" disabled=${!ok}>${f.ok || 'Save'}</button></div>
  </form></div>`;
}

function SearchModal({ close }) {
  const [q, setQ] = useState(''), [idx, setIdx] = useState(0), ref = useRef(null), I = ix();
  useLayoutEffect(() => { if (ref.current) ref.current.focus(); }, []);   // before it is drawn: keys typed right after "/" never go lost
  const f = q.trim().toLowerCase(), items = [];
  const navs = [['Inbox', 'inbox', 'inbox'], ['Today', 'today', 'cal'], ['Upcoming', 'upcoming', 'upcoming'], ['Matrix', 'matrix', 'matrix'], ['Filters & Labels', 'filters-labels', 'filters'], ['Closed', 'completed', 'done']];
  if (!f) {
    navs.forEach(([l, v, ic]) => items.push({ icon: html`<${Ic} n=${ic} s=${18}/>`, label: 'Go to ' + l, fn: () => go(v) }));
    I.projects.forEach(p => items.push({ icon: html`<${Hash} color=${p.color} s=${18}/>`, label: p.name, fn: () => go('project', p.id) }));
  } else {
    const words = f.split(/\s+/), hit = s => { s = String(s || '').toLowerCase(); return words.every(w => s.includes(w)); };
    navs.filter(n => hit(n[0])).forEach(([l, v, ic]) => items.push({ icon: html`<${Ic} n=${ic} s=${18}/>`, label: 'Go to ' + l, fn: () => go(v) }));
    I.projects.filter(p => hit(p.name)).forEach(p => items.push({ icon: html`<${Hash} color=${p.color} s=${18}/>`, label: p.name, right: 'Project', fn: () => go('project', p.id) }));
    labelList().filter(l => hit(l.name)).forEach(l => items.push({ icon: html`<${Ic} n="tag" s=${18}/>`, label: l.name, right: 'Label', fn: () => go('label', l.id) }));
    const all = [...S.tasks.values()], seen = new Set(), add = t => { if (seen.has(t.id) || seen.size >= 40) return; seen.add(t.id); items.push({ icon: html`<${Chk} t=${t} onClick=${e => { if (!kinGoing(t)) askClose(e, t); }}/>`, label: titleOf(t), right: projName(t.projectId), done: t.checked, fn: () => UI.openTask(t.id) }); };
    all.filter(t => !t.checked && hit(t.content)).forEach(add);
    all.filter(t => !t.checked && hit((t.content || '') + ' ' + (t.description || '') + ' ' + (t.labels || []).join(' ') + ' ' + (t.comments || []).map(c => c.content).join(' '))).forEach(add);
    all.filter(t => t.checked && hit(t.content)).forEach(add);
  }
  const cur = Math.min(idx, Math.max(0, items.length - 1)), run = it => { close(); it.fn(); };
  return html`<div class="scrim" onMouseDown=${e => { if (e.target === e.currentTarget) close(); }}><div class="find" role="dialog" aria-label="Search">
    <div class="find-in"><${Ic} n="search" s=${20}/><input ref=${ref} id="search-in" value=${q} placeholder="Search tasks, projects and labels" aria-label="Search" onInput=${e => { setQ(e.target.value); setIdx(0); }}
      onKeyDown=${e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(Math.min(items.length - 1, cur + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(Math.max(0, cur - 1)); } else if (e.key === 'Enter' && items[cur]) run(items[cur]); }}/>
      <button class="ibtn" aria-label="Close search" onClick=${close}><${Ic} n="close" s=${20}/></button></div>
    <div class="find-l">${items.map((it, i) => html`<button class=${cx('mi', i === cur && 'act')} onClick=${() => run(it)} onMouseMove=${() => i !== cur && setIdx(i)}>
        <span class="ic">${it.icon}</span><span class="tx" style=${it.done ? { textDecoration: 'line-through', color: 'var(--fg-3)' } : null}>${it.label}</span>${it.right ? html`<span class="rt">${it.right}</span>` : null}</button>`)}
      ${items.length ? null : html`<div class="empty" style="padding:28px 16px"><b>No results</b>Try fewer or different words.</div>`}</div></div></div>`;
}


/* ---- standalone app only: sign-in, account, install ---- */
const Logo = ({ s }) => html`<svg width=${s || 40} height=${s || 40} viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#dc4c3e"/>
  <g fill="#fff"><rect x="11" y="11" width="19" height="19" rx="5" opacity=".6"/><rect x="11" y="34" width="19" height="19" rx="5" opacity=".6"/><rect x="34" y="34" width="19" height="19" rx="5" opacity=".6"/><rect x="34" y="11" width="19" height="19" rx="5"/></g>
  <path d="M38.500 20.500l3.600 3.700 6.600-7.200" fill="none" stroke="#dc4c3e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function AuthScreen() {
  const a = GSD.status(), create = !!a.setupCode && a.open === true, again = create && a.owner === true;
  const [email, setEmail] = useState(a.email || ''), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { if (a.owner == null) GSD.checkSetup(); const on = () => GSD.checkSetup(); window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, []);
  const submit = e => {
    e.preventDefault(); if (busy) return; setErr('');
    if (create && pw.length < 8) { setErr('Use a password with at least 8 characters.'); return; }
    if (create && pw !== pw2) { setErr('The two passwords are not the same.'); return; }
    setBusy(true);
    (create ? GSD.claim(email, pw) : GSD.signIn(email, pw)).catch(x => { setErr((x && x.message) || 'Something went wrong. Try again.'); setBusy(false); });
  };
  let body;
  if (a.auth === 'checking') body = html`<div class="auth-wait"><span class="spin"></span>Opening GSD list</div>`;
  else if (!a.configured) body = html`<p class="auth-note"><b>Not connected yet.</b><br/>This copy of the app has no database set. Ask Claude to finish the setup.</p>`;
  else if (a.owner === false && !create) body = html`<p class="auth-note"><b>This app is not set up yet.</b><br/>Open the one-time setup link from your Claude chat on this device. It lets you choose your own email and password.</p>`;
  else body = html`<form onSubmit=${submit}>
      <h1>${again ? 'Set a new sign-in' : create ? 'Create your sign-in' : 'Sign in'}</h1>
      <p class="auth-note">${again ? 'Choose a new email and password. Your tasks stay as they are.' : create ? 'You do this once. It becomes the only account: nobody else can sign up.' : 'Your tasks are private to your account.'}</p>
      <label for="au-email">Email</label>
      <input id="au-email" class="fld" type="email" name="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck=${false} required value=${email} onInput=${e => setEmail(e.target.value)}/>
      <label for="au-pw">${create ? 'Choose a password (8 characters or more)' : 'Password'}</label>
      <input id="au-pw" class="fld" type="password" name="password" autocomplete=${create ? 'new-password' : 'current-password'} required value=${pw} onInput=${e => setPw(e.target.value)}/>
      ${create ? html`<label for="au-pw2">Type the password again</label>
        <input id="au-pw2" class="fld" type="password" name="password2" autocomplete="new-password" required value=${pw2} onInput=${e => setPw2(e.target.value)}/>` : null}
      ${err ? html`<div class="auth-err" role="alert">${err}</div>` : null}
      <button type="submit" class="btn pri" disabled=${busy}>${busy ? html`<span class="spin"></span>` : null}${again ? 'Save and open' : create ? 'Create and open' : 'Sign in'}</button>
      ${create ? null : html`<p class="auth-foot">Forgot the password? Ask Claude in your GSD list chat to reset it.</p>`}
    </form>`;
  return html`<div class="auth"><div class="auth-card"><div class="auth-logo"><${Logo}/><span>GSD list</span></div>${body}</div></div>`;
}
const standaloneMode = () => { try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } };
/* The version this page was built as. The standalone app carries it in its page (tools/build.py writes it); the Claude page has none. */
const APP_VERSION = (() => { const m = document.querySelector('meta[name="gsd-version"]'), v = m && m.getAttribute('content'); return v && /^[0-9a-f]{6,40}$/.test(v) ? v : ''; })();
// busy: a check is running. ready: a newer version is on this device and starts with the next start of the app. wait: the
// time limit of the running check. n: counts the checks and their ends, so that a late answer to an ended check does
// nothing. at: when "ready" was said (the restart button takes no tap in its first second, see AccountSettings).
const UPD = { busy: false, ready: false, wait: 0, n: 0, at: 0 };
const updEnd = msg => { clearTimeout(UPD.wait); UPD.wait = 0; UPD.busy = false; UPD.n++; if (msg) UI.toast(msg, null, null, 'version'); emit(); };
/** A newer version is on this device. The app never restarts by itself, also not when he asked for the newer version:
    a restart takes whatever is being typed with it. It says so and offers the restart, here and in the settings. */
const updReady = () => { UPD.ready = true; UPD.at = performance.now(); setTimeout(emit, 1050); updEnd(); UI.toast('A new version of GSD list is ready.', () => location.reload(), 'Reload', 'version'); };
/** Looks for a newer version of the app and fetches it. The app does the same by itself each time it opens; this is for
    "do I have the newest one?". Every check ends with a message and a free button: its time limit runs from his tap, so
    a connection that takes a request and never answers ends there too. */
function checkVersion() {
  if (UPD.busy) return;
  const my = ++UPD.n, mine = () => UPD.busy && UPD.n === my, sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const NOT_YET = 'The newer version is not ready yet. Close GSD list and open it again in a minute.', NO_CHECK = 'The version could not be checked. This needs a connection.';
  let newer = false;                                                            // this check has read that a newer version is out
  UPD.busy = true;
  UPD.wait = setTimeout(() => { if (mine()) updEnd(newer ? NOT_YET : NO_CHECK); }, window.__YK_UPD_WAIT__ > 0 ? window.__YK_UPD_WAIT__ : 45000);
  emit();
  fetch('sw.js', { cache: 'no-store' }).then(r => r.ok ? r.text() : Promise.reject(new Error('status ' + r.status))).then(t => {
    if (!mine()) return;                                                        // the time was up: a late answer says nothing
    const m = /VERSION = '([0-9a-f]{6,40})'/.exec(t), v = m && m[1];
    if (!v) throw new Error('no version');
    if (v === APP_VERSION) { UPD.ready = false; updEnd('This is the newest version of GSD list.'); return; }
    newer = true;
    // The browser fetches the newer version (or goes on with a fetch that is under way).
    return (sw ? sw.getRegistration() : Promise.resolve(null)).then(reg => reg ? reg.update().then(() => reg) : null).then(reg => {
      if (!mine()) return;                                                      // ended meanwhile: the newer version took over (the listener at the start said so), or the time was up
      const w = reg && (reg.installing || reg.waiting);
      if (w) {
        UI.toast('A newer version is loading.', null, null, 'version');
        // Its fetch can fail (a file did not arrive). The listener belongs to this check alone: a worker also ends as
        // "redundant" when a later version replaces it, long after this check.
        w.addEventListener('statechange', () => { if (w.state === 'redundant' && mine()) updEnd('The newer version could not be loaded. Try again in a minute.'); });
        return;
      }
      // Nothing is being fetched. The newer version is on the device when nothing keeps an older copy here (a restart
      // reads the page from the server), or when its files are here completely: its cache holds the page. The cache's
      // name alone tells nothing: a cache is there, empty, from the first moment of a fetch and stays after a failed
      // one. Otherwise the browser was handed the older version file once more (right after a release two servers can
      // disagree for a moment), and nothing newer is here yet.
      if (!reg) { updReady(); return; }
      const name = 'gsd-list-' + v;
      return caches.has(name).then(has => has ? caches.open(name).then(c => c.match('index.html')) : null).then(hit => { if (mine()) { if (hit) updReady(); else updEnd(NOT_YET); } });
    });
  }).catch(() => { if (mine()) updEnd(NO_CHECK); });
}
function AccountSettings() {
  const n = GSD.status(), file = useRef(null), p = n.pending;
  const line = !n.online ? 'You are offline. ' + (p ? p + (p === 1 ? ' change is' : ' changes are') + ' kept on this device and will be sent when you are back online.' : 'You see the tasks saved on this device.')
    : n.error ? 'The server did not accept the last sync: ' + n.error
    : p ? 'Saving ' + p + (p === 1 ? ' change' : ' changes') + '.'
    : 'Everything is saved' + (n.lastSync ? ' (last checked ' + fmtStamp(new Date(n.lastSync).toISOString()) + ').' : '.');
  const save = () => {
    const blob = new Blob([JSON.stringify(GSD.exportAll(), null, 1)], { type: 'application/json' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'gsd-list-backup-' + todayYmd() + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const load = e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    f.text().then(t => { const k = GSD.importAll(JSON.parse(t)); UI.toast('Loaded ' + k + ' items from the backup.'); }).catch(x => UI.toast((x && x.message && /backup/.test(x.message)) ? x.message : 'That file could not be read as a GSD list backup.'));
  };
  const newPw = () => UI.form({ title: 'Change password', ok: 'Change', initial: { pw: '' }, fields: [{ key: 'pw', label: 'New password (8 characters or more)', type: 'password', required: true }],
    onOk: v => { if (String(v.pw).length < 8) { UI.toast('The password needs at least 8 characters. Nothing was changed.'); return; } GSD.changePassword(v.pw).then(() => UI.toast('Password changed.'), x => UI.toast(x.message || 'The password was not changed.')); } });
  const out = () => UI.confirm({ title: 'Sign out on this device?', text: p ? p + (p === 1 ? ' change has' : ' changes have') + ' not reached the server yet and will be lost if you sign out now.' : 'Your tasks stay in your account. This device forgets its saved copy.', ok: 'Sign out', onOk: () => GSD.signOut() });
  return html`<h3 id="set-account">Account and sync</h3>
    <p>Signed in as <b>${n.email || 'your account'}</b>. ${line}</p>
    <div class="row"><button class="btn sec" onClick=${() => { GSD.syncNow(); UI.toast('Checking for changes.'); }}><${Ic} n="sync" s=${16}/>Sync now</button>
      <button class="btn sec" onClick=${newPw}>Change password</button><button class="btn sec" onClick=${out}>Sign out</button></div>
    <h3>Backup</h3>
    <p>A backup file holds every task, project, label and setting. Loading one adds or replaces items with the same id and never deletes anything.</p>
    <div class="row"><button class="btn sec" onClick=${save}>Save a backup file</button><button class="btn sec" onClick=${() => file.current && file.current.click()}>Load a backup file</button>
      <input ref=${file} type="file" accept="application/json,.json" style="display:none" aria-label="Backup file" onChange=${load}/></div>
    ${APP_VERSION ? html`<h3>Version</h3>
      <p id="set-version">This device runs version <b>${APP_VERSION}</b>. ${UPD.ready ? 'A newer one is ready: it starts when GSD list is restarted.' : 'GSD list looks for a newer one each time it opens.'}</p>
      <div class="row">${UPD.ready
        // The restart button comes where the check button was. In its first second it takes no tap: a second tap that
        // was meant for "Check for a new version" must not restart the app.
        ? html`<button key="restart" class="btn pri" disabled=${performance.now() - UPD.at < 1000} onClick=${() => { if (performance.now() - UPD.at >= 1000) location.reload(); }}>Restart GSD list</button>`
        : html`<button key="check" class="btn sec" disabled=${UPD.busy} onClick=${checkVersion}>${UPD.busy ? html`<span class="spin"></span>` : null}Check for a new version</button>`}</div>` : null}
    ${standaloneMode() ? null : html`<h3>Install on this device</h3>
      <p>Android (Chrome): open the browser menu and choose "Add to Home screen" or "Install app". Computer (Chrome or Edge): use the install icon at the right end of the address bar. iPhone and iPad (Safari): Share, then "Add to Home Screen".</p>
      ${S.install ? html`<div class="row"><button class="btn pri" onClick=${installApp}>Install GSD list</button></div>` : null}`}`;
}
function ObsidianSettings() {
  const o = obsCfg(), v = Vault.state(), [vault, setVault] = useState(o.vault), [folder, setFolder] = useState(o.folder);
  useEffect(() => { setVault(o.vault); }, [o.vault]);
  const save = () => {
    const nv = vault.trim(), nf = folder.trim().replace(/^[\\/]+|[\\/]+$/g, '') || 'GSD list';
    if (nv === o.vault && nf === o.folder) return;
    setSettings({ obsidian: { vault: nv, folder: nf } });
    if (nf !== o.folder && v.connected) setTimeout(() => Vault.rewrite(), 300);
  };
  return html`<h3 id="set-obsidian">Obsidian</h3>
    <p>Every task has a note in your vault: its status, a short story of what happened and why, and the full history behind a fold. Claude sessions that read the vault see the same notes.</p>
    <div class="line"><label for="ob-vault">Vault name</label><input id="ob-vault" class="fld" style="width:200px" value=${vault} placeholder="SecondBrain" onInput=${e => setVault(e.target.value)} onBlur=${save}/></div>
    <div class="line"><label for="ob-folder">Folder inside the vault</label><input id="ob-folder" class="fld" style="width:200px" value=${folder} placeholder="GSD list" onInput=${e => setFolder(e.target.value)} onBlur=${save}/></div>
    ${!v.supported ? html`<p class="note">This device cannot write files into a folder. Connect the vault from GSD list on your computer (Chrome or Edge), where the notes are then kept up to date. Here, "Open in Obsidian" on a task copies its note and hands it to the Obsidian app.</p>`
      : !v.connected ? html`<p>On this computer the app can write the notes straight into the vault folder and keep them up to date while it is open.</p>
        <div class="row"><button class="btn pri" onClick=${() => Vault.connect()}>Choose the vault folder</button></div>`
      : html`<p>${v.paused ? 'Writing is paused: this computer asks again before the app may write into ' + v.name + '.' : 'Writing notes to ' + v.name + '/' + o.folder + (v.last ? ' (' + v.count + ' files, last checked ' + fmtStamp(new Date(v.last).toISOString()) + ').' : '.')}${v.error ? ' Last problem: ' + v.error : ''}</p>
        <div class="row">${v.paused ? html`<button class="btn pri" onClick=${() => Vault.resume()}>Resume</button>` : html`<button class="btn sec" disabled=${v.busy} onClick=${() => Vault.syncNow().then(() => UI.toast('All notes were written again.'))}>${v.busy ? html`<span class="spin"></span>` : null}Write all notes again</button>`}
          <button class="btn sec" onClick=${() => Vault.connect()}>Choose another folder</button><button class="btn sec" onClick=${() => Vault.disconnect()}>Stop writing notes</button></div>`}`;
}
function installApp() { const ev = S.install; if (!ev) return; S.install = null; emit(); try { ev.prompt(); } catch (e) { /* ignore */ } }

function SettingsModal({ section, close }) {
  const st = S.settings, [crit, setCrit] = useState(st.criteria || DEFAULT_CRITERIA), [name, setName] = useState(st.displayName || '');
  const [pull, setPull] = useState(null), [sorting, setSorting] = useState(null), body = useRef(null);
  useEffect(() => { const el = document.getElementById('set-' + section); if (el && body.current) body.current.scrollTop = el.offsetTop - 60; }, []);
  const doPull = () => {
    if (pull && pull.busy) return; setPull({ busy: true, msg: 'Asking Todoist…' });
    pullTodoist(msg => setPull({ busy: true, msg })).then(m => setPull({ msg: (m.tasks ? 'Added ' + m.tasks + (m.tasks === 1 ? ' task' : ' tasks') : 'Nothing new in Todoist') + (m.projects ? ', ' + m.projects + ' projects' : '') + '.' + (m.partial ? ' Todoist has more than this page could read in one go; the scheduled review brings in the rest.' : '') }),
      e => setPull({ msg: mcpError(e), err: true }));
  };
  const sortAll = () => {
    if (sorting && sorting.busy) return; setSorting({ busy: true, msg: 'Asking Claude…' });
    classifyTasks(ix().active.filter(inMatrix).map(t => t.id), { onProgress: (a, b) => setSorting({ busy: true, msg: a + ' of ' + b }) })
      .then(n => setSorting({ msg: 'Sorted ' + n + ' tasks.' }), e => setSorting({ msg: sampleError(e) }));
  };
  const K = (k, d) => html`<tr><td><span class="kbd">${k}</span></td><td>${d}</td></tr>`;
  return html`<div class="scrim" onMouseDown=${e => { if (e.target === e.currentTarget) close(); }}><div class="set" role="dialog" aria-label="Settings">
    <div class="set-h"><span>Settings</span><span class="sp"></span><button class="ibtn" aria-label="Close settings" onClick=${close}><${Ic} n="close" s=${22}/></button></div>
    <div class="set-b" ref=${body}>
      ${GSD ? html`<${AccountSettings}/><${ObsidianSettings}/>` : null}
      <h3 id="set-general">General</h3>
      <div class="line"><label for="set-name">Name shown in the sidebar</label><input id="set-name" class="fld" style="width:200px" value=${name} onInput=${e => setName(e.target.value)} onBlur=${() => name.trim() !== (st.displayName || '') && setSettings({ displayName: name.trim() })}/></div>
      <div class="line"><label for="set-df">Date format</label><select id="set-df" class="fld" onChange=${e => setSettings({ dateFormat: e.target.value })}>
        <option value="DMY" selected=${st.dateFormat !== 'MDY'}>10 Nov</option><option value="MDY" selected=${st.dateFormat === 'MDY'}>Nov 10</option></select></div>
      <div class="line"><label for="set-ud">A task counts as urgent when it is due within</label><select id="set-ud" class="fld" onChange=${e => setSettings({ urgentDays: +e.target.value })}>
        ${[[0, 'today only'], [1, 'today and tomorrow'], [3, '3 days'], [7, '7 days'], [14, '14 days']].map(([n, l]) => html`<option value=${n} selected=${(st.urgentDays == null ? 1 : st.urgentDays) === n}>${l}</option>`)}</select></div>
      <div class="line"><label for="set-md">The Matrix shows dated tasks from this long before their date</label><select id="set-md" class="fld" onChange=${e => setSettings({ matrixDays: +e.target.value })}>
        ${[[7, '7 days'], [14, '14 days'], [30, '30 days'], [3650, 'always']].map(([n, l]) => html`<option value=${n} selected=${(st.matrixDays == null ? 14 : st.matrixDays) === n}>${l}</option>`)}</select></div>
      ${GSD ? null : html`<div class="line"><label for="set-ac">Let Claude sort each task you add or rename</label><input id="set-ac" type="checkbox" checked=${st.autoClassify !== false} onChange=${e => setSettings({ autoClassify: e.target.checked })}/></div>`}

      <h3 id="set-rules">Matrix rules</h3>
      <p>${GSD ? 'These are your rules, in your words. Claude follows them in the nightly review. Until then a new task is placed by its date and by keywords. Edit the rules any time. A task you place by hand stays where you put it.'
        : 'These are your rules, in your words. Claude follows them when it sorts tasks, here and in the scheduled review. Edit them any time. A task you place by hand stays where you put it.'}</p>
      <textarea id="set-crit" class="fld" value=${crit} onInput=${e => setCrit(e.target.value)} aria-label="Matrix rules"></textarea>
      <div class="row"><button class="btn pri" disabled=${crit.trim() === (st.criteria || DEFAULT_CRITERIA).trim()} onClick=${() => { setSettings({ criteria: crit.trim() }); UI.toast('Rules saved.'); }}>Save rules</button>
        <button class="btn sec" onClick=${() => setCrit(DEFAULT_CRITERIA)}>Restore the starting rules</button>
        ${S.caps.sample ? html`<button class="btn sec" disabled=${!!(sorting && sorting.busy)} onClick=${sortAll}>${sorting && sorting.busy ? html`<span class="spin"></span>` : html`<${Ic} n="spark" s=${16}/>`}Sort all tasks now</button>` : null}
        ${sorting ? html`<span class="note">${sorting.msg}</span>` : null}</div>

      <h3 id="set-todoist">Todoist</h3>
      <p>${GSD ? 'Your Todoist tasks were copied here when this app started. Nothing is copied from Todoist any more: new tasks are added here, by you or by Claude. Nothing in Todoist was changed or deleted.'
        : 'Brings in tasks that exist in Todoist and not here, with their comments. It only reads: nothing in Todoist is changed or deleted. Tasks you deleted here stay deleted.'}</p>
      <div class="row" style=${GSD ? { display: 'none' } : null}>${S.caps.mcp ? html`<button class="btn sec" disabled=${!!(pull && pull.busy)} onClick=${doPull}>${pull && pull.busy ? html`<span class="spin"></span>` : html`<${Ic} n="sync" s=${16}/>`}Pull new tasks from Todoist</button>` : html`<span class="note">Connectors are not available in this view. Open the page on claude.ai to use this.</span>`}
        ${pull ? html`<span class="note" style=${pull.err ? { color: 'var(--p1)' } : null}>${pull.msg}</span>` : st.todoistPulledAt ? html`<span class="note">Last pulled ${fmtStamp(st.todoistPulledAt)}</span>` : null}</div>

      <h3 id="set-help">Keyboard shortcuts</h3>
      <table><tbody>${K('Q', 'Add a task')}${K('/ or Ctrl K', 'Search')}${K('M', 'Open or close the sidebar')}${K('G then I', 'Go to Inbox')}${K('G then T', 'Go to Today')}${K('G then U', 'Go to Upcoming')}${K('G then X', 'Go to Matrix')}${K('Enter', 'Save the task you are typing')}${K('Esc', 'Close or cancel')}</tbody></table>
      <h3>Words you can type in a task name</h3>
      <table><tbody>
        ${K('today, tom, fri, next mon', 'Sets the date')}${K('nov 20, 20 nov, 11/20, 2027-01-05', 'A specific day or year')}${K('tomorrow 5pm, fri 17:30, at 9', 'Adds a time')}
        ${K('in 3 days, next week, this weekend', 'Counted from today')}${K('every day, every mon, every 15th', 'Repeats')}${K('今日, 明日, 来週, 11月20日, 毎週月曜', 'Japanese works too')}
        ${K('p1 to p4', 'Priority')}${K('@label', 'Label')}${K('#Project', 'Project')}${K('{nov 30}', 'Deadline')}</tbody></table>
      <p style="margin-top:14px">The date words are recognized as you type and removed from the name when you save. Use the x on the date chip to keep a word as plain text.</p>
    </div></div></div>`;
}

let wantTask = null;
function takeTaskHash() {
  const m = /^#task-(.+)$/.exec(location.hash || ''); if (!m) return false;
  try { wantTask = decodeURIComponent(m[1]); } catch (e) { wantTask = m[1]; }
  try { history.replaceState(null, '', location.pathname + location.search + '#today'); } catch (e) { location.hash = 'today'; }
  return true;
}
function App() {
  useStore();
  const [route, setRoute] = useState(parseHash()), [sideOpen, setSideOpen] = useState(() => ls.get('side', true)), [drawer, setDrawer] = useState(false);
  const [pops, setPops] = useState([]), [toasts, setToasts] = useState([]);
  const [qa, setQa] = useState(null), [detail, setDetail] = useState(null), [find, setFind] = useState(false), [prefs, setPrefs] = useState(null), [dlg, setDlg] = useState(null), [form, setForm] = useState(null), [nn, setNn] = useState(null);
  const live = useRef({}), nnThen = useRef(null); live.current = { pops, qa, detail, find, prefs, dlg, form, nn, drawer, sideOpen, route };
  UI.pop = (anchor, renderFn, opts) => {
    const r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor || { left: 80, right: 80, top: 80, bottom: 80 };
    setPops(p => [...p, { id: uid(), rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, render: renderFn, opts: opts || {} }]);
  };
  // key: the task a message with an Undo is about. A newer message about the same task replaces the older one, so two Undo buttons for one task are never on the screen.
  // step: when the step behind the message was made. For a choice that faded out first that is the moment of the choice (KB.as), not of the message.
  UI.toast = (msg, fn, label, key) => { const id = uid(), step = KB.as || ++KB.step; setToasts(t => [...(key ? t.filter(x => x.key !== key) : t).slice(-2), { id, msg, fn, label, key, step }]); setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), fn ? 7000 : 4500); };
  UI.openTask = id => setDetail(id); UI.quickAdd = d => setQa(d || {}); UI.confirm = o => setDlg(o); UI.form = f => setForm(f); UI.notNeeded = (id, then) => { nnThen.current = then || null; setNn(id); };
  UI.settings = sec => setPrefs(sec || 'general'); UI.search = () => setFind(true); UI.closeSide = () => setDrawer(false);
  const toggleSide = () => { if (isPhone()) setDrawer(d => !d); else setSideOpen(o => { ls.set('side', !o); return !o; }); };
  useEffect(() => {
    const onHash = () => { takeTaskHash(); setRoute(parseHash()); setPops([]); };
    let gAt = 0, zUndid = false;
    const onKey = e => {
      const s = live.current;
      // A key that belongs to text being composed with an input method (Japanese) is the input method's own: the Esc
      // that cancels the composition closes nothing here, and no shortcut runs on such a key.
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        if (e.repeat) return;                                                                // a held Esc closes one layer, not everything under it
        if (s.pops.length) setPops(p => p.slice(0, -1)); else if (s.dlg) setDlg(null); else if (s.nn) setNn(null); else if (s.form) setForm(null); else if (s.find) setFind(false);
        else if (s.qa) setQa(null); else if (s.prefs) setPrefs(null); else if (s.detail) setDetail(null); else if (s.drawer) setDrawer(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!s.pops.length && !s.dlg && !s.nn && !s.form) setFind(true); return; }   // not underneath a card, a menu or a question that is open
      const el = e.target, typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (e.key === 'Tab' && (s.dlg || s.nn || s.form) && !s.pops.length) {                 // Tab stays inside a question that is open over the page
        const d = [...document.querySelectorAll('.dlg')].pop(), els = d ? [...d.querySelectorAll('button,input,select,textarea,a[href]')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length) : [];
        const i = els.indexOf(document.activeElement), n = els.length;
        if (n && (i < 0 || i === (e.shiftKey ? 0 : n - 1))) { e.preventDefault(); els[e.shiftKey ? n - 1 : 0].focus(); }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        // Ctrl+Z presses the Undo of the newest message that has one, as long as nothing was typed since that message
        // came: then it is still the step made last, also when a field only holds the keyboard (after a close in search).
        // Once he has typed, Ctrl+Z is the text's own undo again, as everywhere, and no older step is taken back behind
        // his back. Not under a card or a question that is open, and not while a choice is still fading out (its message
        // is not there yet, and the one before it is not what he means).
        // A held Ctrl+Z takes back one step: where its press was an Undo the repeats do nothing more (and eat no text).
        // Outside a text field there is no text of its own to take back: the browser must not reach into a field that
        // does not hold the keyboard and empty it.
        if (e.repeat) { if (zUndid) e.preventDefault(); return; }
        zUndid = false;
        const b = s.pops.length || s.dlg || s.nn || s.form || KB.fading ? null : [...document.querySelectorAll('.toast button[data-undo]')].pop();
        if (b && +b.dataset.step > KB.typed) { e.preventDefault(); zUndid = true; b.click(); }
        else if (!isText(el)) e.preventDefault();                                           // a select or a checkbox that holds the keyboard is no text field either
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || s.qa || s.find || s.prefs || s.dlg || s.form || s.nn || s.pops.length) return;
      const k = e.key.toLowerCase();
      if (Date.now() - gAt < 1200) { gAt = 0; const to = { i: 'inbox', t: 'today', u: 'upcoming', x: 'matrix', c: 'completed', f: 'filters-labels' }[k]; if (to) { e.preventDefault(); setDetail(null); go(to); } return; }
      if (k === 'g') { gAt = Date.now(); return; }
      if (s.detail) return;
      if (k === 'q') { e.preventDefault(); setQa({}); } else if (k === '/' || k === 'f') { e.preventDefault(); setFind(true); } else if (k === 'm') { e.preventDefault(); toggleSide(); }
    };
    const tick = setInterval(() => { if (IX && IX.today !== todayYmd()) emit(); }, 60000);
    const vis = () => { if (!document.hidden) emit(); };
    window.addEventListener('hashchange', onHash); window.addEventListener('keydown', onKey); document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', vis); clearInterval(tick); };
  }, []);
  useEffect(() => {
    if (!wantTask || S.phase !== 'ready' || (GSD && S.auth !== 'in')) return;
    const id = wantTask; wantTask = null;
    if (S.tasks.has(id)) setDetail(id); else UI.toast('That task is not on this list any more.');
  });
  if (GSD && S.auth !== 'in') return html`<${AuthScreen}/>`;
  const today = todayYmd(), vp = { sideOpen, toggle: toggleSide };
  const qaDefaults = () => {
    const d = { ...(qa || {}) };
    if (!d.quadrant) {
      if (route.view === 'today') d.due = { date: today, time: null, string: '', recurring: false };
      else if (route.view === 'project') d.projectId = route.id;
      else if (route.view === 'label') { const l = S.labels.get(route.id); if (l) d.labels = [l.name]; }
    }
    return d;
  };
  let view;
  if (S.phase === 'boot') view = html`<${Topbar} ...${vp}/><div class="view"><div class="empty"><span class="spin" style="width:22px;height:22px;margin:0 auto 14px;display:block"></span><b>${S.slow ? 'Still trying to reach your tasks' : 'Loading your tasks'}</b>${S.slow ? 'Check your connection. This page keeps trying on its own.' : ''}</div></div>`;
  else if (route.view === 'inbox') view = html`<${ProjectView} pid="inbox" ...${vp}/>`;
  else if (route.view === 'project') view = html`<${ProjectView} pid=${route.id} ...${vp}/>`;
  else if (route.view === 'upcoming') view = html`<${UpcomingView} ...${vp}/>`;
  else if (route.view === 'matrix') view = html`<${MatrixView} ...${vp}/>`;
  else if (route.view === 'filters-labels') view = html`<${FiltersLabelsView} ...${vp}/>`;
  else if (route.view === 'completed') view = html`<${ClosedView} ...${vp}/>`;
  else if (route.view === 'label') { const l = S.labels.get(route.id); view = html`<${TaskListView} title=${l ? l.name : 'Label'} tasks=${l ? ix().active.filter(t => (t.labels || []).includes(l.name)) : []} defaults=${l ? { labels: [l.name] } : null} ...${vp}/>`; }
  else if (route.view === 'filter') {
    const f = S.filters.get(route.id), fn = f ? filterFn(f.query) : null;
    view = html`<${TaskListView} title=${f ? f.name : 'Filter'} tasks=${fn ? ix().active.filter(t => !isHeading(t) && fn(t)) : []} note=${f && !fn ? 'This filter uses a query this app cannot read yet: ' + f.query : f ? f.query : null} ...${vp}/>`;
  } else view = html`<${TodayView} ...${vp}/>`;
  const tab = (v, icon, label) => html`<button class=${cx(route.view === v && 'on')} onClick=${() => go(v)}>${icon}<span>${label}</span></button>`;
  return html`<div class=${cx('app', !sideOpen && 'side-closed', drawer && 'side-open')}>
    <${Sidebar} route=${route} toggle=${toggleSide}/>
    <div class="side-scrim" onClick=${() => setDrawer(false)}></div>
    <main class="main" key=${route.view + (route.id || '')}>
      ${GSD && Vault.state().paused ? html`<div class="banner" style="margin:8px 16px 0"><span><b>Obsidian notes are paused.</b> This computer asks again before the app may write into ${Vault.state().name}.</span><span class="sp"></span><button class="btn pri" onClick=${() => Vault.resume()}>Resume</button></div>` : null}
      ${GSD && S.install && !standaloneMode() && !ls.get('noinstall', false) ? html`<div class="banner" style="margin:8px 16px 0"><span><b>Put GSD list on this device.</b> It opens like any other app, also without a connection.</span><span class="sp"></span>
        <button class="btn pri" onClick=${installApp}>Install</button><button class="ibtn" aria-label="Not now" onClick=${() => { ls.set('noinstall', true); emit(); }}><${Ic} n="close" s=${18}/></button></div>` : null}
      ${!GSD && /^https:\/\//.test(S.settings.movedTo || '') ? html`<div class="banner" style="margin:8px 16px 0"><span><b>GSD list now has its own app.</b> This Claude page is the old copy${S.settings.movedAt ? ' from ' + fmtDay(String(S.settings.movedAt).slice(0, 10), S.settings, true) : ''}: changes made here do not reach the app.</span><span class="sp"></span>
        <a class="btn pri" href=${S.settings.movedTo} target="_blank" rel="noopener noreferrer">Open the app</a></div>` : null}
      ${S.phase === 'nodb' ? html`<div class="banner" style="margin:8px 16px 0"><span><b>Your tasks are not connected in this view.</b> Open this page on claude.ai or in the Claude app while signed in, and they load and save there.</span></div>` : null}
      ${view}
    </main>
    <nav class="tabs" aria-label="Main views">
      ${tab('inbox', html`<${Ic} n="inbox"/>`, 'Inbox')}${tab('today', html`<${TodayIcon}/>`, 'Today')}${tab('upcoming', html`<${Ic} n="upcoming"/>`, 'Upcoming')}${tab('matrix', html`<${Ic} n="matrix"/>`, 'Matrix')}
      <button onClick=${() => setDrawer(true)}><${Ic} n="menu"/><span>Browse</span></button></nav>
    <button class="fab" aria-label="Add task" onClick=${() => setQa({})}><${Ic} n="plus" s=${28}/></button>
    ${detail ? html`<${TaskDetail} key=${detail} id=${detail} close=${() => setDetail(null)}/>` : null}
    ${qa ? html`<div class="scrim" onMouseDown=${e => { if (e.target === e.currentTarget) setQa(null); }}><div class="qa" role="dialog" aria-label="Add task"><${TaskEditor} big defaults=${qaDefaults()} onDone=${() => setQa(null)}/></div></div>` : null}
    ${find ? html`<${SearchModal} close=${() => setFind(false)}/>` : null}
    ${prefs ? html`<${SettingsModal} section=${prefs} close=${() => setPrefs(null)}/>` : null}
    ${form ? html`<${FormDialog} f=${form} close=${() => setForm(null)}/>` : null}
    ${nn ? html`<${NotNeededDialog} key=${nn} id=${nn} then=${nnThen.current} close=${() => setNn(null)}/>` : null}
    ${dlg ? html`<${ConfirmDialog} o=${dlg} close=${() => setDlg(null)}/>` : null}
    ${pops.map(p => html`<${PopView} key=${p.id} p=${p} close=${() => setPops(x => x.filter(y => y.id !== p.id))}/>`)}
    <div class="toastbox" role="status" aria-live="polite">${toasts.map(t => html`<div class="toast" key=${t.id}><span>${t.msg}</span>
      ${t.fn ? html`<button data-undo=${t.label ? null : '1'} data-step=${t.step} title=${t.label ? null : 'Undo (Ctrl+Z)'} aria-keyshortcuts=${t.label ? null : 'Control+Z Meta+Z'} onClick=${() => { t.fn(); setToasts(x => x.filter(y => y.id !== t.id)); }}>${t.label || 'Undo'}</button>` : null}</div>`)}</div>
  </div>`;
}

window.__yk_place = matrixPlace;
window.__yk = { S, A, DateNL, go, eisOf, parseQuick, GSD, Vault, noteOf, vaultFiles, statusOf, timelineOf, outlineOf, closedAs, UI };
takeTaskHash();
if (GSD) {
  // Standalone app: wait for the sign-in, then run on the synced local database.
  let begun = false; S.auth = 'checking';
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.install = e; emit(); });
  window.addEventListener('appinstalled', () => { S.install = null; emit(); });
  let vaultUp = false;
  S.onData = () => { if (S.phase !== 'ready') return; if (!vaultUp) { vaultUp = true; Vault.restore(); } else Vault.schedule(); };
  GSD.start({
    onChange: () => { const a = GSD.status(); S.auth = a.auth; if (a.auth === 'in' && !begun) { begun = true; window.__YK_DB__ = GSD.db; startStore(); } emit(); },
    toast: (m, fn, label) => UI.toast(m, fn, label),
  });
  if (/[?&]add=1\b/.test(location.search)) { try { history.replaceState(null, '', location.pathname + (location.hash || '#today')); } catch (e) { /* ignore */ } setTimeout(() => UI.quickAdd && UI.quickAdd(), 600); }
  if ('serviceWorker' in navigator && /^https:$|^http:$/.test(location.protocol) && window.GSD_CONFIG && window.GSD_CONFIG.sw !== false) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had || UPD.busy) updReady(); });   // a newer version has taken over: said once, with the restart on offer
  }
} else startStore();
render(html`<${App}/>`, document.getElementById('root'));

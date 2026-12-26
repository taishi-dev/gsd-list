/* ===== Store: live database, optimistic writes, actions ===== */
// Starting rules for a new list. The owner's own rules live in the database (meta/settings.criteria), not in this code.
const DEFAULT_CRITERIA = [
  'URGENT',
  '1. Overdue or due today: urgent, first in line. Due tomorrow: urgent too, ranked below today.',
  '2. Due later than tomorrow: not urgent yet. It waits in "Decide when you will do it" and moves in on its own when its day comes.',
  '2b. A big task (a test, an application, a form) gets a start date a few days before its deadline; from that day it is urgent.',
  '3. Anything whose price or availability gets worse the longer I wait (flights, hotels, buses, rental cars, restaurant reservations, tickets, insurance): urgent now, even when the date is far away.',
  '4. Anything that needs an answer from my family, or that someone is waiting on me for: urgent now.',
  '5. No date and none of the above: not urgent.',
  '',
  'IMPORTANT',
  '1. Career is always important and ranks highest: internships, full-time jobs, applications, entry sheets, web tests, interviews, career events, reaching out to people.',
  '2. Money with dynamic pricing or a deadline (bookings, payments, tax, insurance): important.',
  '3. Family obligations: important.',
  '4. School and visa matters: important.',
  '5. Health, and promises made to other people: important.',
  '6. Errands, shopping, ideas, someday notes, and the Claude queue: not important unless I say so.',
].join('\n');
const DEFAULTS = { displayName: '', dateFormat: 'DMY', urgentDays: 1, matrixDays: 14, criteria: DEFAULT_CRITERIA, layouts: { today: 'board' }, sorts: {}, showDone: {}, autoClassify: true };
const COLS = ['tasks', 'projects', 'sections', 'labels', 'filters'];
const S = { phase: 'boot', slow: false, dead: false, db: null, v: 0, settings: { ...DEFAULTS }, hasSettings: false, review: null, caps: {}, auth: null, install: null };
const base = {}, pend = {};
COLS.forEach(c => { S[c] = new Map(); base[c] = new Map(); pend[c] = new Map(); });
const subs = new Set(); let emitQueued = false;
function emit() {
  S.v++; if (emitQueued) return; emitQueued = true;
  Promise.resolve().then(() => { emitQueued = false; subs.forEach(f => f()); });
}
function useStore() {
  const [, set] = useState(0), seen = S.v;
  // Effects run a moment after the first paint: redraw at once if the data changed in that gap.
  useEffect(() => { const f = () => set(x => x + 1); subs.add(f); if (S.v !== seen) f(); return () => subs.delete(f); }, []);
  return S;
}
const UI = { toast() {}, confirm() {}, notNeeded() {} };   // filled in by the app shell

function rebuild(col) {
  const m = new Map(base[col]);
  for (const [id, p] of pend[col]) { if (p.data === null) m.delete(id); else m.set(id, p.data); }
  S[col] = m; emit();
  if (S.onData) S.onData(col);
}
const queues = new Map(); let tokSeq = 0;
function enqueue(key, fn) { const nx = (queues.get(key) || Promise.resolve()).then(fn, fn); queues.set(key, nx); return nx; }
function writeError(e) {
  const code = e && e.code;
  UI.toast(code === 'quota_exceeded' ? 'Storage is full. Delete some completed tasks, then try again.'
    : code === 'revoked' || code === 'not_granted' ? 'This view lost access to your tasks. Reload the page.'
    : 'That change was not saved. Check your connection and try again.');
}
const body = d => { const { id, ...rest } = d; return rest; };
function commit(col, id, data, op, fields) {
  if (!S.db) { UI.toast(GSD ? 'Sign in to save changes.' : 'Open this page in Claude to save changes.'); return Promise.resolve(); }
  const tok = ++tokSeq; pend[col].set(id, { data, tok }); rebuild(col);
  const ref = S.db.collection(col).doc(id);
  return enqueue(col + '/' + id, () => (op === 'set' ? ref.set(body(data)) : op === 'update' ? ref.update(fields) : ref.delete()))
    .then(() => {
      const p = pend[col].get(id);
      if (p && p.tok === tok) { if (data === null) base[col].delete(id); else base[col].set(id, data); pend[col].delete(id); }
    }, e => {
      const p = pend[col].get(id); if (p && p.tok === tok) pend[col].delete(id);
      rebuild(col); writeError(e);
    });
}
const newId = col => S.db.collection(col).doc().id;
const put = (col, id, data) => commit(col, id, { ...data, id }, 'set');
const patch = (col, id, fields) => { const cur = S[col].get(id); if (!cur) return Promise.resolve(); return commit(col, id, { ...cur, ...fields }, 'update', fields); };
const del = (col, id) => (S[col].has(id) ? commit(col, id, null, 'delete') : Promise.resolve());

function setSettings(fields) {
  const next = { ...S.settings };
  for (const k of Object.keys(fields)) {
    const v = fields[k];
    next[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(next[k] || {}), ...v } : v;
  }
  S.settings = next; emit();
  if (!S.db) return;
  const ref = S.db.doc('meta/settings'), existed = S.hasSettings; S.hasSettings = true;
  enqueue('meta/settings', () => (existed ? ref.update(fields) : ref.set(fields))).catch(writeError);
}

function startStore() {
  const got = {};
  const ready = () => { if (S.phase === 'boot' && got.tasks && got.projects) { S.phase = 'ready'; S.slow = false; } };
  const provider = window.__YK_DB__ ? Promise.resolve(window.__YK_DB__) : (window.claude && window.claude.use ? window.claude.use('db') : Promise.resolve(null));
  Promise.resolve(provider).then(db => {
    if (!db) { S.phase = 'nodb'; emit(); return; }
    S.db = db;
    const timer = setTimeout(() => { if (S.phase === 'boot') { S.slow = true; emit(); } }, 10000);
    for (const col of COLS) {
      db.collection(col).onSnapshot(snap => {
        const m = new Map(); for (const d of snap.docs) m.set(d.id, { ...d.data(), id: d.id });
        base[col] = m;
        const cached = snap.metadata && snap.metadata.fromCache;
        if (!cached || m.size) got[col] = true;
        if (!cached) { S.stale = false; if (col === 'tasks') clearTimeout(timer); }
        ready(); rebuild(col);
      }, () => { S.dead = true; if (S.phase === 'boot') S.phase = 'ready'; emit(); });
    }
    db.doc('meta/settings').onSnapshot(s => {
      S.hasSettings = !!s.exists;
      const d = s.exists ? s.data() : {};
      S.settings = { ...DEFAULTS, ...d, layouts: { ...DEFAULTS.layouts, ...(d.layouts || {}) }, showDone: { ...(d.showDone || {}) } };
      emit(); if (S.onData) S.onData('meta');
    }, () => {});
    db.doc('meta/review').onSnapshot(s => { S.review = s.exists ? s.data() : null; emit(); }, () => {});
    db.doc('meta/sync').onSnapshot(s => { S.hasSync = !!s.exists; S.sync = s.exists ? s.data() : null; }, () => {});
  }).catch(() => { S.phase = 'nodb'; emit(); });
  const cap = name => { const c = window.__YK_CAPS__ && window.__YK_CAPS__[name]; if (c) return Promise.resolve(c); return window.claude && window.claude.use ? window.claude.use(name).catch(() => null) : Promise.resolve(null); };
  cap('sample').then(x => { S.caps.sample = x || null; emit(); });
  cap('mcp').then(x => { S.caps.mcp = x || null; emit(); });
}

/** Remember Todoist-linked tasks deleted here, so a later pull from Todoist does not bring them back. */
function noteGone(ids, flag) {
  if (!S.db || !ids.length) return;
  const gone = {}; ids.forEach(i => { gone[i] = flag; });
  S.sync = { ...(S.sync || {}), gone: { ...((S.sync && S.sync.gone) || {}), ...gone } };
  const ref = S.db.doc('meta/sync'), existed = S.hasSync; S.hasSync = true;
  enqueue('meta/sync', () => (existed ? ref.update({ gone }) : ref.set({ gone }))).catch(() => {});
}

/* ---- derived data ---- */
const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
let IX = null, IXv = -1;
function ix() {
  if (IX && IXv === S.v && IX.today === todayYmd()) return IX;
  const kids = new Map(), byProj = new Map(), active = [];
  const push = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
  for (const t of S.tasks.values()) {
    if (t.parentId && S.tasks.has(t.parentId)) push(kids, t.parentId, t);
    push(byProj, t.projectId || 'inbox', t);
    if (!t.checked) active.push(t);
  }
  for (const a of kids.values()) a.sort(byOrder);
  for (const a of byProj.values()) a.sort(byOrder);
  const projects = [...S.projects.values()].filter(p => p.id !== 'inbox' && !p.archived).sort(byOrder);
  IX = { today: todayYmd(), kids, byProj, active, projects }; IXv = S.v; return IX;
}
const isTop = t => !t.parentId || !S.tasks.has(t.parentId);
const kidsOf = id => ix().kids.get(id) || [];
function descendants(id) { const out = []; const walk = i => { for (const k of kidsOf(i)) { out.push(k); walk(k.id); } }; walk(id); return out; }
const INBOX = { id: 'inbox', name: 'Inbox', isInbox: true, color: 'charcoal', order: -1 };
const projOf = id => (id === 'inbox' || !id ? S.projects.get('inbox') || INBOX : S.projects.get(id) || null);
const projName = id => { const p = projOf(id); return p ? p.name : 'Inbox'; };
const sectionsOf = pid => [...S.sections.values()].filter(s => s.projectId === pid).sort(byOrder);
const labelList = () => [...S.labels.values()].sort(byOrder);
const dateOpts = () => ({ today: todayYmd(), dmy: false });
/** How a repeating task goes on from its present date: { next } is the date it moves to, { last } says this is its last
    time, { unread } that its wording is not one the app can work out (it then closes like a task that does not repeat).
    Null when the task does not repeat at all. */
const roundOf = t => {
  if (!(t && t.due && t.due.recurring && t.due.string)) return null;
  const sp = DateNL.spec(t.due.string, dateOpts()); if (!sp) return { unread: true };
  const nx = DateNL.next(sp, t.due.date, todayYmd()); return nx ? { next: nx } : { last: true };
};
/** The date a repeating task moves to after its present one. Null when it does not repeat, or when this is its last time. */
const nextDate = t => { const r = roundOf(t); return (r && r.next) || null; };
/** The sub-tasks that were closed in the same step as a closed task: they carry its closing time. */
const closedWith = t => (t && t.checked && t.completedAt ? descendants(t.id).filter(k => k.checked && k.completedAt === t.completedAt) : []);
/** Of those, the ones a change of the task's outcome takes along: they have the task's outcome and were not changed on
    their own since that step. A sub-task that was given its own outcome or reason afterwards is its own matter, and
    stays so when the task's outcome later happens to match it again (ownTurn). The task's own reason may have been
    reworded since ("Change the reason…" changes only the task): its sub-tasks still follow it. */
const TURN = /^(Changed to (done|not needed)|(Reason|Result)(: | removed))/, UNDONE = /^Change undone/;
/** Whether a sub-task's outcome or reason was changed on its own since the close it shares with the task. Its history
    then has a line about that change which the task's history has no twin of (a change that took it along wrote a line
    in each at the same moment). A change that was undone again ("Change undone") is no change. A reason that only
    differs from the task's is no sign of an own change: a session closes each sub-task with its own reason, in its own
    words. Words that were written without a line are not lost when the task's change replaces them (keepClose). */
const ownTurn = (k, t) => {
  const T = Date.parse(t.completedAt) - 1000, since = x => logLines(x).filter(e => Date.parse(e.at) >= T && (TURN.test(e.text) || UNDONE.test(e.text))), theirs = since(t).map(e => Date.parse(e.at));
  let own = 0;
  for (const e of since(k)) {
    const at = Date.parse(e.at);
    if (theirs.some(b => Math.abs(at - b) < 1000)) continue;
    own = UNDONE.test(e.text) ? Math.max(0, own - 1) : own + 1;
  }
  return own > 0;
};
const turnedWith = t => closedWith(t).filter(k => closedAs(k) === closedAs(t) && !ownTurn(k, t));
const sameDue = (a, b) => !!a && !!b && (a.date || null) === (b.date || null) && (a.time || null) === (b.time || null) && (a.string || '') === (b.string || '') && !!a.recurring === !!b.recurring;
const OPENED = { checked: false, completedAt: null, closedAs: null, closedWhy: null, closedBy: null };
/** The history keeps what a close was, before its fields change (another outcome, another reason) or go (a reopening).
    A task closed outside the app (by a Claude session, or before the app wrote such lines) has no line for its close:
    it gets one now. It says what is still known of that close (closingLine): after an earlier change that is less than
    today's fields say. And the words of its reason or result are kept when no line holds them (they were written
    without one): the fields are about to lose them. */
const keepClose = k => {
  const cl = closingLine(k), w = closedWhy(k), add = {};
  if (cl) add[logKey()] = cl;
  if (w && !logKnows(k, w, cl)) add[logKey()] = { at: nowIso(), by: 'app', text: 'Before this change: ' + closeNote(closedAs(k), w) };
  if (Object.keys(add).length) patch('tasks', k.id, { log: { ...(k.log || {}), ...add } });
};
const isOverdue = (t, today) => !!(t.due && t.due.date && (t.due.date < today));
const activeCount = pid => (ix().byProj.get(pid) || []).filter(t => !t.checked).length;

/* ---- actions ---- */
const A = {
  addTask(f) {
    const pid = f.projectId || 'inbox', sid = f.sectionId || null, par = f.parentId || null, now = nowIso();
    let order = f.order;
    if (order == null) {
      order = 1; for (const t of S.tasks.values()) if ((t.projectId || 'inbox') === pid && (t.sectionId || null) === sid && (t.parentId || null) === par && (t.order || 0) >= order) order = (t.order || 0) + 1;
    }
    const id = newId('tasks');
    put('tasks', id, { content: '', description: '', priority: 4, labels: [], due: null, deadline: null, duration: null, checked: false, completedAt: null, comments: [], todoistId: null, eis: null, status: null, story: null, log: { [logKey()]: { at: now, by: 'you', text: 'Added' } }, createdAt: now, updatedAt: now, ...f, projectId: pid, sectionId: sid, parentId: par, order });
    return id;
  },
  /** Every edit goes through here, so the task's history (log) is written in the same step. `note` replaces the automatic wording. */
  updateTask(id, f, note) {
    const t = S.tasks.get(id), notes = t ? (note ? [note] : changeNotes(t, f)) : [], now = nowIso();
    if (!notes.length) return patch('tasks', id, { ...f, updatedAt: now });
    const log = { ...(t.log || {}) }; notes.forEach(n => { log[logKey()] = { at: now, by: 'you', text: n }; });
    return patch('tasks', id, { ...f, log, updatedAt: now });
  },
  deleteTask(id) {
    const t = S.tasks.get(id); if (!t) return;
    const all = [t, ...descendants(id)], linked = all.filter(x => x.todoistId).map(x => x.id);
    all.forEach(x => del('tasks', x.id)); noteGone(linked, true);
    UI.toast(all.length > 1 ? all.length + ' tasks deleted' : 'Task deleted', () => { all.forEach(x => put('tasks', x.id, x)); noteGone(linked, false); });
  },
  /** "Done" in a menu: moves a repeating task to its next date, closes any other task as done (and reopens a closed one).
      The circle on a task does not call this: it asks first (CloseChoice). */
  toggleTask(id) {
    const t = S.tasks.get(id); if (!t) return;
    if (t.checked) { A.reopenTask(id); return; }
    if (!A.nextRound(id, 'done')) A.closeTask(id, 'done');
  },
  /** A repeating task moves to its next date instead of closing. how: 'done', or 'skip' when it is not needed this time.
      Returns false when the task does not repeat (or has no next date), so the caller closes it. */
  nextRound(id, how, why) {
    const t = S.tasks.get(id), nx = t && !t.checked ? nextDate(t) : null; if (!nx) return false;
    const prev = t.due, prevLast = t.lastCompletedAt || null, next = dueInfo({ date: nx }, S.settings).text, left = { ...t.due, date: nx }, at = nowIso();
    if (how === 'skip') A.updateTask(id, { due: left }, 'Not needed this time' + (why ? ': ' + noDot(why) : '') + '. Next: ' + fmtDay(nx, S.settings, true));
    else A.updateTask(id, { due: left, lastCompletedAt: at });
    // Undo gives the date back, and with it the time of the round completed before. Like every Undo here it first looks
    // whether the task still stands where this step left it: a later step or another device must not be written over
    // (a date moved since, a repeat worded anew, another round completed).
    UI.toast((how === 'skip' ? 'Skipped this time. Next: ' : 'Completed. Next: ') + next, () => {
      const c = S.tasks.get(id); if (!c || c.checked || !sameDue(c.due, left) || (how !== 'skip' && (c.lastCompletedAt || null) !== at)) return;
      A.updateTask(id, how === 'skip' ? { due: prev } : { due: prev, lastCompletedAt: prevLast }, 'Undone: back to ' + (prev.date ? fmtDay(prev.date, S.settings, true) : 'no date'));   // a repeating task can come without a date
    }, null, id);
    return true;
  },
  /** A task leaves the list with an outcome: as = 'done' or 'notneeded', why = one optional line. Its open sub-tasks close
      the same way. On a task that is already closed this changes the outcome, also for the sub-tasks that were closed with
      it and still stand as that step left them (turnedWith). */
  closeTask(id, as, why) {
    const t = S.tasks.get(id); if (!t) return;
    as = as === 'notneeded' ? 'notneeded' : 'done'; why = String(why || '').trim() || null;
    const stands = k => { const c = S.tasks.get(k); return !!c && !!c.checked && closedAs(c) === as && (c.closedWhy || null) === why; };   // still as this step left it
    if (t.checked) {
      if (t.closedAs === as) {                      // same outcome: only the line changes
        const old = t.closedWhy || null; if (why === (closedWhy(t) || null)) return;
        keepClose(t); A.updateTask(id, { closedWhy: why });
        UI.toast(as === 'notneeded' ? 'Reason saved' : 'Saved', () => { if (stands(id)) A.updateTask(id, { closedWhy: old }, 'Change undone'); }, null, id);
        return;
      }
      const same = [t, ...turnedWith(t)], n = same.length, to = as === 'notneeded' ? 'not needed' : 'done';
      const before = same.map(k => ({ id: k.id, closedAs: closedAs(k), closedWhy: k.closedWhy || null, closedBy: k.closedBy || 'you' }));
      same.forEach(k => { keepClose(k); A.updateTask(k.id, { closedAs: as, closedWhy: why, closedBy: 'you' }); });
      UI.toast(n > 1 ? n + ' tasks changed to ' + to : 'Changed to ' + to, () => before.forEach(b => { if (stands(b.id)) A.updateTask(b.id, { closedAs: b.closedAs, closedWhy: b.closedWhy, closedBy: b.closedBy }, 'Change undone'); }), null, id);
      return;
    }
    const all = [t, ...descendants(id).filter(k => !k.checked)], n = all.length;
    const f = { checked: true, completedAt: nowIso(), closedAs: as, closedWhy: why, closedBy: 'you' };
    all.forEach(k => A.updateTask(k.id, f));
    UI.toast(as === 'notneeded' ? (n > 1 ? n + ' tasks closed as not needed' : 'Closed as not needed') : n + (n > 1 ? ' tasks completed' : ' task completed'),
      // Undo reopens only what this step closed and nobody touched since: a sub-task that got another outcome or its own reason afterwards stays closed
      () => all.forEach(k => { const c = S.tasks.get(k.id); if (stands(k.id) && c.completedAt === f.completedAt) A.updateTask(k.id, OPENED); }), null, id);
  },
  /** Reopens a closed task, and with it the sub-tasks that were closed in the same step. What each close was stays in
      the history (keepClose): the fields that said it are emptied.
      say: show a message with an Undo that gives each of them its outcome, its reason and its closing time back. */
  reopenTask(id, say) {
    const t = S.tasks.get(id); if (!t || !t.checked) return;
    const all = [t, ...closedWith(t)];
    const was = all.map(k => [k.id, { checked: true, completedAt: k.completedAt || null, closedAs: closedAs(k), closedWhy: k.closedWhy || null, closedBy: k.closedBy || null }]);
    all.forEach(k => { keepClose(k); A.updateTask(k.id, OPENED); });
    if (say) UI.toast(all.length > 1 ? all.length + ' tasks reopened' : 'Reopened',
      () => was.forEach(([k, f]) => { const c = S.tasks.get(k); if (c && !c.checked) A.updateTask(k, f, 'Reopening undone'); }), null, id);
  },
  /** Move a task (and its subtasks) to a project, section or parent, optionally before another task. */
  moveTask(id, to) {
    const t = S.tasks.get(id); if (!t) return;
    const pid = to.projectId !== undefined ? to.projectId || 'inbox' : t.projectId || 'inbox';
    const sid = to.sectionId !== undefined ? to.sectionId || null : (to.projectId !== undefined && to.projectId !== t.projectId ? null : t.sectionId || null);
    const par = to.parentId !== undefined ? to.parentId || null : (to.projectId !== undefined || to.sectionId !== undefined ? null : t.parentId || null);
    const sibs = [...S.tasks.values()].filter(x => x.id !== id && (x.projectId || 'inbox') === pid && (x.sectionId || null) === sid && (x.parentId || null) === par).sort(byOrder);
    let order;
    if (to.beforeId) {
      const i = sibs.findIndex(x => x.id === to.beforeId);
      if (i >= 0) { const b = sibs[i].order || 0, a = i > 0 ? sibs[i - 1].order || 0 : b - 2; order = (a + b) / 2; }
    }
    if (order == null) order = sibs.length ? (sibs[sibs.length - 1].order || 0) + 1 : 1;
    A.updateTask(id, { projectId: pid, sectionId: sid, parentId: par, order });
    if (pid !== (t.projectId || 'inbox') || sid !== (t.sectionId || null)) descendants(id).forEach(k => A.updateTask(k.id, { projectId: pid, sectionId: sid }));
  },
  duplicateTask(id) {
    const t = S.tasks.get(id); if (!t) return;
    const { id: _i, comments, todoistId, createdAt, updatedAt, completedAt, checked, closedAs: _a, closedWhy: _w, closedBy: _b, order, log, story, note, ...rest } = t;
    return A.addTask({ ...rest, order: (t.order || 0) + 0.5 });
  },
  addComment(taskId, content) {
    const t = S.tasks.get(taskId); if (!t || !content.trim()) return;
    A.updateTask(taskId, { comments: [...(t.comments || []), { id: uid(), content: content.trim(), postedAt: nowIso() }] });
  },
  deleteComment(taskId, cid) { const t = S.tasks.get(taskId); if (t) A.updateTask(taskId, { comments: (t.comments || []).filter(c => c.id !== cid) }); },
  addProject(f) {
    const id = newId('projects'), order = [...S.projects.values()].reduce((m, p) => Math.max(m, p.order || 0), 0) + 1;
    put('projects', id, { name: 'New project', color: 'charcoal', viewStyle: 'list', isFavorite: false, order, ...f }); return id;
  },
  updateProject(id, f) {
    if (id === 'inbox' && !S.projects.has('inbox')) return put('projects', 'inbox', { ...INBOX, ...f });
    return patch('projects', id, f);
  },
  deleteProject(id) {
    if (id === 'inbox') return;
    for (const t of [...S.tasks.values()]) if (t.projectId === id) del('tasks', t.id);
    for (const s of [...S.sections.values()]) if (s.projectId === id) del('sections', s.id);
    del('projects', id);
  },
  addSection(projectId, name) {
    const id = newId('sections'), order = sectionsOf(projectId).reduce((m, s) => Math.max(m, s.order || 0), 0) + 1;
    put('sections', id, { projectId, name, order }); return id;
  },
  updateSection(id, f) { return patch('sections', id, f); },
  deleteSection(id) {
    for (const t of [...S.tasks.values()]) if (t.sectionId === id) A.updateTask(t.id, { sectionId: null });
    del('sections', id);
  },
  addLabel(name, f) {
    name = String(name || '').trim().replace(/\s+/g, '_'); if (!name) return null;
    const ex = labelList().find(l => l.name.toLowerCase() === name.toLowerCase()); if (ex) return ex.id;
    const id = newId('labels'), order = labelList().reduce((m, l) => Math.max(m, l.order || 0), 0) + 1;
    put('labels', id, { name, color: 'charcoal', order, isFavorite: false, ...f }); return id;
  },
  updateLabel(id, f) {
    const l = S.labels.get(id); if (!l) return;
    if (f.name && f.name !== l.name) for (const t of [...S.tasks.values()]) if ((t.labels || []).includes(l.name)) A.updateTask(t.id, { labels: t.labels.map(x => (x === l.name ? f.name : x)) });
    patch('labels', id, f);
  },
  deleteLabel(id) {
    const l = S.labels.get(id); if (!l) return;
    for (const t of [...S.tasks.values()]) if ((t.labels || []).includes(l.name)) A.updateTask(t.id, { labels: t.labels.filter(x => x !== l.name) });
    del('labels', id);
  },
  ensureLabels(names) { const have = new Set(labelList().map(l => l.name.toLowerCase())); (names || []).forEach(n => { if (!have.has(n.toLowerCase())) A.addLabel(n); }); },
};

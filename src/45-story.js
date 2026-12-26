/* ===== Task story: status, history, and the notes written into an Obsidian vault =====
   Every task carries a log (what changed, when), an optional story (a short "what happened and why", written by
   Claude in the nightly review) and a status. The same data becomes one Markdown note per task in the vault,
   plus index notes, so a person or a Claude session can read where things stand without opening the app. */
const STATUS = { todo: 'Not started', doing: 'Ongoing', waiting: 'Waiting', done: 'Done', notneeded: 'Not needed' };
/* How a task leaves the list. A closed task (checked) says why it is gone: closedAs is 'done' or 'notneeded', closedWhy is
   one optional line (the reason, or what came of it), closedBy is 'you' or 'claude'. A task closed before these fields
   existed has none of them and reads as done. Nothing is closed without an outcome, and closing is not erasing. */
const CLOSE_REASONS = ['Plan changed', 'Solved itself', 'Someone else did it', 'Too late', 'Duplicate'];
const closedAs = t => (!t || !t.checked ? null : t.closedAs === 'notneeded' ? 'notneeded' : 'done');
const closedWhy = t => (t && t.checked ? String(t.closedWhy || '').trim() : '');
const noDot = s => String(s || '').replace(/[.\s]+$/, '');
const closeNote = (as, why) => (as === 'notneeded' ? 'Not needed' : 'Completed') + (why ? ': ' + why : '');
function statusOf(t) {
  if (t.checked) return closedAs(t);
  if (t.status === 'todo' || t.status === 'doing' || t.status === 'waiting') return t.status;
  const sec = t.sectionId && S.sections.get(t.sectionId), sn = sec ? String(sec.name).toLowerCase() : '';
  if (/wait|block|待ち|保留/.test(sn)) return 'waiting';
  if (/doing|progress|進行/.test(sn)) return 'doing';
  if ((t.comments || []).length || (t.story && t.story.text) || kidsOf(t.id).some(k => k.checked)) return 'doing';
  return 'todo';
}

/* ---- the log: a map, so entries added on two devices at once are both kept ---- */
let logSeq = 0;      // keeps entries written in the same instant in the order they happened
const logKey = () => Date.now().toString(36) + (logSeq++ % 1296).toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 5);
const logAdd = (t, text, extra) => ({ ...((t && t.log) || {}), [logKey()]: { at: nowIso(), by: 'you', text, ...(extra || {}) } });
const plainText = s => String(s || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim();
/** Plain words for what an edit changed. Empty when nothing worth remembering changed. */
function changeNotes(t, f) {
  const out = [], st = S.settings, day = d => fmtDay(d, st, true);
  if ('content' in f && f.content !== t.content) out.push('Renamed. Before: "' + clip(plainText(titleOf(t)), 70) + '"');
  if ('checked' in f && !!f.checked !== !!t.checked) out.push(f.checked ? closeNote(f.closedAs, f.closedWhy) : 'Reopened');
  else if (t.checked && ('closedAs' in f || 'closedWhy' in f)) {
    const was = closedAs(t), now = 'closedAs' in f ? (f.closedAs === 'notneeded' ? 'notneeded' : 'done') : was, w = 'closedWhy' in f ? String(f.closedWhy || '').trim() : closedWhy(t);
    if (now !== was) out.push('Changed to ' + (now === 'notneeded' ? 'not needed' : 'done') + (w ? ': ' + w : ''));
    else if (w !== closedWhy(t)) out.push(w ? (now === 'notneeded' ? 'Reason: ' : 'Result: ') + w : now === 'notneeded' ? 'Reason removed' : 'Result removed');
  }
  if ('due' in f) {
    const a = (t.due && t.due.date) || null, b = (f.due && f.due.date) || null, ar = (t.due && t.due.recurring && t.due.string) || '', br = (f.due && f.due.recurring && f.due.string) || '';
    if (a !== b) out.push(f.lastCompletedAt ? 'Completed this round. Next: ' + day(b) : !a ? 'Date set to ' + day(b) : !b ? 'Date removed (was ' + day(a) + ')' : 'Date moved from ' + day(a) + ' to ' + day(b));
    else if (ar !== br) out.push(br ? 'Now repeats: ' + br : 'No longer repeats');
  }
  if ('deadline' in f && (f.deadline || null) !== (t.deadline || null)) out.push(f.deadline ? 'Deadline set to ' + day(f.deadline) : 'Deadline removed');
  if ('priority' in f && (f.priority || 4) !== (t.priority || 4)) out.push('Priority changed from P' + (t.priority || 4) + ' to P' + (f.priority || 4));
  if ('projectId' in f && (f.projectId || 'inbox') !== (t.projectId || 'inbox')) out.push('Moved to ' + projName(f.projectId));
  else if ('sectionId' in f && (f.sectionId || null) !== (t.sectionId || null)) { const s = f.sectionId && S.sections.get(f.sectionId); out.push(s ? 'Moved to section ' + s.name : 'Moved out of its section'); }
  if ('status' in f && (f.status || null) !== (t.status || null)) out.push(f.status ? 'Status set to ' + STATUS[f.status].toLowerCase() : 'Status back to automatic');
  if ('eis' in f && f.eis && f.eis.by === 'user' && JSON.stringify(f.eis) !== JSON.stringify(t.eis || null)) out.push('Placed in "' + BLOCK[eisOf({ ...t, ...f }, todayYmd()).q][0] + '" by hand');
  return out;
}

const byWhen = (a, b) => ((Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)) || String(a.k || '').localeCompare(String(b.k || ''));
const logLines = t => Object.entries((t && t.log) || {}).filter(([, e]) => e && e.at && e.text).map(([k, e]) => ({ k, ...e })).sort(byWhen);
// A session may word its own closing line freely ("Finished: sent it", "done", "Marked as done"): any of these is taken.
const CLOSING = /^(completed?\b|done\b|finished\b|closed\b|closing\b|not needed|marked (as )?(done|completed?|not needed)|task (completed?|done|closed|finished))/i, ROUND = /^(completed this round|done this round|done this time|skipped this time|not needed this time)/i;
/** Whether a task's history states these words (a reason or a result), whatever the letter case, in a line where such
    words stand: a closing line, a line about a change of the outcome or the reason, or a line that kept them before a
    change. The line must state exactly them, behind its colon ("Not needed: Too late", "Reason: Too late"): words that
    only share letters with a line ("ok" in "the book was taken"), or that stand in a sentence that says something else,
    are not known. "Added" or "Date moved" hold no reason at all. also: a line that is about to be written. */
const KEEPS = /^(Changed to (done|not needed)|(Reason|Result): |Before this change: )/;
const saidIn = e => { const m = /^[^:]*:\s*([\s\S]*)$/.exec(String(e.text).replace(/^Before this change: /, '')); return m ? noDot(m[1].trim()).toLowerCase() : null; };   // also a reason of several lines
const logKnows = (t, w, also) => { const n = noDot(String(w).trim()).toLowerCase(); return !n || [...logLines(t), ...(also ? [also] : [])].some(e => (KEEPS.test(e.text) || (CLOSING.test(e.text) && !ROUND.test(e.text))) && saidIn(e) === n); };
/** Whether the history already holds the line for the close a task is in now. It is a closing line that no "Reopened"
    took back, written around the closing time: from two minutes before it (a session's own clock) to five minutes after
    it (a session that writes its line in a second step). A line about one round of a repeating task is not it, a line
    from before the task was reopened is not it, a line from long before the closing time belongs to an earlier close
    (the task was reopened without a line), a note written later that happens to begin with "Done" is a note, and a
    later "Changed to ..." is not it either. An open task needs none. */
function closingSaid(t) {
  if (!(t && t.checked && t.completedAt)) return true;
  const T = Date.parse(t.completedAt); let cur = null, held = null;
  for (const e of logLines(t)) {
    if (/^Reopening undone/.test(e.text)) { cur = held; held = null; }
    else if (/^Reopened/.test(e.text)) { held = cur; cur = null; }
    else if (CLOSING.test(e.text) && !ROUND.test(e.text)) { const at = Date.parse(e.at); if (at >= T - 120000 && at <= T + 300000) cur = e; }
  }
  return !!cur;
}
/** The line for the close a task is in now, when its history holds none (it was closed elsewhere, or long ago): built
    from its outcome fields. When the outcome or the reason was changed after that close, today's fields are no longer
    what the close was: the first "Changed to ..." line then tells what it was before (the other outcome), and nothing
    is known of its reason or of who closed it. A closing line in today's words would be untrue. */
function closingLine(t) {
  if (!(t && t.checked && t.completedAt) || closingSaid(t)) return null;
  const T = Date.parse(t.completedAt), since = logLines(t).filter(e => Date.parse(e.at) >= T - 1000);
  const turn = since.find(e => /^Changed to (done|not needed)/.test(e.text)), edited = since.some(e => /^(Reason|Result)(: | removed)/.test(e.text));
  const as = turn ? (/^Changed to not needed/.test(turn.text) ? 'done' : 'notneeded') : closedAs(t);
  const cl = { at: t.completedAt, by: turn ? 'app' : t.closedBy === 'claude' ? 'claude' : t.closedBy === 'you' ? 'you' : 'app', text: closeNote(as, turn || edited ? '' : closedWhy(t)) };
  // The history may hold this very line already: stored at an earlier change or reopening, and hidden from closingSaid by
  // a "Reopened" line that is dated after it (a session closed the task again and gave the close an earlier time). Then it
  // is said: it is neither shown nor stored a second time. That also goes for a stored line of this very moment that says
  // the same and more ("Completed: Paid" where the line built after a change is a bare "Completed"). A line with the same
  // words from another time belongs to another close and hides nothing.
  return logLines(t).some(e => Date.parse(e.at) === T && (e.text === cl.text || String(e.text).indexOf(cl.text + ': ') === 0)) ? null : cl;
}
/** Everything that happened to a task, oldest first: log entries, notes (comments), and what the dates imply. */
function timelineOf(t) {
  const ev = [], log = Object.entries(t.log || {}).filter(([, e]) => e && e.at && e.text);
  if (t.createdAt && !log.some(([, e]) => e.text === 'Added')) ev.push({ at: t.createdAt, by: 'app', text: t.todoistId ? 'Added in Todoist' : 'Added' });
  for (const [k, e] of log) ev.push({ k, at: e.at, by: e.by || 'you', text: e.text, link: e.link || null });
  for (const c of t.comments || []) ev.push({ at: c.postedAt || t.createdAt || '', by: 'note', text: c.content || '', note: true, link: c.attachment && c.attachment.url ? c.attachment.url : null });
  if (t.eis && t.eis.by === 'claude' && t.eis.at) ev.push({ at: t.eis.at, by: 'claude', text: 'Sorted into the matrix' + (t.eis.reason ? ': ' + t.eis.reason : '') });
  // The closing entry. The app writes one into the log itself; a task closed elsewhere gets it here.
  const cl = closingLine(t); if (cl) ev.push(cl);
  return ev.sort(byWhen);
}
const WHO = { you: 'You', claude: 'Claude', app: '', note: 'Note', todoist: 'Todoist' };
/** A plain outline for tasks that have no written story yet. Facts only: it never guesses a reason. */
function outlineOf(t) {
  const tl = timelineOf(t), st = S.settings, out = [], d = iso => fmtDay(ymd(new Date(iso)), st, true);
  const first = tl[0], moves = tl.filter(e => /^Date moved/.test(e.text)), notes = tl.filter(e => e.note), s = statusOf(t);
  if (first && first.at) out.push((t.todoistId ? 'Added in Todoist on ' : 'Added on ') + d(first.at) + '.');
  if (moves.length) out.push('The date was moved ' + (moves.length === 1 ? 'once' : moves.length + ' times') + '. Last change: ' + moves[moves.length - 1].text.replace(/^Date moved /, '') + '.');
  if (notes.length) out.push(notes.length + (notes.length === 1 ? ' note' : ' notes') + '. Latest (' + d(notes[notes.length - 1].at) + '): ' + clip(plainText(notes[notes.length - 1].text), 160));
  const cw = noDot(closedWhy(t)), when = t.completedAt ? ' on ' + d(t.completedAt) : '', who = t.closedBy === 'claude' ? ' by Claude' : '';
  out.push(s === 'done' ? 'Completed' + when + who + (cw ? ': ' + cw : '') + '.' : s === 'notneeded' ? 'Closed as not needed' + when + who + (cw ? ': ' + cw : '') + '.'
    : s === 'waiting' ? 'Waiting on someone or something.' : s === 'doing' ? 'Ongoing.' : 'Not started yet.');
  return out;
}
const storyStale = t => !!(t.story && t.story.at) && timelineOf(t).filter(e => (Date.parse(e.at) || 0) > Date.parse(t.story.at) + 1000 && e.by !== 'claude').length;

/* ---- Markdown notes (relative links, front matter, one index per folder) ---- */
const obsCfg = () => { const o = S.settings.obsidian || {}; return { vault: String(o.vault || '').trim(), folder: String(o.folder || 'GSD list').replace(/^[\\/]+|[\\/]+$/g, '').trim() || 'GSD list' }; };
const safeName = s => clip(plainText(s).replace(/[\\/:*?"<>|#^\[\]()%]/g, ' ').replace(/\s+/g, ' ').trim(), 64).replace(/…$/, '').replace(/[. ]+$/, '').trim() || 'Task';
const noteName = t => t.note || safeName(titleOf(t)) + ' - ' + String(t.id).slice(-6);
const mdLink = (label, file) => '[' + String(label).replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim() + '](' + encodeURIComponent(file + '.md').replace(/%2F/g, '/') + ')';
const yq = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ') + '"';
const stampOf = iso => { const d = new Date(iso); return isNaN(d) ? '' : ymd(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const appLink = id => (GSD && /^https?:$/.test(location.protocol) ? location.origin + location.pathname + '#task-' + id : '');
function noteOf(t) {
  const st = S.settings, e = eisOf(t, todayYmd()), s = statusOf(t), tl = timelineOf(t), di = dueInfo(t.due, st), title = plainText(titleOf(t)) || 'Task';
  const par = t.parentId && S.tasks.get(t.parentId), kids = kidsOf(t.id).filter(k => !isHeading(k)), link = appLink(t.id);
  const L = ['---', 'title: ' + yq(title), 'date: ' + ymd(new Date(t.createdAt || nowIso())), 'tags: [gsd-list, gsd-' + STATUS[s].toLowerCase().replace(/\s+/g, '-') + ']',
    'gsd_id: ' + yq(t.id), 'status: ' + yq(STATUS[s]), 'block: ' + yq(BLOCK[e.q][0]), 'project: ' + yq(projName(t.projectId))];
  if (t.due && t.due.date) L.push('due: ' + t.due.date);
  if (t.deadline) L.push('deadline: ' + t.deadline);
  const cw = noDot(closedWhy(t));
  if (t.checked && t.completedAt) L.push('closed: ' + ymd(new Date(t.completedAt)));
  if (t.checked && t.closedAs) L.push('closed_as: ' + closedAs(t));
  if (cw) L.push('closed_why: ' + yq(cw));
  if (t.checked && t.closedBy) L.push('closed_by: ' + (t.closedBy === 'claude' ? 'claude' : 'you'));
  L.push('priority: P' + (t.priority || 4), '---', '', '# ' + title, '');
  L.push('**Status:** ' + STATUS[s] + (cw ? '. **' + (s === 'notneeded' ? 'Why' : 'Result') + ':** ' + cw : '') + (t.checked ? '' : '. **Block:** ' + BLOCK[e.q][0] + ' (' + BLOCK[e.q][1] + ')') + (di && !t.checked ? '. **Due:** ' + di.text + (t.due.recurring ? ' (' + t.due.string + ')' : '') : '') + '. **Project:** ' + projName(t.projectId) + '.');
  if (link) L.push('', '[Open this task in GSD list](' + link + ')');
  L.push('', '## What happened and why', '');
  if (t.story && t.story.text) { L.push(String(t.story.text).trim()); const n = storyStale(t); L.push('', '*Summary written ' + stampOf(t.story.at) + (n ? '. ' + n + (n === 1 ? ' newer entry is' : ' newer entries are') + ' in the full history below' : '') + '.*'); }
  else { outlineOf(t).forEach(x => L.push('- ' + x)); L.push('', '*Automatic outline. Claude writes the story with the reasons in the nightly review.*'); }
  if (t.description && String(t.description).trim()) L.push('', '## Details', '', String(t.description).trim());
  if (kids.length) { L.push('', '## Sub-tasks', ''); kids.forEach(k => L.push('- [' + (k.checked ? 'x' : ' ') + '] ' + mdLink(plainText(titleOf(k)) || 'Task', noteName(k)))); }
  L.push('', '> [!note]- Full history (' + tl.length + (tl.length === 1 ? ' entry' : ' entries') + ')');
  tl.forEach(x => {
    const lines = String(x.text || '').split(/\r?\n/), who = WHO[x.by] == null ? x.by : WHO[x.by];
    L.push('> - **' + stampOf(x.at) + '**' + (who ? ' ' + who + ':' : '') + ' ' + lines[0] + (x.link ? ' ([link](' + x.link + '))' : ''));
    lines.slice(1).forEach(l => L.push('>   ' + l));
  });
  const rel = []; if (par) rel.push(mdLink(plainText(titleOf(par)) || 'Parent task', noteName(par))); kids.forEach(k => rel.push(mdLink(plainText(titleOf(k)) || 'Task', noteName(k))));
  L.push('', 'Related: ' + (rel.length ? rel.join(', ') : 'none'), 'Up: ' + (t.checked ? '[Closed tasks](DONE.md)' : '[Open tasks](INDEX.md)'), '');
  return L.join('\n');
}
/** Every file the vault folder should hold: { 'INDEX.md': text, 'Tasks/INDEX.md': text, 'Tasks/DONE.md': text, 'Tasks/<name>.md': text }.
    DONE.md lists every closed task under "Done" or "Not needed" (the file keeps its name, so old links still work). */
function vaultFiles() {
  const today = todayYmd(), st = S.settings, tasks = [...S.tasks.values()].filter(t => !isHeading(t)), open = tasks.filter(t => !t.checked), done = tasks.filter(t => t.checked);
  const files = {}, n = { doing: 0, waiting: 0, todo: 0 };
  tasks.forEach(t => { files['Tasks/' + noteName(t) + '.md'] = noteOf(t); });
  open.forEach(t => { n[statusOf(t)]++; });
  const line = (t, e) => { const di = dueInfo(t.due, st), cat = e && CATS[e.cat] ? CATS[e.cat][0] : ''; return mdLink(plainText(titleOf(t)) || 'Task', noteName(t)) + ': ' + [STATUS[statusOf(t)].toLowerCase(), di ? 'due ' + di.text : '', cat, e && e.reason ? e.reason : ''].filter(Boolean).join(' · '); };
  const Q = { 1: [], 2: [], 3: [], 4: [] }, rest = [];
  open.forEach(t => { if (inMatrix(t)) { const r = { t, e: eisOf(t, today) }; Q[r.e.q].push(r); } else rest.push(t); });
  [1, 2, 3, 4].forEach(k => Q[k].sort(eisCmp));
  const I = ['---', 'title: "Open tasks"', 'date: ' + today, 'tags: [gsd-list]', '---', '', '# Open tasks', '', open.length + ' open: ' + n.doing + ' ongoing, ' + n.waiting + ' waiting, ' + n.todo + ' not started. Written ' + stampOf(nowIso()) + '.', ''];
  [1, 2, 3, 4].forEach(k => { I.push('## ' + BLOCK[k][0] + ' (' + BLOCK[k][1] + ', ' + Q[k].length + ')', ''); Q[k].forEach((r, i) => I.push((i + 1) + '. ' + line(r.t, r.e))); if (!Q[k].length) I.push('Nothing here.'); I.push(''); });
  if (rest.length) { I.push('## Sub-tasks without a date (' + rest.length + ')', ''); rest.forEach(t => I.push('- ' + line(t, null))); I.push(''); }
  I.push('Related: [Closed tasks](DONE.md)', 'Up: [GSD list](../INDEX.md)', '');
  files['Tasks/INDEX.md'] = I.join('\n');
  done.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
  const fin = done.filter(t => closedAs(t) === 'done'), nn = done.filter(t => closedAs(t) === 'notneeded');
  const cline = t => { const cw = noDot(closedWhy(t)); return '- ' + mdLink(plainText(titleOf(t)) || 'Task', noteName(t)) + ': ' + (closedAs(t) === 'notneeded' ? 'not needed' : 'done') + (t.completedAt ? ' ' + fmtDay(ymd(new Date(t.completedAt)), st, true) : '') + (t.closedBy === 'claude' ? ', closed by Claude' : '') + (cw ? '. ' + (closedAs(t) === 'notneeded' ? 'Why: ' : 'Result: ') + cw : ''); };
  const D = ['---', 'title: "Closed tasks"', 'date: ' + today, 'tags: [gsd-list]', '---', '', '# Closed tasks', '',
    done.length + ' closed: ' + fin.length + ' done, ' + nn.length + ' not needed. Newest first. A closed task stays here, so it is always clear why it left the list.', '',
    '## Done (' + fin.length + ')', ''];
  fin.forEach(t => D.push(cline(t))); if (!fin.length) D.push('Nothing here.');
  D.push('', '## Not needed (' + nn.length + ')', ''); nn.forEach(t => D.push(cline(t))); if (!nn.length) D.push('Nothing here.');
  D.push('', 'Related: [Open tasks](INDEX.md)', 'Up: [GSD list](../INDEX.md)', '');
  files['Tasks/DONE.md'] = D.join('\n');
  files['INDEX.md'] = ['---', 'title: "GSD list"', 'date: ' + today, 'tags: [gsd-list]', '---', '', '# GSD list', '',
    'Notes written by the GSD list app: one note per task with its status, a short story of what happened and why, and the full history behind a fold.',
    'The app rewrites these files. To add your own thoughts, write a note on the task in the app, or a separate note that links here.', '',
    '- [Open tasks](Tasks/INDEX.md): what is on the list now, by matrix block, the most urgent first (' + open.length + ')',
    '- [Closed tasks](Tasks/DONE.md): everything that left the list, as done or as not needed, newest first (' + done.length + ')', '',
    'Status words: not started, ongoing, waiting, done, not needed. Each task note links back to the task in the app.', ''].join('\n');
  return files;
}

/* ---- the vault mirror: writes the notes into a folder on this device (computers with Chrome or Edge) ---- */
const Vault = (() => {
  const v = { supported: typeof window.showDirectoryPicker === 'function', connected: false, paused: false, busy: false, name: '', last: null, count: 0, error: null };
  let dir = null, hashes = {}, timer = null, again = false;
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h + ':' + s.length; };
  const kv = () => (GSD && GSD.kv) || null;
  async function folderFor(path) { let d = dir; for (const p of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p, { create: true }); return d; }
  async function writeFile(rel, text) {
    const i = rel.lastIndexOf('/'), d = await folderFor(obsCfg().folder + (i < 0 ? '' : '/' + rel.slice(0, i)));
    const fh = await d.getFileHandle(i < 0 ? rel : rel.slice(i + 1), { create: true }), w = await fh.createWritable();
    await w.write(text); await w.close();
  }
  async function sync(all) {
    if (!dir || v.paused || S.phase !== 'ready') return;
    if (v.busy) { again = true; return; }
    v.busy = true; if (all) emit();
    let n = 0; const was = v.error;
    try {
      // Give every task a fixed file name once, so links keep working when its title changes later.
      for (const t of S.tasks.values()) if (!t.note && !isHeading(t)) patch('tasks', t.id, { note: noteName(t) });
      const files = vaultFiles();
      const bad = [];
      for (const [rel, text] of Object.entries(files)) {
        const h = hash(text); if (!all && hashes[rel] === h) continue;
        try { await writeFile(rel, text); hashes[rel] = h; n++; }
        catch (e) { if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e; bad.push(rel + ' (' + ((e && e.message) || 'not written') + ')'); }
      }
      v.count = Object.keys(files).length - bad.length; v.last = Date.now();
      v.error = bad.length ? bad.length + (bad.length === 1 ? ' note was' : ' notes were') + ' not written. First: ' + bad[0] : null;
      if (n && kv()) kv().set('vaultHashes', hashes);
    } catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) v.paused = true; else v.error = (e && e.message) || 'Could not write the notes.';
    } finally { v.busy = false; if (all || n || v.paused || v.error !== was) emit(); if (again) { again = false; schedule(); } }
  }
  function schedule(ms) { if (!dir || v.paused) return; clearTimeout(timer); timer = setTimeout(() => sync(false), ms == null ? 4000 : ms); }
  async function adopt(handle, fresh) {
    dir = handle; v.connected = true; v.paused = false; v.name = handle.name; v.error = null;
    if (fresh) hashes = {};
    if (kv()) { await kv().set('vaultDir', handle); if (fresh) await kv().set('vaultHashes', {}); }
    if ((S.settings.obsidian || {}).vault !== handle.name) setSettings({ obsidian: { vault: handle.name } });
    emit(); await sync(!!fresh);
  }
  async function connect() {
    if (!v.supported) return;
    let handle; try { handle = await window.showDirectoryPicker({ id: 'gsd-vault', mode: 'readwrite' }); } catch (e) { return; }
    let isVault = true; try { await handle.getDirectoryHandle('.obsidian'); } catch (e) { isVault = false; }
    if (isVault) { await adopt(handle, true); UI.toast('Notes are now written to ' + handle.name + '/' + obsCfg().folder + '.'); }
    else UI.confirm({ title: 'This does not look like a vault', text: '"' + handle.name + '" has no .obsidian folder inside. Choose the vault folder itself, or the links from tasks into Obsidian will not find the notes. Use "' + handle.name + '" anyway?', ok: 'Use it anyway', onOk: () => adopt(handle, true) });
  }
  async function resume() { if (!dir) return; try { if ((await dir.requestPermission({ mode: 'readwrite' })) === 'granted') { v.paused = false; emit(); sync(false); } } catch (e) { /* ignore */ } }
  async function disconnect() { dir = null; v.connected = false; v.paused = false; v.name = ''; hashes = {}; if (kv()) { await kv().set('vaultDir', null); await kv().set('vaultHashes', {}); } emit(); }
  /** Called once the tasks are loaded: picks up the folder chosen earlier on this device. */
  async function restore() {
    if (!v.supported || !kv()) return;
    try {
      const handle = await kv().get('vaultDir'); if (!handle || !handle.queryPermission) return;
      hashes = (await kv().get('vaultHashes')) || {};
      dir = handle; v.connected = true; v.name = handle.name;
      v.paused = (await handle.queryPermission({ mode: 'readwrite' })) !== 'granted';
      emit(); if (!v.paused) schedule(1500);
    } catch (e) { /* no saved folder */ }
  }
  return { state: () => v, connect, resume, disconnect, restore, schedule, flush: () => sync(false), syncNow: () => sync(true), rewrite: () => { hashes = {}; return sync(true); }, adopt };
})();
/** Opens the task's note in Obsidian. Where the vault is not mirrored on this device, the note is handed over through the clipboard. */
async function openInObsidian(t) {
  const o = obsCfg(), file = o.folder + '/Tasks/' + noteName(t), q = 'vault=' + encodeURIComponent(o.vault) + '&file=' + encodeURIComponent(file);
  if (!o.vault) { UI.toast('Tell the app the name of your Obsidian vault first.'); UI.settings('obsidian'); return; }
  const vs = Vault.state();
  if (vs.connected && !vs.paused) { await Vault.flush(); location.href = 'obsidian://open?' + q; return; }
  try { await navigator.clipboard.writeText(noteOf(t)); } catch (e) { UI.toast('The note could not be copied, so Obsidian was not opened.'); return; }
  UI.toast('Note copied. Obsidian opens and saves it as "' + noteName(t) + '".');
  location.href = 'obsidian://new?' + q + '&clipboard&overwrite';
}

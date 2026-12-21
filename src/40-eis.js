/* ===== Eisenhower matrix: quadrant logic, sorting with Claude, pulling from Todoist ===== */
const QUAD = {
  1: { name: 'Do it', desc: 'Urgent and important', hint: 'Start here, top to bottom.', icon: 'fire' },
  2: { name: 'Schedule it', desc: 'Important, not urgent', hint: 'Give each one a date.', icon: 'cal' },
  3: { name: 'Delegate it', desc: 'Urgent, not important', hint: 'Hand off, or do it quickly.', icon: 'person' },
  4: { name: 'Delete it', desc: 'Not urgent, not important', hint: 'Drop it, or keep it for later.', icon: 'bin' },
};
const CATS = { career: ['Career', 3], father: ['Father', 2.6], money: ['Book early', 2.4], finance: ['Tax and money', 2.2], school: ['School and visa', 2], health: ['Health', 1.6], people: ['People', 1.5], learning: ['Learning', 1.2], home: ['Life admin', 1], claude: ['Claude queue', 0.2], other: ['', 1] };
const KW = [
  ['career', /intern|resume|履歴書|interview|面接|面談|\bapply\b|application|entry sheet|エントリー|選考|recruit|\bjob\b|\boffer\b|career|linkedin|reach out|新卒|\d\d卒|就活|web ?test|\bspi\b|hackathon|career forum/i, true, 'auto'],
  ['father', /father|\bdad\b|お父さん|父[にとの]|パパ[にとの]|tuition|学費/i, true, 'yes'],
  ['money', /flight|airplane|air ticket|plane ticket|航空券|hotel|ホテル|\bbook\b|booking|reserve|reservation|予約|insurance|保険|rental car|レンタカー|night bus|shinkansen|新幹線/i, true, 'yes'],
  ['school', /ielts|toefl|\bvisa\b|f-1|i-20|\bopt\b|\bcpt\b|scholarship|奨学金|\btax\b|税|年金|pension/i, true, 'auto'],
  ['health', /doctor|dentist|clinic|hospital|病院|歯医者/i, true, 'auto'],
];
/** Instant keyword guess, used until Claude or you sort the task. */
function ruleEis(t) {
  if (/^\[claude\]/i.test(t.content || '') || projName(t.projectId) === 'Claude queue') return { important: false, urgent: 'auto', cat: 'claude', reason: 'Claude queue item', by: 'rules' };
  const s = (t.content || '') + ' ' + String(t.description || '').slice(0, 300);
  for (const [cat, re, imp, urg] of KW) if (re.test(s)) return { important: imp, urgent: urg, cat, reason: CATS[cat][0] + ' (keyword match)', by: 'rules' };
  const imp = (t.priority || 4) <= 2;
  return { important: imp, urgent: 'auto', cat: 'other', reason: imp ? 'Flagged P' + t.priority : 'No rule matched yet', by: 'rules' };
}
/* ---- what belongs in the Matrix (his rules of Dec 1, 2026) ----
   Only tasks with a date. Purchases always (urgent and important). Yearly reminders from 7 days before.
   Everything else from settings.matrixDays (14) days before its date, or once its start date has come. */
const BUY_RE = /\bbuy\b|\bpurchase|\bget (?:a )?new\b|\btickets?\b|購入|買[ういっえお]|チケット/i;
const isPurchase = t => !!((t.eis && t.eis.cat === 'money') || BUY_RE.test(t.content || '') || KW[2][1].test(t.content || ''));
function recurKind(t) {
  if (!(t.due && t.due.recurring && t.due.string)) return null;
  const sp = DateNL.spec(t.due.string, dateOpts()); if (!sp) return null;
  return sp.kind === 'days' || sp.kind === 'weekdays' || sp.kind === 'weeks' ? 'habit' : sp.kind === 'years' || sp.kind === 'yearday' ? 'yearly' : 'other';
}
const daysAway = (t, today) => { const ds = [t.due && t.due.date, t.deadline].filter(Boolean); return ds.length ? Math.min(...ds.map(d => diffDays(d, today))) : null; };
/** 'in' (shown), 'later' (dated, not close yet), 'nodate', or null (checked or a heading). */
function matrixPlace(t, today) {
  if (t.checked || isHeading(t)) return null;
  const n = daysAway(t, today);
  if (n == null) return 'nodate';
  if (n <= 0 || isPurchase(t)) return 'in';
  if (t.startBy && t.startBy <= today) return 'in';
  const rk = recurKind(t), h = rk === 'yearly' ? 7 : (S.settings.matrixDays == null ? 14 : S.settings.matrixDays);
  return n <= h ? 'in' : 'later';
}
function eisOf(t, today) {
  const r = eisCore(t, today);
  if (r.by === 'user') return r;
  if (recurKind(t) === 'habit') return { ...r, q: 4, important: false, urgent: false, tier: 3, rule: 'habit' };
  if (isPurchase(t)) return { ...r, q: 1, important: true, urgent: true, tier: r.tier === 0 ? 0 : 1, rule: 'buy', cat: r.cat === 'other' ? 'money' : r.cat };
  return r;
}
function eisCore(t, today) {
  const e = t.eis || ruleEis(t), win = S.settings.urgentDays == null ? 1 : S.settings.urgentDays;
  const ds = [t.due && t.due.date, t.deadline].filter(Boolean);
  const n = ds.length ? Math.min(...ds.map(d => diffDays(d, today))) : null;
  // startBy: the day work has to begin on a big task (set by Claude in the nightly review), so its deadline never surprises
  const start = t.startBy && /^\d{4}-\d\d-\d\d$/.test(t.startBy) && t.startBy <= today && (n == null || n > win) ? t.startBy : null;
  let urgent, tier;
  if (e.urgent === 'no') { urgent = false; tier = 3; }
  else if (n != null && n <= 0) { urgent = true; tier = 0; }
  else if (e.urgent === 'yes') { urgent = true; tier = 1; }
  else if (n != null && n <= win) { urgent = true; tier = 2; }
  else if (start) { urgent = true; tier = 2; }
  else { urgent = false; tier = 3; }
  const important = !!e.important;
  return { q: important ? (urgent ? 1 : 2) : (urgent ? 3 : 4), urgent, important, tier, n, cat: CATS[e.cat] ? e.cat : 'other', reason: e.reason || '', by: e.by || 'rules', mode: e.urgent || 'auto', sorted: !!t.eis, start: tier === 2 && start ? start : null };
}
function eisCmp(a, b) {
  if (a.e.tier !== b.e.tier) return a.e.tier - b.e.tier;
  const pr = (a.t.priority || 4) - (b.t.priority || 4), wt = CATS[b.e.cat][1] - CATS[a.e.cat][1], dn = (a.e.n == null ? 99999 : a.e.n) - (b.e.n == null ? 99999 : b.e.n);
  return (a.e.tier <= 1 ? pr || wt || dn : dn || pr || wt) || byOrder(a.t, b.t);   // today and rule-urgent: flags first; later dates: soonest first
}
const inMatrix = t => matrixPlace(t, todayYmd()) === 'in';
function setQuadrant(id, q) {
  const t = S.tasks.get(id); if (!t) return;
  const e = t.eis || ruleEis(t), today = todayYmd();
  const important = q <= 2, want = q === 1 || q === 3;
  const auto = eisOf({ ...t, eis: { ...e, urgent: 'auto' } }, today).urgent;
  A.updateTask(id, { eis: { important, urgent: auto === want ? 'auto' : want ? 'yes' : 'no', cat: e.cat || 'other', reason: 'You placed it in ' + QUAD[q].name, by: 'user', at: nowIso() } });
}
function clearQuadrant(id) { A.updateTask(id, { eis: null }); queueClassify(id); }

/* ---- sorting with Claude (the page asks Claude on your account) ---- */
let sampleBlocked = false, classifyTimer = null; const classifyQ = new Set();
const SAMPLE_OFF = { not_granted: 1, sampling_disabled: 1, not_declared: 1, capability_disabled: 1, capability_removed: 1 };
function queueClassify(id) {
  if (S.settings.autoClassify === false || !S.caps.sample || sampleBlocked) return;
  classifyQ.add(id); clearTimeout(classifyTimer);
  classifyTimer = setTimeout(() => { const ids = [...classifyQ]; classifyQ.clear(); classifyTasks(ids, { tier: 'quick' }).catch(() => {}); }, 1800);
}
function classifyPrompt(rows) {
  const today = todayYmd(), win = S.settings.urgentDays == null ? 1 : S.settings.urgentDays;
  return [
    "You sort one person's to-do list into an Eisenhower matrix. Apply THEIR rules below exactly. Where the rules are silent, judge by what moves their goals forward.",
    '', 'THEIR RULES', S.settings.criteria || DEFAULT_CRITERIA, '',
    'HOW TO ANSWER',
    'Today is ' + today + ' (' + WDN[fromYmd(today).getDay()] + '). The app already treats a task as urgent when its date is today, overdue, or within ' + win + ' days. So for "urgent" answer:',
    '- "yes" only when a rule makes it urgent regardless of its date (the price rises the longer they wait, it needs their father, someone is waiting on them)',
    '- "no" only when it has a near date but is clearly not time-critical (a daily habit, a note to self)',
    '- "auto" in every other case.',
    '"important" is true or false under their rules. Tasks in the "Claude queue" project are Claude\'s own follow-ups: important false unless the notes say the person must act now.',
    '"cat" is one of: career, father, money, finance, school, health, people, learning, home, claude, other. Use "money" only for bookings whose price or availability gets worse with time; use "finance" for tax, pension, insurance paperwork and payment deadlines.',
    '"reason" is at most 12 words of plain English, with no dashes.',
    '', 'Reply with only a JSON array, one object per task, like:',
    '[{"id":"abc","important":true,"urgent":"auto","cat":"career","reason":"Internship application with a deadline"}]',
    '', 'TASKS', JSON.stringify(rows),
  ].join('\n');
}
async function classifyTasks(ids, opt) {
  opt = opt || {}; const sample = S.caps.sample;
  if (!sample || sampleBlocked) throw { code: 'not_granted' };
  const list = ids.map(i => S.tasks.get(i)).filter(t => t && !t.checked && !isHeading(t) && !(t.eis && t.eis.by === 'user'));
  let done = 0;
  for (let i = 0; i < list.length; i += 40) {
    const rows = list.slice(i, i + 40).map(t => {
      const par = t.parentId && S.tasks.get(t.parentId);
      return { id: t.id, title: clip(t.content || '', 200), notes: clip(String(t.description || '').replace(/\s+/g, ' '), 320) || undefined, due: t.due ? t.due.date : null, repeats: t.due && t.due.recurring ? t.due.string : undefined, project: projName(t.projectId), labels: t.labels && t.labels.length ? t.labels : undefined, priority: 'p' + (t.priority || 4), parent: par ? clip(par.content || '', 80) : undefined };
    });
    let res;
    try { res = await sample.json(classifyPrompt(rows), { modelTier: opt.tier || 'default', signal: opt.signal }); }
    catch (e) { if (e && SAMPLE_OFF[e.code]) sampleBlocked = true; throw e; }
    if (!Array.isArray(res)) throw { code: 'invalid_json' };
    const at = nowIso();
    for (const r of res) {
      const t = r && S.tasks.get(String(r.id)); if (!t || (t.eis && t.eis.by === 'user')) continue;
      const nu = { important: !!r.important, urgent: r.urgent === 'yes' || r.urgent === 'no' ? r.urgent : 'auto', cat: CATS[r.cat] ? r.cat : 'other', reason: clip(String(r.reason || ''), 140), by: 'claude', at };
      const o = t.eis;
      if (!o || o.important !== nu.important || o.urgent !== nu.urgent || o.cat !== nu.cat || o.by !== 'claude' || o.reason !== nu.reason) A.updateTask(t.id, { eis: nu });
      done++;
    }
    if (opt.onProgress) opt.onProgress(Math.min(list.length, i + 40), list.length);
  }
  return done;
}
const sampleError = e => {
  const c = e && e.code;
  return c === 'not_granted' ? 'Claude is not allowed on this page, so tasks stay on the keyword rules.'
    : c === 'rate_limited' ? 'Claude is busy or your usage limit was reached. Try again later.'
    : c === 'session_expired' ? 'Sign in to Claude again, then retry.'
    : c === 'cancelled' ? 'Stopped.'
    : SAMPLE_OFF[c] ? 'Claude is not available in this view.' : 'Claude did not finish. Try again.';
};

/* ---- one-way pull of tasks that exist in Todoist but not here ---- */
const durMin = d => { const m = /^(\d+)\s*(m|h|d)/.exec(String(d || '')); return m ? +m[1] * (m[2] === 'h' ? 60 : m[2] === 'd' ? 1440 : 1) : null; };
function fromTodoist(t, pid, order) {
  const dd = t.dueDate ? String(t.dueDate) : '';
  return {
    content: t.content || '', description: t.description || '', projectId: pid, sectionId: t.sectionId || null, parentId: t.parentId || null, order,
    priority: Math.min(4, Math.max(1, parseInt(String(t.priority || 'p4').replace(/\D/g, ''), 10) || 4)), labels: t.labels || [],
    due: dd ? { date: dd.slice(0, 10), time: dd.length > 10 ? dd.slice(11, 16) : null, string: t.recurring ? String(t.recurring) : '', recurring: !!t.recurring } : null,
    deadline: t.deadlineDate || null, duration: durMin(t.duration), checked: false, completedAt: null, comments: [], todoistId: t.id, eis: null,
    createdAt: t.addedAt || nowIso(), updatedAt: nowIso(),
  };
}
async function pullTodoist(onStep) {
  const mcp = S.caps.mcp; if (!mcp) throw { code: 'capability_disabled' };
  const call = async (tool, input) => {
    const r = await mcp.callTool('Todoist', tool, input);
    let p = r ? (r.payload !== undefined ? r.payload : r.structuredContent) : null;
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = null; } }
    if (!p || typeof p !== 'object') throw { code: 'bad_payload' };
    return p;
  };
  const made = { tasks: 0, projects: 0, sections: 0, labels: 0, partial: false }, gone = (S.sync && S.sync.gone) || {};
  onStep('Reading your Todoist projects');
  const tdProjects = (await call('find-projects', { limit: 200 })).projects || [];
  const ov = await call('get-overview', {});
  for (const p of tdProjects) {
    if (p.isArchived) continue;
    const pid = p.inboxProject ? 'inbox' : p.id;
    if (!S.projects.has(pid)) { put('projects', pid, { name: p.name, color: p.color || 'charcoal', viewStyle: p.viewStyle || 'list', isFavorite: !!p.isFavorite, order: p.childOrder || 0, description: p.description || '', isInbox: !!p.inboxProject, todoistId: p.id }); made.projects++; }
  }
  const secs = []; const walk = (list) => (list || []).forEach(p => { (p.sections || []).forEach(s => secs.push([p.id, s])); walk(p.children); });
  walk(ov.projects); if (ov.inbox) (ov.inbox.sections || []).forEach(s => secs.push(['inbox', s]));
  secs.forEach(([pid, s], i) => { if (!S.sections.has(s.id)) { put('sections', s.id, { projectId: pid, name: s.name, order: i + 1 }); made.sections++; } });
  try {
    const lb = await call('find-labels', { limit: 200 });
    (lb.labels || []).forEach(l => { if (!labelList().some(x => x.name === l.name)) { put('labels', String(l.id), { name: l.name, color: l.color || 'charcoal', order: l.order || 0, isFavorite: !!l.isFavorite }); made.labels++; } });
  } catch (e) { /* labels are optional */ }
  const fresh = [];
  for (const p of tdProjects) {
    if (p.isArchived) continue;
    const pid = p.inboxProject ? 'inbox' : p.id; onStep('Reading ' + p.name);
    let cursor = null, n = 0, pages = 0;
    do {
      const tr = await call('find-tasks', cursor ? { projectId: p.inboxProject ? 'inbox' : p.id, limit: 100, cursor } : { projectId: p.inboxProject ? 'inbox' : p.id, limit: 100 });
      for (const t of tr.tasks || []) { n++; if (!S.tasks.has(t.id) && !gone[t.id] && !t.checked) fresh.push(fromTodoist(t, pid, n)); }
      cursor = tr.hasMore ? (tr.nextCursor || tr.cursor || tr.next_cursor || null) : null;
      if (tr.hasMore && !cursor) made.partial = true;
    } while (cursor && ++pages < 30);
  }
  let k = 0;
  for (const t of fresh) {
    onStep('Adding ' + (++k) + ' of ' + fresh.length);
    try {
      const cr = await call('find-comments', { taskId: t.todoistId, limit: 10 });
      t.comments = (cr.comments || []).map(c => ({ id: c.id, content: c.content || '', postedAt: c.postedAt, attachment: c.fileAttachment && c.fileAttachment.url ? { url: c.fileAttachment.url, title: c.fileAttachment.title || c.fileAttachment.fileName || c.fileAttachment.url } : undefined }));
    } catch (e) { /* comments are optional */ }
    A.ensureLabels(t.labels);
    put('tasks', t.todoistId, t); made.tasks++;
    queueClassify(t.todoistId);
  }
  setSettings({ todoistPulledAt: nowIso() });
  return made;
}
const mcpError = e => {
  const c = e && e.code;
  return c === 'needs_reauth' ? 'Reconnect Todoist in claude.ai Settings, Connectors, then try again.'
    : c === 'server_not_connected' || c === 'server_not_found' ? 'Add the Todoist connector in claude.ai Settings, Connectors, then try again.'
    : c === 'not_in_manifest' || c === 'approval_required' || c === 'consent_required' || c === 'not_granted' ? 'Todoist access was not allowed for this page.'
    : c === 'blocked_by_policy' ? 'Your organization blocks this Todoist tool here.'
    : c === 'capability_disabled' || c === 'capability_removed' ? 'Connectors are not available in this view. Open the page on claude.ai.'
    : c === 'bad_payload' ? 'Todoist answered in a format this page did not expect.'
    : 'Todoist did not answer. Try again in a minute.';
};

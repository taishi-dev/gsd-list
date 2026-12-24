/* ===== Shared UI pieces: popovers, menus, task rows and cards ===== */
let DRAG = null;                                   // { id } of the task being dragged
const SHUT = new Set(ls.get('shut', []));          // collapsed parents and sections (per device)
function toggleShut(key) { if (SHUT.has(key)) SHUT.delete(key); else SHUT.add(key); ls.set('shut', [...SHUT]); emit(); }

function PopView({ p, close }) {
  const ref = useRef(null), [pos, setPos] = useState(null), sheet = isPhone() && !p.opts.noSheet;
  useLayoutEffect(() => {
    const el = ref.current; if (!el || sheet) return;
    const W = window.innerWidth, H = window.innerHeight, w = el.offsetWidth, hh = el.offsetHeight, r = p.rect;
    let left = p.opts.align === 'right' ? r.right - w : r.left; left = Math.max(p.opts.over ? 4 : 8, Math.min(left, W - w - (p.opts.over ? 4 : 8)));
    let top = r.bottom + 4, up = false;
    if (p.opts.over) {                               // it lies on its anchor: the first line is where the tap was, also when it has to open upward
      up = r.top + hh > H - 8 && r.bottom - hh >= 8; top = up ? r.bottom - hh : Math.max(8, Math.min(r.top, H - hh - 8));
    } else if (top + hh > H - 8) { const above = r.top - hh - 4; top = above >= 8 ? above : Math.max(8, H - hh - 8); }
    setPos({ left, top, up });
  }, []);
  const style = sheet ? null : { left: (pos ? pos.left : -9999) + 'px', top: (pos ? pos.top : -9999) + 'px', width: p.opts.width ? p.opts.width + 'px' : null };
  return html`<div class=${cx('popwrap', sheet && 'sheetwrap')} onMouseDown=${e => { if (e.target === e.currentTarget) close(); }} onClick=${stop}>
    <div ref=${ref} class=${cx('pop', sheet && 'sheet', pos && pos.up && 'up')} style=${style} role="dialog">${p.render(close, p.rect)}</div></div>`;
}

function MI({ icon, label, right, onClick, danger, on, close }) {
  return html`<button class=${cx('mi', danger && 'danger', on && 'on')} onClick=${e => { e.stopPropagation(); if (close) close(); if (onClick) onClick(e); }}>
    ${icon ? html`<span class="ic">${typeof icon === 'string' ? html`<${Ic} n=${icon} s=${18}/>` : icon}</span>` : null}
    <span class="tx">${label}</span>${right ? html`<span class="rt">${right}</span>` : null}${on ? html`<${Ic} n="check" s=${14}/>` : null}</button>`;
}
const Flag = ({ p, s = 18 }) => html`<span style=${{ color: 'var(--p' + p + ')', display: 'inline-grid' }}><${Ic} n=${p < 4 ? 'flagf' : 'flag'} s=${s}/></span>`;
const ProjIcon = ({ p, s = 18 }) => (!p || p.isInbox || p.id === 'inbox' ? html`<${Ic} n="inbox" s=${s}/>` : html`<${Hash} color=${p.color} s=${s}/>`);
function useFocus() { const r = useRef(null); useEffect(() => { if (r.current && !isPhone()) r.current.focus(); }, []); return r; }

function Chk({ t, onClick }) {
  const nn = closedAs(t) === 'notneeded';
  return html`<button class=${cx('chk', 'p' + (t.priority || 4), t.checked && 'on', nn && 'nn')} role="checkbox" aria-checked=${t.checked ? 'true' : 'false'}
    aria-haspopup="menu" title=${t.checked ? 'Reopen or change' : 'Done or not needed'}
    aria-label=${(nn ? 'Not needed. Reopen or change: ' : t.checked ? 'Done. Reopen or change: ' : 'Done or not needed: ') + clip(t.content || '', 60)} onClick=${e => { e.stopPropagation(); onClick(e); }}><${Ic} n=${nn ? 'cross' : 'check'} s=${12}/></button>`;
}
/** One line under a closed task's name: why it was not needed, or what came of it. */
const WhyLine = ({ t }) => (closedWhy(t) ? html`<div class="t-desc t-why">${(closedAs(t) === 'notneeded' ? 'Why: ' : 'Result: ') + closedWhy(t)}</div>` : null);
/** The close step. A tap on a task's circle saves nothing: it opens this small card on the circle, with both answers at the
    same time. "Done" lies under the finger (a second tap on the same spot means done), "Not needed" is the next line, and
    one tap on a ready reason closes the task as not needed with that reason. A closed task gets "Reopen" first. */
function CloseChoice({ t, close, run }) {
  const was = useRef(!!(t && t.checked)), ref = useRef(null), gone = !t || !!t.checked !== was.current;
  useEffect(() => { if (gone) close(); }, [gone]);
  useEffect(() => { const b = ref.current && ref.current.querySelector('button'); if (b && !isPhone()) b.focus({ preventScroll: true }); }, []);
  if (gone) return null;
  const id = t.id, as = closedAs(t), rec = !t.checked && !!(t.due && t.due.recurring && t.due.string), fade = run || (fn => fn());
  const kids = !t.checked && !rec ? descendants(id).filter(k => !k.checked).length : 0;
  const rows = t.checked ? [
    ['r', 'undo', 'Reopen', () => A.reopenTask(id, true)],
    as === 'done' ? ['n', 'notneeded', 'Change to not needed…', () => UI.notNeeded(id)] : ['d', 'done', 'Change to done', () => A.closeTask(id, 'done')],
  ] : rec ? [
    ['d', 'done', 'Done this time', () => { if (!A.nextRound(id, 'done')) A.closeTask(id, 'done'); }],
    ['n', 'notneeded', 'Skip this time', () => { if (!A.nextRound(id, 'skip')) A.closeTask(id, 'notneeded'); }],
  ] : [
    ['d', 'done', 'Done', () => fade(() => A.closeTask(id, 'done'))],
    ['n', 'notneeded', 'Not needed', () => fade(() => A.closeTask(id, 'notneeded'))],
  ];
  const more = t.checked ? (as === 'notneeded' ? 'Change the reason…' : null) : rec ? 'Say why, or stop for good…' : null;
  const pick = fn => e => { if (e) e.stopPropagation(); close(); fn(); };
  const onKey = e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = String(e.key || '').toLowerCase(), r = rows.find(x => x[0] === k);
    if (r) { e.preventDefault(); e.stopPropagation(); pick(r[3])(); return; }
    if (k !== 'arrowdown' && k !== 'arrowup') return;
    const bs = [...ref.current.querySelectorAll('button')], i = bs.indexOf(document.activeElement); e.preventDefault();
    if (bs.length) bs[(i + (k === 'arrowdown' ? 1 : -1) + bs.length) % bs.length].focus();
  };
  return html`<div class="cc" ref=${ref} role="menu" aria-label=${t.checked ? 'Reopen or change' : 'Done or not needed'} onKeyDown=${onKey}>
    <div class="cc-t">${plainText(titleOf(t)) || 'This task'}</div>
    ${rows.map(([k, icon, label, fn]) => html`<button key=${k} class="mi" role="menuitem" onClick=${pick(fn)}><span class="ic"><${Ic} n=${icon} s=${18}/></span><span class="tx">${label}</span><span class="rt only-d"><span class="kbd">${k.toUpperCase()}</span></span></button>`)}
    ${more ? html`<button class="mi cc-more" role="menuitem" onClick=${pick(() => UI.notNeeded(id))}><span class="ic"></span><span class="tx">${more}</span></button>` : null}
    ${t.checked || rec ? null : html`<div class="cc-why">
      <div class="cc-lb">Not needed because</div>
      <div class="chips">${CLOSE_REASONS.map(r => html`<button key=${r} class="chip" onClick=${pick(() => fade(() => A.closeTask(id, 'notneeded', r)))}>${r}</button>`)}<button class="chip" onClick=${pick(() => UI.notNeeded(id))}>Other…</button></div>
      ${kids ? html`<div class="cc-note">${'Also closes its ' + kids + (kids === 1 ? ' open sub-task.' : ' open sub-tasks.')}</div>` : null}</div>`}
  </div>`;
}
/** Opens the close step on a circle. `run` lets the row fade before the task leaves the list. */
function askClose(e, t, run) {
  const r = e.currentTarget.getBoundingClientRect(), x = (r.left + r.right) / 2, h = isPhone() ? 44 : 36, name = 26;   // heights of a line of the card and of its name line (see .cc in the styles)
  const y = e.clientY > 0 ? Math.max(r.top - 12, Math.min(e.clientY, r.bottom + 12)) : (r.top + r.bottom) / 2;          // a key press gives no pointer position
  UI.pop({ left: x - 22, right: x - 22, top: y - h / 2 - 4 - name, bottom: y + h / 2 + 4 }, close => html`<${CloseChoice} t=${S.tasks.get(t.id)} close=${close} run=${run}/>`, { noSheet: true, over: true });
}
function useComplete(t) {
  const [going, setGoing] = useState(false);
  const fade = fn => { setGoing(true); setTimeout(() => { fn(); setGoing(false); }, 240); };
  return [going, e => { if (!going) askClose(e, t, fade); }];
}

function Meta({ t, showProj, showQ, noDate }) {
  const st = S.settings, today = todayYmd(), out = [], kids = kidsOf(t.id);
  const di = !t.checked ? dueInfo(t.due, st) : null;
  if (di && !noDate) out.push(html`<span class=${'m due ' + di.cls}><${Ic} n="cal" s=${12}/><span>${di.text}</span>${t.due.recurring ? html`<${Ic} n="repeat" s=${11}/>` : null}</span>`);
  else if (di && (t.due.time || t.due.recurring)) out.push(html`<span class=${'m due ' + (di.cls === 'over' ? 'over' : 'later')}>${t.due.time ? html`<${Ic} n="clock" s=${12}/><span>${t.due.time}</span>` : null}${t.due.recurring ? html`<${Ic} n="repeat" s=${11}/>` : null}</span>`);
  if (t.checked) { const nn = closedAs(t) === 'notneeded'; out.push(html`<span class=${cx('m out', nn && 'nn')}><${Ic} n=${nn ? 'notneeded' : 'done'} s=${12}/><span>${[nn ? 'Not needed' : 'Done', t.completedAt ? fmtStamp(t.completedAt) : '', t.closedBy === 'claude' ? 'by Claude' : ''].filter(Boolean).join(' · ')}</span></span>`); }
  if (t.deadline && !t.checked) { const n = diffDays(t.deadline, today); out.push(html`<span class=${cx('m dl', n < 0 ? 'over' : n <= 3 && 'near')} title="Deadline"><${Ic} n="target" s=${12}/><span>${fmtDay(t.deadline, st)}</span></span>`); }
  if (kids.length) out.push(html`<span class="m"><${Ic} n="sub" s=${12}/><span>${kids.filter(k => k.checked).length}/${kids.length}</span></span>`);
  if (t.comments && t.comments.length) out.push(html`<span class="m"><${Ic} n="comment" s=${12}/><span>${t.comments.length}</span></span>`);
  if (t.duration) out.push(html`<span class="m"><${Ic} n="clock" s=${12}/><span>${fmtDur(t.duration)}</span></span>`);
  for (const l of t.labels || []) out.push(html`<span class="m"><${Ic} n="tag" s=${12}/><span>${l}</span></span>`);
  if (showQ && inMatrix(t)) { const e = eisOf(t, today); out.push(html`<span class=${'qchip q' + e.q}>${QUAD[e.q].name}</span>`); }
  if (showProj) {
    const p = projOf(t.projectId), sec = t.sectionId && S.sections.get(t.sectionId);
    out.push(html`<span class="m proj"><span>${(p ? p.name : 'Inbox') + (sec ? ' / ' + sec.name : '')}</span><${ProjIcon} p=${p} s=${13}/></span>`);
  }
  return html`<div class="t-meta">${out}</div>`;
}

const keepDue = (t, date) => (date ? { date, time: t.due && t.due.date === date ? t.due.time || null : null, string: t.due && t.due.recurring ? t.due.string : '', recurring: !!(t.due && t.due.recurring) } : null);
function quickDates() {
  const today = todayYmd(), wd = fromYmd(today).getDay(), sat = addDays(today, (6 - wd + 7) % 7 || (wd === 6 ? 7 : 0)), toMon = ((8 - wd) % 7) || 7;
  return [
    { k: 'today', label: 'Today', icon: 'cal', color: 'var(--d-today)', date: today },
    { k: 'tom', label: 'Tomorrow', icon: 'sun', color: 'var(--d-tom)', date: addDays(today, 1) },
    { k: 'wkend', label: wd === 6 || wd === 0 ? 'Next weekend' : 'This weekend', icon: 'sofa', color: 'var(--p3)', date: wd === 0 ? addDays(today, 6) : sat },
    { k: 'nextwk', label: 'Next week', icon: 'nextwk', color: 'var(--d-week)', date: addDays(today, toMon) },
  ];
}

/** Deleting is for a task added by mistake. A task that is done or not needed is closed instead, so it stays under Closed. */
function askDelete(t) {
  if (isHeading(t)) { A.deleteTask(t.id); return; }
  const n = descendants(t.id).length;
  UI.confirm({ title: 'Delete this task?', ok: 'Delete', onOk: () => A.deleteTask(t.id), alt: t.checked ? null : { label: 'Not needed…', fn: () => UI.notNeeded(t.id) },
    text: 'Deleting is for a task added by mistake. It disappears' + (n ? ' with its ' + n + (n === 1 ? ' sub-task' : ' sub-tasks') : '') + ', and nothing records why. If it is done or not needed, close it that way: it stays under Closed.' });
}
/** Menu rows that close a task (done, or not needed with a reason) or reopen it. */
function closeItems(t, close) {
  const as = closedAs(t);
  if (t.checked) return html`
    <${MI} icon="done" label="Done" on=${as === 'done'} close=${close} onClick=${() => as !== 'done' && A.closeTask(t.id, 'done')}/>
    <${MI} icon="notneeded" label=${as === 'notneeded' ? 'Not needed: change the reason…' : 'Not needed…'} on=${as === 'notneeded'} close=${close} onClick=${() => UI.notNeeded(t.id)}/>
    <${MI} icon="undo" label="Reopen" close=${close} onClick=${() => A.reopenTask(t.id, true)}/>`;
  return html`
    <${MI} icon="done" label="Done" close=${close} onClick=${() => A.toggleTask(t.id)}/>
    <${MI} icon="notneeded" label="Not needed…" close=${close} onClick=${() => UI.notNeeded(t.id)}/>`;
}
function TaskMenu({ t, close, rect }) {
  const today = todayYmd(), e = eisOf(t, today), locked = t.eis && t.eis.by === 'user';
  const due = d => { A.updateTask(t.id, { due: keepDue(t, d) }); close(); };
  return html`<div class="menu">
    <${MI} icon="edit" label="Open task" close=${close} onClick=${() => UI.openTask(t.id)}/>
    <div class="msep"></div>
    <div class="mlab">Date</div>
    <div class="mrow">
      ${quickDates().map(q => html`<button class=${cx('ibtn', t.due && t.due.date === q.date && 'on')} title=${q.label} aria-label=${q.label} onClick=${() => due(q.date)} style=${{ color: q.color }}><${Ic} n=${q.icon} s=${20}/></button>`)}
      <button class="ibtn" title="No date" aria-label="No date" onClick=${() => due(null)}><${Ic} n="nodate" s=${20}/></button>
      <button class="ibtn" title="Pick a date" aria-label="Pick a date" onClick=${() => { close(); UI.pop(rect, c => html`<${Scheduler} due=${t.due} close=${c} onPick=${d => A.updateTask(t.id, { due: d })}/>`, { align: 'right' }); }}><${Ic} n="more" s=${20}/></button>
    </div>
    <div class="mlab">Priority</div>
    <div class="mrow">${[1, 2, 3, 4].map(p => html`<button class=${cx('ibtn', (t.priority || 4) === p && 'on')} title=${'Priority ' + p} aria-label=${'Priority ' + p} onClick=${() => { A.updateTask(t.id, { priority: p }); close(); }}><${Flag} p=${p} s=${20}/></button>`)}</div>
    ${isHeading(t) ? null : html`<div class="mlab">Matrix</div>
    <div class="mrow" style="flex-wrap:wrap;gap:4px">${[1, 2, 3, 4].map(q => html`<button class=${cx('qv q' + q, e.q === q && 'on')} onClick=${() => { setQuadrant(t.id, q); close(); }}>${QUAD[q].name}</button>`)}</div>
    ${locked ? html`<${MI} icon="spark" label="Let the rules decide again" close=${close} onClick=${() => clearQuadrant(t.id)}/>` : null}`}
    <div class="msep"></div>
    <${MI} icon="move" label="Move to…" close=${close} onClick=${() => UI.pop(rect, c => html`<${ProjectPicker} value=${t} close=${c} onPick=${w => A.moveTask(t.id, w)}/>`, { align: 'right' })}/>
    <${MI} icon="copy" label="Duplicate" close=${close} onClick=${() => A.duplicateTask(t.id)}/>
    ${isHeading(t) ? null : html`<div class="msep"></div><div class="mlab">${t.checked ? 'Closed as' : 'Close it as'}</div>${closeItems(t, close)}`}
    <div class="msep"></div>
    <${MI} icon="trash" label="Delete" danger close=${close} onClick=${() => askDelete(t)}/>
  </div>`;
}
const openTaskMenu = (anchor, t) => UI.pop(anchor, (close, rect) => html`<${TaskMenu} t=${S.tasks.get(t.id) || t} close=${close} rect=${rect}/>`, { align: 'right', width: 256 });
/** Right-click on a computer, long press on a phone: the task's menu (date, priority, close it as done or as not needed). */
const taskCtx = t => e => {
  if (e.target.closest('a, input, textarea')) return;
  e.preventDefault(); e.stopPropagation();
  const at = e.clientX > 0 || e.clientY > 0 ? { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY } : e.currentTarget;   // the menu key gives no pointer position
  UI.pop(at, (close, rect) => html`<${TaskMenu} t=${S.tasks.get(t.id) || t} close=${close} rect=${rect}/>`, { width: 256 });
};

function ProjectPicker({ value, onPick, close }) {
  const [q, setQ] = useState(''), ref = useFocus(), rows = [];
  const add = p => { rows.push({ pid: p.id, sid: null, label: p.name, p }); for (const s of sectionsOf(p.id)) rows.push({ pid: p.id, sid: s.id, label: s.name, p, sub: true }); };
  add(projOf('inbox')); ix().projects.forEach(add);
  const f = q.trim().toLowerCase(), list = f ? rows.filter(r => r.label.toLowerCase().includes(f)) : rows;
  const cur = value ? (value.projectId || 'inbox') + '/' + (value.sectionId || '') : '';
  return html`<div style="min-width:260px"><input ref=${ref} id="proj-find" class="pin" placeholder="Type a project name" value=${q} onInput=${e => setQ(e.target.value)}/>
    <div class="menu" style="max-height:320px;overflow:auto">${list.length ? list.map(r => html`<${MI} key=${r.pid + '/' + r.sid} close=${close}
      icon=${r.sub ? html`<span style="padding-left:14px;display:inline-grid"><${Ic} n="desc" s=${16}/></span>` : html`<${ProjIcon} p=${r.p}/>`}
      label=${r.label} on=${cur === r.pid + '/' + (r.sid || '')} onClick=${() => onPick({ projectId: r.pid, sectionId: r.sid })}/>`) : html`<div class="mlab">No project matches.</div>`}</div></div>`;
}
function LabelPicker({ value, onChange }) {
  const [q, setQ] = useState(''), [sel, setSel] = useState(value || []), ref = useFocus();
  const all = labelList(), f = q.trim(), list = f ? all.filter(l => l.name.toLowerCase().includes(f.toLowerCase())) : all;
  const toggle = name => { const nx = sel.includes(name) ? sel.filter(x => x !== name) : [...sel, name]; setSel(nx); onChange(nx); };
  const exact = f && all.some(l => l.name.toLowerCase() === f.toLowerCase().replace(/\s+/g, '_'));
  return html`<div style="min-width:240px"><input ref=${ref} id="label-find" class="pin" placeholder="Type a label" value=${q} onInput=${e => setQ(e.target.value)}
      onKeyDown=${e => { if (e.key === 'Enter' && f && !exact) { A.addLabel(f); toggle(f.replace(/\s+/g, '_')); setQ(''); } }}/>
    <div class="menu" style="max-height:300px;overflow:auto">
      ${list.map(l => html`<${MI} key=${l.id} icon=${html`<span style=${{ color: colorOf(l.color), display: 'inline-grid' }}><${Ic} n="tag" s=${18}/></span>`} label=${l.name} on=${sel.includes(l.name)} onClick=${() => toggle(l.name)}/>`)}
      ${f && !exact ? html`<${MI} icon="plus" label=${'Create "' + f + '"'} onClick=${() => { A.addLabel(f); toggle(f.replace(/\s+/g, '_')); setQ(''); }}/>` : null}
      ${!list.length && !f ? html`<div class="mlab">No labels yet. Type a name to create one.</div>` : null}
    </div></div>`;
}
const PriorityMenu = ({ value, onPick, close }) => html`<div class="menu">${[1, 2, 3, 4].map(p => html`<${MI} key=${p} icon=${html`<${Flag} p=${p}/>`} label=${'Priority ' + p} on=${(value || 4) === p} close=${close} onClick=${() => onPick(p)}/>`)}</div>`;

/** Links to a Todoist task open the same task here when it was imported. */
function onLinkClick(e) {
  const a = e.target.closest && e.target.closest('a[href]'); if (!a || a.dataset.ext) return;
  const m = /todoist\.com\/(?:app\/)?task\/(?:[^/?#]*-)?([A-Za-z0-9]+)(?:[?#]|$)/.exec(a.getAttribute('href') || '');
  if (m && S.tasks.has(m[1])) { e.preventDefault(); e.stopPropagation(); UI.openTask(m[1]); }
}

function TaskItem({ t, depth = 0, showProj, showQ, noDate, nest, sortable, showDone }) {
  const [editing, setEditing] = useState(false), [going, go] = useComplete(t), [dropOn, setDropOn] = useState(false);
  const kidsAll = nest ? kidsOf(t.id) : [], kids = showDone ? kidsAll : kidsAll.filter(k => !k.checked), shut = SHUT.has(t.id), head = isHeading(t);
  const sub = depth ? 'sub' + Math.min(3, depth) : '';
  if (editing) return html`<div class=${sub} style=${depth ? { marginLeft: Math.min(3, depth) * 28 + 'px' } : null}><${TaskEditor} task=${t} onDone=${() => setEditing(false)}/></div>`;
  const dnd = sortable && !isPhone() ? {
    draggable: true,
    onDragStart: e => { DRAG = { id: t.id }; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', t.id); } catch (_) { /* some browsers refuse */ } e.currentTarget.classList.add('dragging'); },
    onDragEnd: e => { DRAG = null; e.currentTarget.classList.remove('dragging'); setDropOn(false); },
    onDragOver: e => { if (DRAG && DRAG.id !== t.id) { e.preventDefault(); e.stopPropagation(); if (!dropOn) setDropOn(true); } },
    onDragLeave: () => setDropOn(false),
    onDrop: e => {
      e.preventDefault(); e.stopPropagation(); setDropOn(false); const d = DRAG; DRAG = null;
      if (d && d.id !== t.id && !descendants(d.id).some(x => x.id === t.id)) A.moveTask(d.id, { projectId: t.projectId || 'inbox', sectionId: t.sectionId || null, parentId: t.parentId || null, beforeId: t.id });
    },
  } : {};
  return html`<div class=${cx('task', sub, going && 'going', t.checked && 'done', head && 'head', dropOn && 'dropline')} ...${dnd} onContextMenu=${taskCtx(t)} onClick=${e => { onLinkClick(e); if (!e.defaultPrevented) UI.openTask(t.id); }}>
      ${sortable ? html`<span class="grip only-d" title="Drag to move"><${Ic} n="grip" s=${18}/></span>` : null}
      ${nest && kidsAll.length ? html`<button class=${cx('kid only-d', shut && 'shut')} aria-label=${shut ? 'Show sub-tasks' : 'Hide sub-tasks'} onClick=${e => { e.stopPropagation(); toggleShut(t.id); }}><${Ic} n="down" s=${16}/></button>` : null}
      ${head ? null : html`<${Chk} t=${t} onClick=${go}/>`}
      <div class="t-body">
        <div class="t-content">${mdInline(titleOf(t))}</div>
        ${t.description && !t.checked ? html`<div class="t-desc">${mdInline(firstLine(t.description))}</div>` : null}
        <${WhyLine} t=${t}/>
        <${Meta} t=${t} showProj=${showProj} showQ=${showQ} noDate=${noDate}/>
      </div>
      <div class="t-acts only-d" onClick=${stop}>
        <button class="ibtn" title="Edit" aria-label="Edit task" onClick=${() => setEditing(true)}><${Ic} n="edit" s=${20}/></button>
        <button class="ibtn" title="Set date" aria-label="Set date" onClick=${e => UI.pop(e.currentTarget, c => html`<${Scheduler} due=${t.due} close=${c} onPick=${d => A.updateTask(t.id, { due: d })}/>`, { align: 'right' })}><${Ic} n="cal" s=${20}/></button>
        <button class="ibtn" title="More" aria-label="More actions" onClick=${e => openTaskMenu(e.currentTarget, t)}><${Ic} n="more" s=${20}/></button>
      </div>
    </div>
    ${nest && !shut ? kids.map(k => html`<${TaskItem} key=${k.id} t=${k} depth=${depth + 1} nest sortable=${sortable} showQ=${showQ} showDone=${showDone}/>`) : null}`;
}

function TaskCard({ t, showProj, noDate, showQ }) {
  const [going, go] = useComplete(t), head = isHeading(t);
  const dnd = isPhone() ? {} : {
    draggable: true,
    onDragStart: e => { DRAG = { id: t.id }; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', t.id); } catch (_) { /* ignore */ } e.currentTarget.classList.add('dragging'); },
    onDragEnd: e => { DRAG = null; e.currentTarget.classList.remove('dragging'); },
  };
  return html`<div class=${cx('card', going && 'going', t.checked && 'done')} ...${dnd} onContextMenu=${head ? null : taskCtx(t)} onClick=${e => { onLinkClick(e); if (!e.defaultPrevented) UI.openTask(t.id); }}>
    ${head ? null : html`<${Chk} t=${t} onClick=${go}/>`}
    <div class="t-body">
      <div class="t-content" style=${head ? { fontWeight: 700 } : null}>${mdInline(titleOf(t))}</div>
      ${t.description && !t.checked ? html`<div class="t-desc">${mdInline(firstLine(t.description))}</div>` : null}
      <${WhyLine} t=${t}/>
      <${Meta} t=${t} showProj=${showProj} showQ=${showQ} noDate=${noDate}/>
    </div></div>`;
}
/** A board column that accepts dropped task cards. */
function BoardCol({ title, count, extra, onDropTask, children, footer }) {
  const [on, setOn] = useState(false);
  return html`<section class=${cx('bcol', on && 'dropon')}
    onDragOver=${e => { if (DRAG && onDropTask) { e.preventDefault(); if (!on) setOn(true); } }} onDragLeave=${e => { if (!e.currentTarget.contains(e.relatedTarget)) setOn(false); }}
    onDrop=${e => { e.preventDefault(); setOn(false); const d = DRAG; DRAG = null; if (d && onDropTask) onDropTask(d.id); }}>
    <div class="bcol-h"><span>${title}</span><span class="n">${count}</span><span class="sp"></span>${extra}</div>
    ${children}${footer}</section>`;
}
/** "+ Add task" line that turns into the inline editor. */
function AddLine({ defaults, label }) {
  const [open, setOpen] = useState(false);
  if (open) return html`<${TaskEditor} defaults=${defaults} keepOpen onDone=${() => setOpen(false)}/>`;
  return html`<button class="addline" onClick=${() => setOpen(true)}><span class="plus"><${Ic} n="plus" s=${14}/></span>${label || 'Add task'}</button>`;
}
const Empty = ({ icon, title, children }) => html`<div class="empty"><${Ic} n=${icon || 'done'} s=${44}/><b>${title}</b>${children}</div>`;

/* ===== Quick add / inline editor with natural-language recognition, and the scheduler ===== */
function parseQuick(text, ctx) {
  const ign = ctx.ignored || new Set(), toks = [], lower = text.toLowerCase();
  const B0 = i => i === 0 || /\s/.test(text[i - 1]), B1 = i => i >= text.length || /\s/.test(text[i]);
  let m;
  const reP = /(^|\s)(p[1-4]|!![1-4])(?=\s|$)/gi;
  while ((m = reP.exec(text))) { const start = m.index + m[1].length; toks.push({ start, end: start + m[2].length, type: 'priority', value: +m[2].slice(-1) }); }
  const reL = /(^|\s)@([^\s@#]+)/g;
  while ((m = reL.exec(text))) { const start = m.index + m[1].length; toks.push({ start, end: start + 1 + m[2].length, type: 'label', value: m[2] }); }
  const projs = [projOf('inbox'), ...ix().projects];
  for (let i = text.indexOf('#'); i >= 0; i = text.indexOf('#', i + 1)) {
    if (!B0(i)) continue; let best = null;
    for (const p of projs) { const n = (p.name || '').toLowerCase(); if (n && lower.startsWith(n, i + 1) && B1(i + 1 + n.length) && (!best || n.length > best.name.length)) best = p; }
    if (best) toks.push({ start: i, end: i + 1 + best.name.length, type: 'project', value: best.id });
  }
  const pid = (toks.find(t => t.type === 'project') || {}).value || ctx.projectId || 'inbox';
  const secs = sectionsOf(pid);
  for (let i = text.indexOf('/'); i >= 0 && secs.length; i = text.indexOf('/', i + 1)) {
    if (!B0(i)) continue; let best = null;
    for (const s of secs) { const n = (s.name || '').toLowerCase(); if (n && lower.startsWith(n, i + 1) && B1(i + 1 + n.length) && (!best || n.length > best.name.length)) best = s; }
    if (best) toks.push({ start: i, end: i + 1 + best.name.length, type: 'section', value: best.id });
  }
  for (const d of DateNL.scan(text, dateOpts())) toks.push({ start: d.start, end: d.end, type: d.type, value: d.value });
  const keep = [];
  for (const t of toks) {
    const tx = text.slice(t.start, t.end).toLowerCase();
    if (ign.has(tx) || keep.some(k => t.start < k.end && k.start < t.end)) continue;
    keep.push({ ...t, text: tx });
  }
  const dues = keep.filter(t => t.type === 'due'); let due = null;
  if (dues.length) { const endT = text.replace(/\s+$/, '').length; due = dues.find(t => t.end === endT) || dues.find(t => t.start === 0) || dues[0]; }
  const act = keep.filter(t => t.type !== 'due' || t === due).sort((a, b) => a.start - b.start);
  let content = '', last = 0;
  for (const t of act) { content += text.slice(last, t.start); last = t.end; }
  content = (content + text.slice(last)).replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;])/g, '$1').trim();
  const out = { toks: act, content, labels: [] };
  for (const t of act) {
    if (t.type === 'due') { out.due = { date: t.value.date, time: t.value.time || null, string: t.value.recur ? t.value.string : '', recurring: !!t.value.recur }; if (t.value.duration) out.duration = t.value.duration; }
    else if (t.type === 'deadline') out.deadline = t.value.date;
    else if (t.type === 'priority') out.priority = t.value;
    else if (t.type === 'label') out.labels.push(t.value);
    else if (t.type === 'project') out.projectId = t.value;
    else if (t.type === 'section') out.sectionId = t.value;
  }
  return out;
}

function DuePill({ due, onOpen, onClear, label, icon }) {
  const di = due ? dueInfo(due, S.settings) : null;
  return html`<button class="pill" onClick=${onOpen} style=${di ? { color: 'var(--d-' + (di.cls === 'over' ? 'over' : di.cls === 'today' ? 'today' : di.cls === 'tom' ? 'tom' : di.cls === 'week' ? 'week' : 'later') + ')' } : null}>
    <${Ic} n=${icon || 'cal'} s=${16}/><span>${di ? di.text : label || 'Date'}</span>${due && due.recurring ? html`<${Ic} n="repeat" s=${13}/>` : null}
    ${due ? html`<span class="x" role="button" aria-label="Remove date" onClick=${e => { e.stopPropagation(); onClear(); }}><${Ic} n="close" s=${13}/></span>` : null}</button>`;
}

function TaskEditor({ task, defaults, big, keepOpen, onDone }) {
  const d0 = defaults || {}, src = task || d0;
  const [text, setText] = useState(task ? task.content || '' : d0.content || '');
  const [desc, setDesc] = useState(task ? task.description || '' : '');
  const [due, setDue] = useState(src.due || null);
  const [prio, setPrio] = useState(src.priority || 4);
  const [labels, setLabels] = useState(src.labels || []);
  const [deadline, setDeadline] = useState(task ? task.deadline || null : null);
  const [where, setWhere] = useState({ projectId: src.projectId || 'inbox', sectionId: src.sectionId || null, parentId: src.parentId || null });
  const [ignored, setIgnored] = useState(() => new Set(task ? parseQuick(task.content || '', { projectId: task.projectId }).toks.map(t => t.text) : []));
  const [caret, setCaret] = useState(0), [sugIdx, setSugIdx] = useState(0), [hid, setHid] = useState(null);   // hid: the text at which Esc put the suggestions away; they stay away until the text changes, wherever the cursor goes
  const ta = useRef(null), da = useRef(null);
  const p = parseQuick(text, { ignored, projectId: where.projectId });
  const eDue = p.due !== undefined ? p.due : due, ePrio = p.priority || prio, eLabels = [...new Set([...labels, ...p.labels])], eDeadline = p.deadline || deadline;
  const eWhere = p.projectId ? { projectId: p.projectId, sectionId: p.sectionId || null, parentId: null } : p.sectionId ? { ...where, sectionId: p.sectionId, parentId: null } : where;
  const grow = el => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } };
  useLayoutEffect(() => { grow(ta.current); grow(da.current); }, [text, desc]);
  useLayoutEffect(() => { const el = ta.current; if (el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch (e) { /* not focusable yet */ } } }, []);
  const dueTok = () => p.toks.find(t => t.type === 'due');
  const ignoreDueTok = () => { const tk = dueTok(); if (tk) setIgnored(new Set([...ignored, tk.text])); };
  const can = p.content.trim().length > 0;
  const submit = () => {
    if (!can) return;
    A.ensureLabels(eLabels);
    const fields = { content: p.content.trim(), description: desc.trim(), due: eDue || null, priority: ePrio, labels: eLabels, deadline: eDeadline || null };
    if (p.duration) fields.duration = p.duration;
    if (task) {
      A.updateTask(task.id, fields);
      if (eWhere.projectId !== (task.projectId || 'inbox') || (eWhere.sectionId || null) !== (task.sectionId || null)) A.moveTask(task.id, { projectId: eWhere.projectId, sectionId: eWhere.sectionId });
      if (fields.content !== task.content || fields.description !== (task.description || '')) queueClassify(task.id);
      if (onDone) onDone();
      return;
    }
    const id = A.addTask({ ...fields, projectId: eWhere.projectId, sectionId: eWhere.sectionId, parentId: eWhere.parentId });
    if (d0.quadrant) setQuadrant(id, d0.quadrant); else queueClassify(id);
    if (big) UI.toast('Task added to ' + projName(eWhere.projectId), () => UI.openTask(id), 'Open');
    if (keepOpen) { setText(''); setHid(null); setDesc(''); setIgnored(new Set()); setLabels(d0.labels || []); setPrio(d0.priority || 4); setDue(d0.due || null); setDeadline(null); if (ta.current) ta.current.focus(); }
    else if (onDone) onDone(id);
  };
  const sm = hid === text ? null : /(?:^|\s)([#@])([^\s#@]*)$/.exec(text.slice(0, caret)); let sug = [];
  if (sm) {
    const f = sm[2].toLowerCase();
    sug = sm[1] === '#' ? [projOf('inbox'), ...ix().projects].filter(x => x.name.toLowerCase().includes(f)).map(x => ({ label: x.name, ins: '#' + x.name, p: x }))
      : labelList().filter(l => l.name.toLowerCase().includes(f)).map(l => ({ label: l.name, ins: '@' + l.name, l }));
    if (sug.length === 1 && sug[0].ins.toLowerCase() === (sm[1] + sm[2]).toLowerCase()) sug = [];
  }
  const accept = s => {
    const start = caret - sm[2].length - 1, nx = text.slice(0, start) + s.ins + ' ' + text.slice(caret), pos = start + s.ins.length + 1;
    setText(nx); setCaret(pos); setSugIdx(0);
    requestAnimationFrame(() => { if (ta.current) { ta.current.focus(); ta.current.setSelectionRange(pos, pos); } });
  };
  const onKey = e => {
    if (e.isComposing || e.keyCode === 229) return;
    if (sug.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setSugIdx(i => (i + (e.key === 'ArrowDown' ? 1 : sug.length - 1)) % sug.length); return; }
    if (sug.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); accept(sug[Math.min(sugIdx, sug.length - 1)]); return; }
    if (sug.length && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setHid(text); return; }   // Esc puts the suggestions away first: the text stays
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.stopPropagation(); if (onDone) onDone(); }
  };
  const segs = []; let last = 0;
  for (const t of p.toks) { if (t.start > last) segs.push(text.slice(last, t.start)); segs.push(html`<mark>${text.slice(t.start, t.end)}</mark>`); last = t.end; }
  segs.push(text.slice(last) + '\u200b');
  const wp = projOf(eWhere.projectId), ws = eWhere.sectionId && S.sections.get(eWhere.sectionId), par = eWhere.parentId && S.tasks.get(eWhere.parentId);
  return html`<div class="ed" onClick=${stop}>
    <div class="ed-in">
      <div class="hlwrap"><div class="back" aria-hidden="true">${segs}</div>
        <textarea ref=${ta} id=${big ? 'qa-name' : null} rows="1" value=${text} aria-label="Task name" data-enter="send"
          placeholder=${task ? 'Task name' : 'Task name, e.g. Email Linh tomorrow 9am p1'}
          onInput=${e => { setText(e.target.value); setCaret(e.target.selectionStart); setHid(null); }} onKeyDown=${onKey}
          onKeyUp=${e => setCaret(e.target.selectionStart)} onClick=${e => setCaret(e.target.selectionStart)}></textarea></div>
      ${sug.length ? html`<div class="menu" style="border:1px solid var(--line);border-radius:8px;margin-top:6px;max-height:190px;overflow:auto">
        ${sug.slice(0, 8).map((s, i) => html`<button class=${cx('mi', i === Math.min(sugIdx, sug.length - 1) && 'act')} onMouseDown=${e => { e.preventDefault(); accept(s); }}>
          <span class="ic">${s.p ? html`<${ProjIcon} p=${s.p}/>` : html`<${Ic} n="tag" s=${18}/>`}</span><span class="tx">${s.label}</span></button>`)}</div>` : null}
      <textarea ref=${da} id=${big ? 'qa-desc' : null} class="ed-desc" rows="1" placeholder="Description" value=${desc} aria-label="Description" onInput=${e => setDesc(e.target.value)}
        onKeyDown=${e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } else if (e.key === 'Escape') { e.stopPropagation(); if (onDone) onDone(); } }}></textarea>
    </div>
    <div class="pills">
      <${DuePill} due=${eDue} onClear=${() => { ignoreDueTok(); setDue(null); }}
        onOpen=${e => UI.pop(e.currentTarget, c => html`<${Scheduler} due=${eDue} close=${c} onPick=${d => { ignoreDueTok(); setDue(d); }}/>`)}/>
      <button class="pill" onClick=${e => UI.pop(e.currentTarget, c => html`<${PriorityMenu} value=${ePrio} close=${c} onPick=${setPrio}/>`)}><${Flag} p=${ePrio} s=${16}/><span>${ePrio < 4 ? 'P' + ePrio : 'Priority'}</span></button>
      <button class="pill" onClick=${e => UI.pop(e.currentTarget, () => html`<${LabelPicker} value=${eLabels} onChange=${setLabels}/>`)}><${Ic} n="tag" s=${16}/><span>${eLabels.length ? eLabels.join(', ') : 'Labels'}</span></button>
      <${DuePill} due=${eDeadline ? { date: eDeadline } : null} label="Deadline" icon="target" onClear=${() => setDeadline(null)}
        onOpen=${e => UI.pop(e.currentTarget, c => html`<${Scheduler} plain due=${eDeadline ? { date: eDeadline } : null} close=${c} onPick=${d => setDeadline(d ? d.date : null)}/>`)}/>
    </div>
    <div class="ed-foot">
      ${par ? html`<span class="projbtn" style="pointer-events:none"><${Ic} n="sub" s=${16}/><span>${clip(par.content || '', 40)}</span></span>`
        : html`<button class="projbtn" onClick=${e => UI.pop(e.currentTarget, c => html`<${ProjectPicker} value=${eWhere} close=${c} onPick=${w => setWhere({ ...w, parentId: null })}/>`)}>
        <${ProjIcon} p=${wp} s=${16}/><span>${(wp ? wp.name : 'Inbox') + (ws ? ' / ' + ws.name : '')}</span><${Ic} n="down" s=${14}/></button>`}
      <span class="sp"></span>
      <button class="btn sec" onClick=${() => onDone && onDone()}>Cancel</button>
      <button class="btn pri" disabled=${!can} onClick=${submit}>${task ? 'Save' : 'Add task'}</button>
    </div></div>`;
}

/* ---- scheduler ---- */
function Scheduler({ due, onPick, close, plain }) {
  const st = S.settings, today = todayYmd(), ref = useFocus();
  const [q, setQ] = useState(''), [month, setMonth] = useState((due && due.date ? due.date : today).slice(0, 7));
  const parsed = q.trim() ? DateNL.parse(q, dateOpts()) : null;
  const toDue = v => (!v || v.none ? null : { date: v.date, time: plain ? null : v.time || null, string: !plain && v.recur ? v.string : '', recurring: !plain && !!v.recur });
  const pick = d => { onPick(d); close(); };
  const pickDate = date => pick(plain ? { date, time: null, string: '', recurring: false } : keepDue({ due }, date) && { ...keepDue({ due }, date), time: due ? due.time || null : null });
  const [y, mo] = month.split('-').map(Number), lead = (new Date(y, mo - 1, 1, 12).getDay() + 6) % 7, days = new Date(y, mo, 0).getDate();
  const has = useMemo(() => { const m = {}; for (const t of ix().active) if (t.due && t.due.date && t.due.date.startsWith(month)) m[t.due.date] = 1; return m; }, [month, S.v]);
  const shift = n => { const d = new Date(y, mo - 1 + n, 1, 12); setMonth(d.getFullYear() + '-' + pad2(d.getMonth() + 1)); };
  const cells = []; for (let i = 0; i < lead; i++) cells.push(html`<span></span>`);
  for (let d = 1; d <= days; d++) {
    const s = month + '-' + pad2(d);
    cells.push(html`<button class=${cx(s < today && 'past', s === today && 'tod', due && due.date === s && 'sel', has[s] && 'has')} aria-label=${fmtDay(s, st, true)} onClick=${() => pickDate(s)}>${d}</button>`);
  }
  const pv = parsed ? (parsed.none ? 'Removes the date' : dayHeader(parsed.date, st) + (parsed.time && !plain ? ' at ' + parsed.time : '') + (parsed.recur && !plain ? ', repeats' : '')) : null;
  return html`<div class="sch">
    <input ref=${ref} id="sch-in" class="pin" placeholder="Type a date" value=${q} aria-label="Type a date" onInput=${e => setQ(e.target.value)}
      onKeyDown=${e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && parsed) { e.preventDefault(); pick(toDue(parsed)); } }}/>
    ${q.trim() ? html`<div class="prev">${pv ? html`<b>${pv}</b>. Press Enter.` : 'Keep typing: tomorrow, fri 5pm, nov 20, every mon…'}</div>` : null}
    <div class="menu">
      ${quickDates().filter(o => !(due && due.date === o.date)).map(o => html`<${MI} key=${o.k} icon=${html`<span style=${{ color: o.color, display: 'inline-grid' }}><${Ic} n=${o.icon} s=${18}/></span>`} label=${o.label} right=${WD3[fromYmd(o.date).getDay()] + (o.k === 'nextwk' || o.k === 'wkend' ? ' ' + fmtDay(o.date, st) : '')} onClick=${() => pickDate(o.date)}/>`)}
      ${due ? html`<${MI} icon="nodate" label="No date" onClick=${() => pick(null)}/>` : null}
    </div>
    <div class="msep" style="margin:0"></div>
    <div class="cal">
      <div class="cal-h"><span>${MON[mo - 1]} ${y}</span><span class="sp"></span>
        <button class="ibtn" aria-label="Previous month" onClick=${() => shift(-1)}><${Ic} n="left" s=${16}/></button>
        <button class="ibtn" aria-label="This month" onClick=${() => setMonth(today.slice(0, 7))}><${Ic} n="nodate" s=${12}/></button>
        <button class="ibtn" aria-label="Next month" onClick=${() => shift(1)}><${Ic} n="right" s=${16}/></button></div>
      <div class="cal-g">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => html`<span class="wd">${w}</span>`)}${cells}</div>
    </div>
    ${plain ? null : html`<div class="sch-foot">
      <button class="pill" onClick=${e => UI.pop(e.currentTarget, c => html`<${TimeBox} due=${due} close=${c} onPick=${d => pick(d)}/>`)}><${Ic} n="clock" s=${16}/><span>${due && due.time ? due.time : 'Time'}</span></button>
      <button class="pill" onClick=${e => UI.pop(e.currentTarget, c => html`<${RepeatMenu} due=${due} close=${c} onPick=${d => pick(d)}/>`)}><${Ic} n="repeat" s=${16}/><span>${due && due.recurring ? clip(due.string, 14) : 'Repeat'}</span></button>
    </div>`}
  </div>`;
}
function TimeBox({ due, onPick, close }) {
  const [v, setV] = useState((due && due.time) || '09:00'), base = due || { date: todayYmd(), string: '', recurring: false };
  return html`<div class="timebox">
    <label for="time-in">Time</label><input id="time-in" class="fld" type="time" value=${v} onInput=${e => setV(e.target.value)}/>
    <div class="row">${due && due.time ? html`<button class="btn ghost" onClick=${() => { onPick({ ...base, time: null }); close(); }}>Remove</button>` : null}
      <button class="btn sec" onClick=${close}>Cancel</button><button class="btn pri" disabled=${!/^\d\d:\d\d$/.test(v)} onClick=${() => { onPick({ ...base, time: v }); close(); }}>Save</button></div></div>`;
}
function RepeatMenu({ due, onPick, close }) {
  const base = (due && due.date) || todayYmd(), d = fromYmd(base), [q, setQ] = useState(due && due.recurring ? due.string : 'every ');
  const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const opts = [['Every day', 'every day'], ['Every week on ' + WDN[d.getDay()], 'every ' + WDN[d.getDay()].toLowerCase()], ['Every weekday (Mon to Fri)', 'every weekday'],
    ['Every month on the ' + ord(d.getDate()), 'every ' + ord(d.getDate())], ['Every year on ' + d.getDate() + ' ' + MON[d.getMonth()], 'every ' + MON[d.getMonth()].toLowerCase() + ' ' + d.getDate()]];
  const apply = str => {
    const v = DateNL.parse(str, { ...dateOpts(), today: base < todayYmd() ? todayYmd() : base });
    if (!v || !v.recur) return false;
    onPick({ date: v.date, time: v.time || (due && due.time) || null, string: v.string, recurring: true }); close(); return true;
  };
  const ok = (() => { const v = DateNL.parse(q, dateOpts()); return !!(v && v.recur); })();
  return html`<div style="width:250px"><div class="menu">
      ${opts.map(([l, s]) => html`<${MI} key=${s} icon="repeat" label=${l} on=${due && due.recurring && due.string === s} onClick=${() => apply(s)}/>`)}
      ${due && due.recurring ? html`<${MI} icon="nodate" label="Does not repeat" onClick=${() => { onPick({ ...due, string: '', recurring: false }); close(); }}/>` : null}
    </div>
    <div class="timebox" style="width:auto;border-top:1px solid var(--line-2)"><label for="rep-in">Custom</label>
      <input id="rep-in" class="fld" value=${q} placeholder="every 2 weeks, every 3rd fri…" onInput=${e => setQ(e.target.value)} onKeyDown=${e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && ok) apply(q); }}/>
      <div class="row"><button class="btn pri" disabled=${!ok} onClick=${() => apply(q)}>Set repeat</button></div></div></div>`;
}

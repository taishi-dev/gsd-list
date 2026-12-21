/* ===== Views: sidebar, lists, boards, upcoming, filters and labels, closed, matrix ===== */
const VIEWS = ['inbox', 'today', 'upcoming', 'matrix', 'filters-labels', 'completed'];
function parseHash() {
  const hs = (location.hash || '').replace(/^#/, ''), m = /^(project|label|filter)-(.+)$/.exec(hs);
  if (m) return { view: m[1], id: m[2] };
  return { view: VIEWS.includes(hs) ? hs : 'today' };
}
function go(view, id) {
  const hs = id ? view + '-' + id : view;
  if (location.hash !== '#' + hs) location.hash = hs; else emit();
  if (UI.closeSide) UI.closeSide();
}
const layoutOf = key => (S.settings.layouts && S.settings.layouts[key]) || 'list';
const prioSort = (a, b) => (a.priority || 4) - (b.priority || 4) || byOrder(a, b);
const dueSort = (a, b) => String(a.due.date + (a.due.time || '99')).localeCompare(String(b.due.date + (b.due.time || '99'))) || prioSort(a, b);
const timeSort = (a, b) => String(a.due.time || '99').localeCompare(String(b.due.time || '99')) || prioSort(a, b);
const sortOf = key => (S.settings.sorts && S.settings.sorts[key]) || 'smart';
const nameSort = (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true, sensitivity: 'base' });
const sorter = (key, smart) => { const m = sortOf(key); return m === 'name' ? nameSort : m === 'priority' ? prioSort : m === 'date' ? dueSort : smart; };
const dueTasks = () => ix().active.filter(t => t.due && t.due.date && !isHeading(t));

function NavItem({ on, icon, label, count, onClick, onDropTask, menu }) {
  const [d, setD] = useState(false);
  return html`<button class=${cx('nav', on && 'on', d && 'dropon')} onClick=${onClick} aria-current=${on ? 'page' : null}
    onDragOver=${e => { if (DRAG && onDropTask) { e.preventDefault(); if (!d) setD(true); } }} onDragLeave=${() => setD(false)}
    onDrop=${e => { e.preventDefault(); setD(false); const x = DRAG; DRAG = null; if (x && onDropTask) onDropTask(x.id); }}
    onContextMenu=${menu ? e => { e.preventDefault(); menu(e.currentTarget); } : null}>
    <span class="ic">${icon}</span><span class="tx">${label}</span>${count ? html`<span class="ct">${count}</span>` : null}</button>`;
}
function projectMenu(anchor, p) {
  UI.pop(anchor, close => html`<div class="menu">
    <${MI} icon="edit" label="Edit project" close=${close} onClick=${() => UI.form(projectForm(p))}/>
    <${MI} icon=${p.isFavorite ? 'starf' : 'star'} label=${p.isFavorite ? 'Remove from favorites' : 'Add to favorites'} close=${close} onClick=${() => A.updateProject(p.id, { isFavorite: !p.isFavorite })}/>
    ${p.id === 'inbox' ? null : html`<div class="msep"></div><${MI} icon="trash" label="Delete project" danger close=${close} onClick=${() => UI.confirm({ title: 'Delete "' + p.name + '"?', text: 'This deletes the project with its ' + (ix().byProj.get(p.id) || []).length + ' tasks and all sections. It cannot be undone.', ok: 'Delete', danger: true, onOk: () => { A.deleteProject(p.id); go('inbox'); } })}/>`}
  </div>`, { width: 230 });
}
const colorField = { key: 'color', label: 'Color', type: 'select', options: Object.keys(COLORS).map(c => [c, COLOR_NAMES[c]]) };
function projectForm(p) {
  return { title: p ? 'Edit project' : 'Add project', ok: p ? 'Save' : 'Add', initial: p ? { name: p.name, color: p.color || 'charcoal', viewStyle: p.viewStyle || 'list', isFavorite: !!p.isFavorite } : { name: '', color: 'charcoal', viewStyle: 'list', isFavorite: false },
    fields: [{ key: 'name', label: 'Name', required: true }, colorField, { key: 'viewStyle', label: 'Layout', type: 'select', options: [['list', 'List'], ['board', 'Board']] }, { key: 'isFavorite', label: 'Add to favorites', type: 'check' }],
    onOk: v => { if (p) A.updateProject(p.id, v); else go('project', A.addProject(v)); } };
}
const labelForm = l => ({ title: l ? 'Edit label' : 'Add label', ok: l ? 'Save' : 'Add', initial: l ? { name: l.name, color: l.color || 'charcoal', isFavorite: !!l.isFavorite } : { name: '', color: 'charcoal', isFavorite: false },
  fields: [{ key: 'name', label: 'Name', required: true }, colorField, { key: 'isFavorite', label: 'Add to favorites', type: 'check' }],
  onOk: v => { v.name = v.name.trim().replace(/\s+/g, '_'); if (l) A.updateLabel(l.id, v); else A.addLabel(v.name, v); } });
const filterForm = f => ({ title: f ? 'Edit filter' : 'Add filter', ok: f ? 'Save' : 'Add', initial: f ? { name: f.name, query: f.query, isFavorite: !!f.isFavorite } : { name: '', query: '', isFavorite: false },
  fields: [{ key: 'name', label: 'Name', required: true }, { key: 'query', label: 'Query', required: true, placeholder: '(today | overdue) & p1, #Inbox & no date, @Gmail' }, { key: 'isFavorite', label: 'Add to favorites', type: 'check' }],
  onOk: v => { if (f) patch('filters', f.id, v); else put('filters', newId('filters'), { ...v, color: 'charcoal', order: S.filters.size + 1 }); } });

function Sidebar({ route, toggle }) {
  const I = ix(), today = I.today, st = S.settings, name = st.displayName || 'My tasks';
  const nToday = I.active.filter(t => !isHeading(t) && t.due && t.due.date && t.due.date <= today).length;
  const dueTo = date => id => { const t = S.tasks.get(id); if (t) A.updateTask(id, { due: keepDue(t, date) }); };
  const favP = I.projects.filter(p => p.isFavorite), favL = labelList().filter(l => l.isFavorite), favF = [...S.filters.values()].filter(f => f.isFavorite);
  const rv = S.review, unseen = rv && rv.at && rv.at !== ls.get('rvseen', '');
  const projItem = p => html`<${NavItem} key=${p.id} on=${route.view === 'project' && route.id === p.id} icon=${html`<${Hash} color=${p.color}/>`} label=${p.name} count=${activeCount(p.id)}
    onClick=${() => go('project', p.id)} onDropTask=${id => A.moveTask(id, { projectId: p.id, sectionId: null })} menu=${a => projectMenu(a, p)}/>`;
  return html`<aside class="side" aria-label="Navigation">
    <div class="side-top">
      <button class="me" onClick=${e => UI.pop(e.currentTarget, close => html`<div class="menu">
          <${MI} icon="gear" label="Settings" close=${close} onClick=${() => UI.settings('general')}/>
          <${MI} icon="matrix" label="Matrix rules" close=${close} onClick=${() => UI.settings('rules')}/>
          ${GSD ? html`<${MI} icon="person" label="Account and sync" close=${close} onClick=${() => UI.settings('account')}/>` : html`<${MI} icon="sync" label="Pull new tasks from Todoist" close=${close} onClick=${() => UI.settings('todoist')}/>`}
          <${MI} icon="help" label="Shortcuts and date words" close=${close} onClick=${() => UI.settings('help')}/></div>`, { width: 250 })}>
        <span class="av">${(name[0] || 'G').toUpperCase()}</span><span class="nm">${name}</span><${Ic} n="down" s=${16}/></button>
      <span class="sp"></span>
      <button class="ibtn" aria-label="Latest matrix review" title="Latest matrix review" style="position:relative" onClick=${e => { if (rv && rv.at) { ls.set('rvseen', rv.at); emit(); } UI.pop(e.currentTarget, () => html`<${ReviewNote}/>`, { align: 'right', width: 320 }); }}>
        <${Ic} n="bell" s=${22}/>${unseen ? html`<span style="position:absolute;top:5px;right:6px;width:8px;height:8px;border-radius:50%;background:var(--accent)"></span>` : null}</button>
      <button class="ibtn only-d" aria-label="Close sidebar" title="Close sidebar (M)" onClick=${toggle}><${Ic} n="side" s=${22}/></button>
    </div>
    <div class="addrow"><button class="addtask" onClick=${() => UI.quickAdd()}><span class="plus"><${Ic} n="plus" s=${18}/></span>Add task</button></div>
    <div class="side-scroll">
      <${NavItem} icon=${html`<${Ic} n="search"/>`} label="Search" onClick=${() => UI.search()}/>
      <${NavItem} on=${route.view === 'inbox'} icon=${html`<${Ic} n="inbox"/>`} label="Inbox" count=${activeCount('inbox')} onClick=${() => go('inbox')} onDropTask=${id => A.moveTask(id, { projectId: 'inbox', sectionId: null })}/>
      <${NavItem} on=${route.view === 'today'} icon=${html`<${TodayIcon}/>`} label="Today" count=${nToday} onClick=${() => go('today')} onDropTask=${dueTo(today)}/>
      <${NavItem} on=${route.view === 'upcoming'} icon=${html`<${Ic} n="upcoming"/>`} label="Upcoming" onClick=${() => go('upcoming')} onDropTask=${dueTo(addDays(today, 1))}/>
      <${NavItem} on=${route.view === 'matrix'} icon=${html`<${Ic} n="matrix"/>`} label="Matrix" onClick=${() => go('matrix')}/>
      <${NavItem} on=${route.view === 'filters-labels' || route.view === 'label' || route.view === 'filter'} icon=${html`<${Ic} n="filters"/>`} label="Filters & Labels" onClick=${() => go('filters-labels')}/>
      <${NavItem} on=${route.view === 'completed'} icon=${html`<${Ic} n="done"/>`} label="Closed" onClick=${() => go('completed')}/>
      ${favP.length + favL.length + favF.length ? html`<div class="side-h"><span class="tx">Favorites</span></div>
        ${favP.map(projItem)}
        ${favL.map(l => html`<${NavItem} key=${l.id} on=${route.view === 'label' && route.id === l.id} icon=${html`<span style=${{ color: colorOf(l.color), display: 'inline-grid' }}><${Ic} n="tag"/></span>`} label=${l.name} onClick=${() => go('label', l.id)}/>`)}
        ${favF.map(f => html`<${NavItem} key=${f.id} on=${route.view === 'filter' && route.id === f.id} icon=${html`<${Ic} n="drop"/>`} label=${f.name} onClick=${() => go('filter', f.id)}/>`)}` : null}
      <div class="side-h"><span class="tx">My Projects</span><button class="ibtn" aria-label="Add project" title="Add project" onClick=${() => UI.form(projectForm(null))}><${Ic} n="plus" s=${18}/></button></div>
      ${I.projects.map(projItem)}
      ${I.projects.length ? null : html`<div class="sync">No projects yet. Use the plus to add one.</div>`}
    </div>
    <div class="side-foot">
      ${GSD ? html`<${NetStatus}/>` : S.phase === 'nodb' ? html`<div class="sync off"><span class="dot"></span>Not connected to your tasks</div>` : S.dead ? html`<div class="sync off"><span class="dot"></span>Sync stopped. Reload the page.</div>`
        : S.slow ? html`<div class="sync warn"><span class="dot"></span>Trying to reach your tasks…</div>` : null}
      <${NavItem} icon=${html`<${Ic} n="help"/>`} label="Help & resources" onClick=${() => UI.settings('help')}/>
    </div>
  </aside>`;
}
/** Standalone app: one quiet line about saving. Nothing is shown when everything is saved. */
function netLine() {
  const n = GSD.status(), p = n.pending, ch = p === 1 ? ' change' : ' changes';
  if (!n.online) return { cls: 'warn', text: p ? 'Offline. ' + p + ch + ' kept on this device' : 'Offline. Showing saved tasks', short: 'Offline' };
  if (n.error) return { cls: 'off', text: p ? p + ch + ' not saved yet. Retrying' : 'Sync problem. Retrying', short: 'Not saved', tip: n.error };
  if (p > 3 || (p && !n.syncing && !n.live && n.fresh)) return { cls: 'warn', text: 'Saving ' + p + ch + '…', short: 'Saving' };
  return null;
}
function NetStatus() {
  const l = netLine();
  return l ? html`<button class=${'sync ' + l.cls} title=${l.tip || 'Open sync details'} onClick=${() => UI.settings('account')}><span class="dot"></span>${l.text}</button>` : null;
}
function ReviewNote() {
  const r = S.review;
  if (!r || !r.at) return html`<div class="timebox" style="width:auto"><b>No matrix review yet</b><span style="color:var(--fg-2);font-size:13px">Claude's scheduled review writes a short note here after each run: what it pulled from Todoist and what it moved between quadrants.</span></div>`;
  return html`<div class="timebox" style="width:auto;max-height:60vh;overflow:auto"><b>Matrix review, ${fmtStamp(r.at)}</b>
    <div class="md" style="font-size:13px">${mdBlocks(r.summary || '')}</div>
    ${(r.changes || []).slice(0, 30).map(c => html`<button class="mi" style="align-items:flex-start;padding:6px 4px" onClick=${() => S.tasks.has(c.id) && UI.openTask(c.id)}>
      <span class="tx" style="white-space:normal"><b>${clip(c.title || (S.tasks.get(c.id) || {}).content || 'Task', 70)}</b><br/><span style="color:var(--fg-2)">${c.note || ''}</span></span></button>`)}</div>`;
}

function Topbar({ sideOpen, toggle, right }) {
  return html`<header class="topbar">
    <button class="ibtn only-m" aria-label="Open menu" onClick=${toggle}><${Ic} n="menu" s=${24}/></button>
    ${sideOpen ? null : html`<button class="ibtn only-d" aria-label="Open sidebar" title="Open sidebar (M)" onClick=${toggle}><${Ic} n="side" s=${22}/></button>`}
    <span class="sp"></span>${GSD && netLine() ? html`<button class=${'netchip ' + netLine().cls} onClick=${() => UI.settings('account')}><span class="dot"></span>${netLine().short}</button>` : null}${right}</header>`;
}
function DisplayBtn({ layout, onLayout, doneKey, sortKey }) {
  const n = (layout !== 'list' ? 1 : 0) + (sortKey && sortOf(sortKey) !== 'smart' ? 1 : 0) + (doneKey && (S.settings.showDone || {})[doneKey] ? 1 : 0);
  const open = e => UI.pop(e.currentTarget, close => html`<div class="menu" style="min-width:230px">
    <div class="mlab">Layout</div>
    <${MI} icon="list" label="List" on=${layout === 'list'} close=${close} onClick=${() => onLayout('list')}/>
    <${MI} icon="board" label="Board" on=${layout === 'board'} close=${close} onClick=${() => onLayout('board')}/>
    ${sortKey ? html`<div class="msep"></div><div class="mlab">Sort by</div>${[['smart', 'Smart'], ['name', 'Name'], ['date', 'Date'], ['priority', 'Priority']].map(([k, l]) => html`<${MI} key=${k} icon="list" label=${l} on=${sortOf(sortKey) === k} close=${close} onClick=${() => setSettings({ sorts: { [sortKey]: k } })}/>`)}` : null}
    ${doneKey ? html`<div class="msep"></div><${MI} icon="done" label="Closed tasks" on=${!!(S.settings.showDone || {})[doneKey]} close=${close} onClick=${() => setSettings({ showDone: { [doneKey]: !(S.settings.showDone || {})[doneKey] } })}/>` : null}
  </div>`, { align: 'right' });
  return html`<button class="tbtn" onClick=${open}><${Ic} n="sliders" s=${20}/><span class="only-d">Display${n ? ': ' + n : ''}</span></button>`;
}
const Head = ({ title, sub, children }) => html`<div class="vh"><h1>${title}</h1>${sub != null ? html`<div class="sub">${sub}</div>` : null}${children}</div>`;
const countSub = n => html`<${Ic} n="done" s=${16}/><span>${n} ${n === 1 ? 'task' : 'tasks'}</span>`;
const SecHead = ({ title, n, right, shutKey }) => html`<div class="sec-h">
  ${shutKey ? html`<button class=${cx('ibtn tog only-d', SHUT.has(shutKey) && 'shut')} aria-label="Collapse section" onClick=${() => toggleShut(shutKey)}><${Ic} n="down" s=${16}/></button>` : null}
  <span>${title}</span>${n != null ? html`<span class="n">${n}</span>` : null}<span class="sp"></span>${right}</div>`;

/* ---- project / inbox ---- */
function sectionMenu(anchor, s) {
  UI.pop(anchor, close => html`<div class="menu">
    <${MI} icon="edit" label="Rename section" close=${close} onClick=${() => UI.form({ title: 'Rename section', ok: 'Save', initial: { name: s.name }, fields: [{ key: 'name', label: 'Name', required: true }], onOk: v => A.updateSection(s.id, v) })}/>
    <${MI} icon="trash" label="Delete section" danger close=${close} onClick=${() => UI.confirm({ title: 'Delete "' + s.name + '"?', text: 'Its tasks stay in the project, without a section.', ok: 'Delete', danger: true, onOk: () => A.deleteSection(s.id) })}/></div>`, { align: 'right' });
}
const addSection = pid => UI.form({ title: 'Add section', ok: 'Add', initial: { name: '' }, fields: [{ key: 'name', label: 'Name', required: true }], onOk: v => A.addSection(pid, v.name.trim()) });
function ProjectView({ pid, sideOpen, toggle }) {
  const p = projOf(pid), I = ix();
  if (!p) return html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle}/><div class="view"><${Empty} icon="nodate" title="This project no longer exists">Pick another one from the sidebar.<//></div>`;
  const all = (I.byProj.get(pid) || []).filter(isTop), showDone = !!(S.settings.showDone || {})[pid], layout = p.viewStyle === 'board' ? 'board' : 'list', phone = isPhone();
  const secs = sectionsOf(pid), groups = [{ s: null, key: pid + ':none' }, ...secs.map(s => ({ s, key: s.id }))];
  for (const g of groups) {
    const mine = all.filter(t => (t.sectionId && S.sections.has(t.sectionId) ? t.sectionId : null) === (g.s ? g.s.id : null));
    g.open = mine.filter(t => !t.checked); g.done = showDone ? mine.filter(t => t.checked).sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))) : [];
  }
  const nOpen = (I.byProj.get(pid) || []).filter(t => !t.checked && !isHeading(t)).length;
  const bar = html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle} right=${html`
    <${DisplayBtn} layout=${layout} onLayout=${v => A.updateProject(pid, { viewStyle: v })} doneKey=${pid}/>
    <button class="ibtn" aria-label="Project actions" onClick=${e => projectMenu(e.currentTarget, p)}><${Ic} n="more" s=${22}/></button>`}/>`;
  if (layout === 'board' && !phone) {
    return html`${bar}<div class="view"><${Head} title=${p.name}/>
      <div class="board">
        ${groups.filter(g => g.s || g.open.length || g.done.length || !secs.length).map(g => html`<${BoardCol} key=${g.key} title=${g.s ? g.s.name : '(No section)'} count=${g.open.length}
            extra=${g.s ? html`<button class="ibtn" style="width:26px;height:26px" aria-label="Section actions" onClick=${e => sectionMenu(e.currentTarget, g.s)}><${Ic} n="more" s=${18}/></button>` : null}
            onDropTask=${id => A.moveTask(id, { projectId: pid, sectionId: g.s ? g.s.id : null })}
            footer=${html`<${AddLine} defaults=${{ projectId: pid, sectionId: g.s ? g.s.id : null }}/>`}>
          ${g.open.map(t => html`<${TaskCard} key=${t.id} t=${t} showQ/>`)}${g.done.map(t => html`<${TaskCard} key=${t.id} t=${t}/>`)}<//>`)}
        <section class="bcol"><div class="bcol-h"><button class="addline" onClick=${() => addSection(pid)}><span class="plus"><${Ic} n="plus" s=${14}/></span>Add section</button></div></section>
      </div></div>`;
  }
  return html`${bar}<div class="view"><div class="col800">
    <${Head} title=${p.name} sub=${p.description ? p.description : null}/>
    ${groups.map(g => {
      if (!g.s && !g.open.length && !g.done.length && secs.length) return html`<${AddLine} key=${g.key} defaults=${{ projectId: pid, sectionId: null }}/>`;
      const shut = g.s && SHUT.has(g.key);
      return html`<div key=${g.key}>
        ${g.s ? html`<${SecHead} title=${g.s.name} n=${g.open.length} shutKey=${g.key} right=${html`<button class="ibtn" aria-label="Section actions" onClick=${e => sectionMenu(e.currentTarget, g.s)}><${Ic} n="more" s=${18}/></button>`}/>` : null}
        ${shut ? null : html`${g.open.map(t => html`<${TaskItem} key=${t.id} t=${t} nest sortable showQ showDone=${showDone}/>`)}
          <${AddLine} defaults=${{ projectId: pid, sectionId: g.s ? g.s.id : null }}/>
          ${g.done.map(t => html`<${TaskItem} key=${t.id} t=${t}/>`)}`}
      </div>`;
    })}
    ${!nOpen && !all.length ? html`<${Empty} icon="inbox" title=${pid === 'inbox' ? 'Your Inbox is empty' : 'No tasks here yet'}>Press <span class="kbd">Q</span> or use Add task. Type a date in the name, like "tomorrow 9am", and it is set for you.<//>` : null}
    <button class="addline" style="margin-top:14px" onClick=${() => addSection(pid)}><span class="plus"><${Ic} n="plus" s=${14}/></span>Add section</button>
  </div></div>`;
}

/* ---- today ---- */
function rescheduleAll(anchor, list) {
  UI.pop(anchor, c => html`<${Scheduler} due=${null} close=${c} onPick=${d => { if (d) list.forEach(t => A.updateTask(t.id, { due: { ...keepDue(t, d.date), time: d.time || null } })); }}/>`, { align: 'right' });
}
function TodayView({ sideOpen, toggle }) {
  const today = ix().today, st = S.settings, all = dueTasks(), over = all.filter(t => t.due.date < today).sort(sorter('today', dueSort)), now = all.filter(t => t.due.date === today).sort(sorter('today', timeSort));
  const layout = layoutOf('today'), board = layout === 'board' && !isPhone(), n = over.length + now.length;
  const resched = html`<button class="lnk" onClick=${e => rescheduleAll(e.currentTarget, over)}>Reschedule</button>`;
  const dueToday = id => { const t = S.tasks.get(id); if (t) A.updateTask(id, { due: keepDue(t, today) }); };
  const bar = html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle} right=${html`<${DisplayBtn} layout=${layout} sortKey="today" onLayout=${v => setSettings({ layouts: { today: v } })}/>`}/>`;
  if (board) return html`${bar}<div class="view"><${Head} title="Today" sub=${countSub(n)}/>
    <div class="board">
      ${over.length ? html`<${BoardCol} title="Overdue" count=${over.length} extra=${resched}>${over.map(t => html`<${TaskCard} key=${t.id} t=${t} showProj/>`)}<//>` : null}
      <${BoardCol} title=${fmtDay(today, st) + ' ‧ Today'} count=${now.length} onDropTask=${dueToday} footer=${html`<${AddLine} defaults=${{ due: { date: today, time: null, string: '', recurring: false } }}/>`}>
        ${now.map(t => html`<${TaskCard} key=${t.id} t=${t} showProj noDate/>`)}<//>
    </div></div>`;
  return html`${bar}<div class="view"><div class="col800">
    <${Head} title="Today" sub=${countSub(n)}/>
    ${over.length ? html`<${SecHead} title="Overdue" right=${resched} shutKey="today:over"/>${SHUT.has('today:over') ? null : over.map(t => html`<${TaskItem} key=${t.id} t=${t} showProj/>`)}` : null}
    <${SecHead} title=${dayHeader(today, st)}/>
    ${now.map(t => html`<${TaskItem} key=${t.id} t=${t} showProj noDate/>`)}
    <${AddLine} defaults=${{ due: { date: today, time: null, string: '', recurring: false } }}/>
    ${!n ? html`<${Empty} icon="sun" title="Nothing due today">Enjoy the open day, or pull something forward from the Matrix.<//>` : null}
  </div></div>`;
}

/* ---- upcoming ---- */
function UpcomingView({ sideOpen, toggle }) {
  const today = ix().today, st = S.settings, [start, setStart] = useState(today), all = dueTasks();
  const from = start < today ? today : start, days = []; for (let i = 0; i < 14; i++) days.push(addDays(from, i));
  const by = {}; for (const t of all) (by[t.due.date] || (by[t.due.date] = [])).push(t);
  const over = all.filter(t => t.due.date < today).sort(dueSort), end = days[days.length - 1];
  const later = Object.keys(by).filter(d => d > end).sort();
  const layout = layoutOf('upcoming'), board = layout === 'board' && !isPhone();
  const wkStart = addDays(from, -((fromYmd(from).getDay() + 6) % 7)), wk = []; for (let i = 0; i < 7; i++) wk.push(addDays(wkStart, i));
  const jump = d => { const el = document.getElementById('day-' + d); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const dueOn = d => id => { const t = S.tasks.get(id); if (t) A.updateTask(id, { due: keepDue(t, d) }); };
  const fd = fromYmd(from), mkDue = d => ({ due: { date: d, time: null, string: '', recurring: false } });
  const strip = html`<div class="wk"><div class="wk-top"><b>${MONL[fd.getMonth()]} ${fd.getFullYear()}</b><span class="sp"></span>
      <button class="ibtn" aria-label="Previous week" disabled=${from <= today} style=${from <= today ? { opacity: .35 } : null} onClick=${() => setStart(addDays(from, -7) < today ? today : addDays(from, -7))}><${Ic} n="left" s=${18}/></button>
      <button class="tbtn" onClick=${() => setStart(today)}>Today</button>
      <button class="ibtn" aria-label="Next week" onClick=${() => setStart(addDays(wkStart, 7))}><${Ic} n="right" s=${18}/></button></div>
    <div class="wk-days">${wk.map(d => html`<button class=${cx(d < today && 'past', d === today && 'tod')} onClick=${() => (d >= from && d <= end ? jump(d) : setStart(d < today ? today : d))}><span>${WD3[fromYmd(d).getDay()]}</span><b>${fromYmd(d).getDate()}</b></button>`)}</div></div>`;
  const bar = html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle} right=${html`<${DisplayBtn} layout=${layout} onLayout=${v => setSettings({ layouts: { upcoming: v } })}/>`}/>`;
  if (board) return html`${bar}<div class="view"><${Head} title="Upcoming"/>${strip}
    <div class="board" style="padding-top:8px">
      ${over.length && from === today ? html`<${BoardCol} title="Overdue" count=${over.length} extra=${html`<button class="lnk" onClick=${e => rescheduleAll(e.currentTarget, over)}>Reschedule</button>`}>${over.map(t => html`<${TaskCard} key=${t.id} t=${t} showProj/>`)}<//>` : null}
      ${days.map(d => html`<${BoardCol} key=${d} title=${dayHeader(d, st)} count=${(by[d] || []).length} onDropTask=${dueOn(d)} footer=${html`<${AddLine} defaults=${mkDue(d)}/>`}>
        ${(by[d] || []).sort(timeSort).map(t => html`<${TaskCard} key=${t.id} t=${t} showProj noDate/>`)}<//>`)}
    </div></div>`;
  return html`${bar}<div class="view"><div class="col800">
    <${Head} title="Upcoming"/>${strip}
    ${over.length && from === today ? html`<${SecHead} title="Overdue" shutKey="up:over" right=${html`<button class="lnk" onClick=${e => rescheduleAll(e.currentTarget, over)}>Reschedule</button>`}/>${SHUT.has('up:over') ? null : over.map(t => html`<${TaskItem} key=${t.id} t=${t} showProj/>`)}` : null}
    ${days.map(d => html`<div key=${d} id=${'day-' + d} style="scroll-margin-top:96px"><${SecHead} title=${dayHeader(d, st)}/>
      ${(by[d] || []).sort(timeSort).map(t => html`<${TaskItem} key=${t.id} t=${t} showProj noDate/>`)}<${AddLine} defaults=${mkDue(d)}/></div>`)}
    ${later.length ? html`<${SecHead} title="Later"/>${later.map(d => html`<div key=${d}><div class="mq-g" style="padding-left:0">${dayHeader(d, st)}</div>${by[d].sort(timeSort).map(t => html`<${TaskItem} key=${t.id} t=${t} showProj noDate/>`)}</div>`)}` : null}
  </div></div>`;
}

/* ---- filters and labels ---- */
function filterFn(query) {
  const src = String(query || ''), today = todayYmd(); let i = 0, bad = false;
  const ws = () => { while (/\s/.test(src[i] || '')) i++; };
  const wild = (pat, s) => new RegExp('^' + pat.trim().toLowerCase().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(String(s || '').toLowerCase());
  const atom = a => {
    a = a.trim().toLowerCase(); let m;
    if (!a) { bad = true; return () => false; }
    if (a === 'today') return t => !!t.due && t.due.date === today;
    if (a === 'tomorrow') return t => !!t.due && t.due.date === addDays(today, 1);
    if (a === 'overdue' || a === 'over due' || a === 'od') return t => !!t.due && t.due.date < today;
    if (a === 'no date' || a === 'no due date') return t => !t.due;
    if (a === '!no date') return t => !!t.due;
    if (a === 'recurring') return t => !!(t.due && t.due.recurring);
    if (a === 'no labels') return t => !(t.labels || []).length;
    if (a === 'view all' || a === 'all') return () => true;
    if (/^assigned (to|by):/.test(a)) return () => a.endsWith('others') ? false : a.startsWith('assigned to: me');
    if ((m = /^(?:next )?(\d+) days?$/.exec(a))) { const e = addDays(today, +m[1] - 1); return t => !!t.due && t.due.date >= today && t.due.date <= e; }
    if ((m = /^(?:p|priority )([1-4])$/.exec(a))) return t => (t.priority || 4) === +m[1];
    if ((m = /^##?(.+)$/.exec(a))) return t => wild(m[1], projName(t.projectId));
    if ((m = /^@(.+)$/.exec(a))) return t => (t.labels || []).some(l => wild(m[1], l));
    if ((m = /^\/(.+)$/.exec(a))) return t => !!t.sectionId && wild(m[1], (S.sections.get(t.sectionId) || {}).name);
    if ((m = /^search:\s*(.+)$/.exec(a))) return t => (t.content || '').toLowerCase().includes(m[1]);
    if ((m = /^(?:due|date) (before|after):\s*(.+)$/.exec(a))) { const v = DateNL.parse(m[2], dateOpts()); if (v && v.date) return t => !!t.due && (m[1] === 'before' ? t.due.date < v.date : t.due.date > v.date); }
    const v = DateNL.parse(a, dateOpts()); if (v && v.date) return t => !!t.due && t.due.date === v.date;
    bad = true; return () => false;
  };
  const factor = () => {
    ws();
    if (src[i] === '!') { i++; const f = factor(); return t => !f(t); }
    if (src[i] === '(') { i++; const f = expr(); ws(); if (src[i] === ')') i++; return f; }
    let j = i; while (j < src.length && !'&|)'.includes(src[j])) j++;
    const a = src.slice(i, j); i = j; return atom(a);
  };
  const term = () => { let f = factor(); ws(); while (src[i] === '&') { i++; const g = factor(), h0 = f; f = t => h0(t) && g(t); ws(); } return f; };
  function expr() { let f = term(); ws(); while (src[i] === '|' || src[i] === ',') { i++; const g = term(), h0 = f; f = t => h0(t) || g(t); ws(); } return f; }
  const f = expr();
  return bad ? null : f;
}
function FiltersLabelsView({ sideOpen, toggle }) {
  const filters = [...S.filters.values()].sort(byOrder), labels = labelList(), act = ix().active;
  const rowMenu = (a, items) => UI.pop(a, close => html`<div class="menu">${items.map(([ic, lb, fn, dg]) => html`<${MI} icon=${ic} label=${lb} danger=${dg} close=${close} onClick=${fn}/>`)}</div>`, { align: 'right' });
  return html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle}/><div class="view"><div class="col800">
    <${Head} title="Filters & Labels"/>
    <${SecHead} title="Filters" right=${html`<button class="ibtn" aria-label="Add filter" onClick=${() => UI.form(filterForm(null))}><${Ic} n="plus" s=${18}/></button>`}/>
    ${filters.map(f => { const fn = filterFn(f.query); return html`<div class="list-row" key=${f.id}><button class="list-row" style="border:0;flex:1;min-width:0" onClick=${() => go('filter', f.id)}><${Ic} n="drop" s=${20}/><span class="tx">${f.name}</span><span class="ct">${fn ? act.filter(t => !isHeading(t) && fn(t)).length : ''}</span></button>
      <button class="ibtn" aria-label="Filter actions" onClick=${e => rowMenu(e.currentTarget, [['edit', 'Edit filter', () => UI.form(filterForm(f))], [f.isFavorite ? 'starf' : 'star', f.isFavorite ? 'Remove from favorites' : 'Add to favorites', () => patch('filters', f.id, { isFavorite: !f.isFavorite })], ['trash', 'Delete filter', () => del('filters', f.id), true]])}><${Ic} n="more" s=${18}/></button></div>`; })}
    ${filters.length ? null : html`<div class="showdone">Filters are saved searches, such as (today | overdue) & p1.</div>`}
    <${SecHead} title="Labels" right=${html`<button class="ibtn" aria-label="Add label" onClick=${() => UI.form(labelForm(null))}><${Ic} n="plus" s=${18}/></button>`}/>
    ${labels.map(l => html`<div class="list-row" key=${l.id}><button class="list-row" style="border:0;flex:1;min-width:0" onClick=${() => go('label', l.id)}><span style=${{ color: colorOf(l.color), display: 'inline-grid' }}><${Ic} n="tag" s=${20}/></span><span class="tx">${l.name}</span><span class="ct">${act.filter(t => (t.labels || []).includes(l.name)).length || ''}</span></button>
      <button class="ibtn" aria-label="Label actions" onClick=${e => rowMenu(e.currentTarget, [['edit', 'Edit label', () => UI.form(labelForm(l))], [l.isFavorite ? 'starf' : 'star', l.isFavorite ? 'Remove from favorites' : 'Add to favorites', () => A.updateLabel(l.id, { isFavorite: !l.isFavorite })], ['trash', 'Delete label', () => UI.confirm({ title: 'Delete "' + l.name + '"?', text: 'The label is removed from its tasks. The tasks stay.', ok: 'Delete', danger: true, onOk: () => A.deleteLabel(l.id) }), true]])}><${Ic} n="more" s=${18}/></button></div>`)}
    ${labels.length ? null : html`<div class="showdone">Type @name while adding a task to create a label.</div>`}
  </div></div>`;
}
function TaskListView({ title, tasks, note, defaults, sideOpen, toggle }) {
  const list = tasks.slice().sort((a, b) => (a.due && b.due ? dueSort(a, b) : a.due ? -1 : b.due ? 1 : prioSort(a, b)));
  return html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle}/><div class="view"><div class="col800">
    <${Head} title=${title} sub=${note || countSub(list.length)}/>
    ${list.map(t => html`<${TaskItem} key=${t.id} t=${t} showProj showQ/>`)}
    ${defaults ? html`<${AddLine} defaults=${defaults}/>` : null}
    ${list.length ? null : html`<${Empty} icon="filters" title="No tasks match">Nothing fits this view right now.<//>`}
  </div></div>`;
}

/* ---- closed: every task that left the list, as done or as not needed (the address stays #completed) ---- */
function ClosedView({ sideOpen, toggle }) {
  const st = S.settings, [f, setF0] = useState(() => { const v = ls.get('closedf', 'all'); return v === 'done' || v === 'notneeded' ? v : 'all'; }), setF = v => { setF0(v); ls.set('closedf', v); };
  const all = [...S.tasks.values()].filter(t => t.checked), nDone = all.filter(t => closedAs(t) === 'done').length, nNn = all.length - nDone;
  const list = all.filter(t => f === 'all' || closedAs(t) === f).sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || ''))), shown = list.slice(0, 300), by = [];
  for (const t of shown) { const d = t.completedAt ? ymd(new Date(t.completedAt)) : 'Earlier'; if (!by.length || by[by.length - 1].d !== d) by.push({ d, list: [] }); by[by.length - 1].list.push(t); }
  return html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle}/><div class="view"><div class="col800">
    <${Head} title="Closed" sub=${html`<${Ic} n="done" s=${16}/><span>${nDone} done · ${nNn} not needed</span>`}/>
    <div class="seg closed-f" role="group" aria-label="Which closed tasks to show">
      ${[['all', 'All', all.length], ['done', 'Done', nDone], ['notneeded', 'Not needed', nNn]].map(([k, l, n]) => html`<button key=${k} class=${cx(f === k && 'on')} aria-pressed=${f === k ? 'true' : 'false'} onClick=${() => setF(k)}><span>${l}</span><span class="n">${n}</span></button>`)}</div>
    ${by.map(g => html`<div key=${g.d}><${SecHead} title=${g.d === 'Earlier' ? 'Earlier' : dayHeader(g.d, st)} n=${g.list.length}/>${g.list.map(t => html`<${TaskItem} key=${t.id} t=${t} showProj/>`)}</div>`)}
    ${list.length > shown.length ? html`<div class="showdone">Showing the newest ${shown.length} of ${list.length}.</div>` : null}
    ${list.length ? null : html`<${Empty} icon=${f === 'notneeded' ? 'notneeded' : 'done'} title=${f === 'notneeded' ? 'Nothing was closed as not needed' : f === 'done' ? 'Nothing done yet' : 'Nothing closed yet'}>Every task that leaves the list is kept here, as done or as not needed, so it is always clear why it is gone.<//>`}
  </div></div>`;
}

/* ---- matrix ---- */
// Wording of the 4-block picture: [what to do, when it applies]
const BLOCK = { 1: ['Do it immediately', 'urgent and important'], 2: ['Decide when you will do it', 'important, but not urgent'], 3: ['Delegate to somebody else', 'urgent, but not important'], 4: ['Do it later', 'not important, not urgent'] };
function MatrixTask({ r, no }) {
  const { t, e } = r, [going, go] = useComplete(t), di = dueInfo(t.due, S.settings), cat = CATS[e.cat][0], par = t.parentId && S.tasks.get(t.parentId);
  const dnd = isPhone() ? {} : {
    draggable: true,
    onDragStart: ev => { DRAG = { id: t.id }; ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', t.id); } catch (_) { /* ignore */ } ev.currentTarget.classList.add('dragging'); },
    onDragEnd: ev => { DRAG = null; ev.currentTarget.classList.remove('dragging'); },
  };
  return html`<div class=${cx('mt', going && 'going')} ...${dnd} title=${e.reason || null} onContextMenu=${taskCtx(t)} onClick=${() => UI.openTask(t.id)}>
    ${no ? html`<span class="no" aria-label=${'Do number ' + no}>${no}</span>` : null}
    <span class=${'pd p' + (t.priority || 4)} aria-hidden="true"></span>
    <${Chk} t=${t} onClick=${go}/>
    <div class="t-body">
      <div class="t-content">${mdInline(titleOf(t))}</div>
      <div class="t-meta">
        ${di ? html`<span class=${'m due ' + di.cls}><${Ic} n="cal" s=${12}/><span>${di.text}</span>${t.due.recurring ? html`<${Ic} n="repeat" s=${11}/>` : null}</span>` : null}
        ${cat ? html`<span class="tag">${cat}</span>` : null}
        ${e.mode === 'yes' && e.tier === 1 && e.cat !== 'money' && e.cat !== 'father' ? html`<span class="tag">Urgent by rule</span>` : null}
        ${e.start ? html`<span class="tag">Start now</span>` : null}${e.rule === 'buy' ? html`<span class="tag">Buy</span>` : null}
        ${e.by === 'user' ? html`<span class="tag lock" title="You placed this one. Claude will not move it."><${Ic} n="lock" s=${12}/></span>` : null}
        ${par ? html`<span class="m"><${Ic} n="sub" s=${12}/><span>${clip(par.content || '', 28)}</span></span>` : null}
        ${t.projectId && t.projectId !== 'inbox' ? html`<span class="m"><span>${projName(t.projectId)}</span></span>` : null}
      </div>
    </div>
    <button class="mv" aria-label="Move to another quadrant" onClick=${ev => { ev.stopPropagation(); openTaskMenu(ev.currentTarget, t); }}><${Ic} n="more" s=${18}/></button>
  </div>`;
}
// One quadrant. `block` = a square of the 4-block picture (also used enlarged), otherwise a section of the list.
function Quadrant({ q, rows, focus, onFocus, block }) {
  const [on, setOn] = useState(false), key = 'mq' + q, shut = !block && SHUT.has(key), win = S.settings.urgentDays == null ? 1 : S.settings.urgentDays;
  const urgentQ = q === 1 || q === 3, groups = [];
  if (urgentQ) { const names = { 0: 'Today and overdue', 1: 'Urgent by your rules', 2: win === 0 ? 'Time to start' : win === 1 ? 'Tomorrow, or time to start' : 'Within ' + win + ' days, or time to start' }; for (const r of rows) { const g = groups[groups.length - 1]; if (g && g.k === r.e.tier) g.list.push(r); else groups.push({ k: r.e.tier, name: names[r.e.tier], list: [r] }); } }
  else { const dated = rows.filter(r => r.e.n != null), rest = rows.filter(r => r.e.n == null); if (dated.length) groups.push({ k: 'd', name: rest.length ? 'Has a date' : null, list: dated }); if (rest.length) groups.push({ k: 'n', name: dated.length ? 'No date yet' : null, list: rest }); }
  let no = 0;
  const add = e => { e.stopPropagation(); UI.quickAdd({ quadrant: q }); }, name = block ? BLOCK[q][0] : QUAD[q].name;
  const zoom = e => { if (e) e.stopPropagation(); onFocus(focus ? 0 : q); };
  return html`<section class=${cx('mq q' + q, on && 'dropon', shut && 'shut')} aria-label=${name + ', ' + rows.length + (rows.length === 1 ? ' task' : ' tasks')}
    onDragOver=${e => { if (DRAG) { e.preventDefault(); if (!on) setOn(true); } }} onDragLeave=${e => { if (!e.currentTarget.contains(e.relatedTarget)) setOn(false); }}
    onDrop=${e => { e.preventDefault(); setOn(false); const d = DRAG; DRAG = null; if (d) setQuadrant(d.id, q); }}>
    ${block ? html`<div class="mq-h bh" onClick=${zoom} title=${focus ? 'Back to all four blocks' : 'Enlarge this block'}>
        <span class="cap"><span class="ds">${BLOCK[q][1]}</span><span class="nm">${BLOCK[q][0]}</span></span><span class="sp"></span><span class="n">${rows.length}</span>
        <button class="ibtn add" aria-label=${'Add a task to ' + name} onClick=${add}><${Ic} n="plus" s=${18}/></button>
        <button class="ibtn zm" aria-label=${focus ? 'Back to all four blocks' : 'Enlarge ' + name} onClick=${zoom}><${Ic} n=${focus ? 'shrink' : 'expand'} s=${18}/></button></div>`
      : html`<div class="mq-h" onClick=${() => toggleShut(key)}>
        <span class="nm"><${Ic} n=${QUAD[q].icon} s=${18}/>${QUAD[q].name}</span><span class="ds">${QUAD[q].desc}</span><span class="sp"></span><span class="n">${rows.length}</span>
        <button class="ibtn" aria-label=${'Add a task to ' + name} onClick=${add}><${Ic} n="plus" s=${18}/></button>
        <span class="fold"><${Ic} n="down" s=${18}/></span></div>`}
    <div class="mq-l">
      ${groups.map(g => html`${g.name ? html`<div class="mq-g" key=${'g' + g.k}>${g.name}</div>` : null}${g.list.map(r => html`<${MatrixTask} key=${r.t.id} r=${r} no=${q === 1 ? ++no : 0}/>`)}`)}
      ${rows.length ? null : html`<div class="mq-e">${q === 1 ? (block ? 'Nothing urgent and important right now.' : 'Nothing urgent and important. Pull one from Schedule it.') : QUAD[q].hint}</div>`}
    </div></section>`;
}
function MatrixView({ sideOpen, toggle }) {
  const I = ix(), today = I.today, [hide, setHide] = useState(() => new Set(ls.get('mxhide', []))), [busy, setBusy] = useState(null), [focus, setFocus] = useState(0);
  const [mode, setMode0] = useState(() => (ls.get('mxmode', 'blocks') === 'list' ? 'list' : 'blocks')), blocks = mode === 'blocks';
  const setMode = m => { setMode0(m); ls.set('mxmode', m); setFocus(0); };
  const [all, setAll0] = useState(() => !!ls.get('mxall', false)), setAll = v => { setAll0(v); ls.set('mxall', v); };
  const places = I.active.map(t => [t, matrixPlace(t, today)]).filter(p => p[1]);
  const nLater = places.filter(p => p[1] === 'later').length, nNo = places.filter(p => p[1] === 'nodate').length, hd = S.settings.matrixDays == null ? 14 : S.settings.matrixDays;
  const base = places.filter(p => all || p[1] === 'in').map(p => p[0]), projIds = [...new Set(base.map(t => t.projectId || 'inbox'))];
  const rows = base.filter(t => !hide.has(t.projectId || 'inbox')).map(t => ({ t, e: eisOf(t, today) })), Q = { 1: [], 2: [], 3: [], 4: [] };
  rows.forEach(r => Q[r.e.q].push(r)); [1, 2, 3, 4].forEach(k => Q[k].sort(eisCmp));
  const loose = rows.filter(r => !r.e.sorted).length, first = Q[1][0] || Q[2][0];
  const flip = pid => { const nx = new Set(hide); if (nx.has(pid)) nx.delete(pid); else nx.add(pid); setHide(nx); ls.set('mxhide', [...nx]); };
  const sortAll = () => {
    if (busy) return; setBusy('Asking Claude…');
    classifyTasks(base.map(t => t.id), { onProgress: (a, b) => setBusy(a + ' of ' + b) })
      .then(n => UI.toast('Claude sorted ' + n + ' tasks by your rules.'), e => UI.toast(sampleError(e))).then(() => setBusy(null));
  };
  const quad = (q, block) => html`<${Quadrant} key=${q} q=${q} rows=${Q[q]} block=${block} focus=${focus === q} onFocus=${setFocus}/>`;
  return html`<${Topbar} sideOpen=${sideOpen} toggle=${toggle} right=${html`
      ${S.caps.sample ? html`<button class="tbtn" onClick=${sortAll} disabled=${!!busy}>${busy ? html`<span class="spin"></span><span>${busy}</span>` : html`<${Ic} n="spark" s=${20}/><span>Sort with Claude</span>`}</button>` : null}
      <button class="tbtn" onClick=${() => UI.settings('rules')}><${Ic} n="sliders" s=${20}/><span class="only-d">Rules</span></button>`}/>
    <div class=${cx('view full', blocks && 'fit')}><div class=${cx('mx-wrap', blocks ? 'blk' : 'lst')}>
      <div class="mx-bar"><h1>Matrix</h1>
        <div class="seg" role="group" aria-label="Matrix layout">
          <button class=${cx(blocks && 'on')} aria-pressed=${blocks ? 'true' : 'false'} onClick=${() => setMode('blocks')}><${Ic} n="matrix" s=${16}/><span>4 blocks</span></button>
          <button class=${cx(!blocks && 'on')} aria-pressed=${blocks ? 'false' : 'true'} onClick=${() => setMode('list')}><${Ic} n="list" s=${16}/><span>List</span></button></div>
        <div class="chips">${projIds.length > 1 ? html`<span class="lb">Showing</span>` : null}${projIds.length > 1 ? projIds.map(pid => html`<button key=${pid} class=${cx('chip', !hide.has(pid) && 'on')} aria-pressed=${!hide.has(pid) ? 'true' : 'false'} onClick=${() => flip(pid)}>${projName(pid)}</button>`) : null}</div>
      </div>
      ${nLater + nNo ? html`<div class="mx-hidden">${all ? html`<span>Showing everything, also ${nLater} later than ${hd === 14 ? '2 weeks' : hd + ' days'} and ${nNo} without a date.</span><button onClick=${() => setAll(false)}>Hide them</button>`
        : html`<span>${[nLater ? nLater + ' later than ' + (hd === 14 ? '2 weeks' : hd + ' days') : '', nNo ? nNo + ' without a date' : ''].filter(Boolean).join(' · ')} not shown.</span><button onClick=${() => setAll(true)}>Show them</button>`}</div>` : null}
      ${first ? html`<div class="first"><span class="lb">${Q[1][0] ? 'Do this first' : 'Nothing urgent. Next best'}</span>
        <span class="tt" onClick=${() => UI.openTask(first.t.id)}>${titleOf(first.t)}</span>
        ${Q[1].length > 1 ? html`<span class="then">Then: ${Q[1].slice(1, 3).map(r => clip(titleOf(r.t), 38)).join(' ‧ ')}</span>` : null}</div>` : null}
      ${loose && S.caps.sample && !busy ? html`<div class="banner"><span><b>${loose} ${loose === 1 ? 'task is' : 'tasks are'} placed by keyword rules only.</b> Claude can read them against your rules.</span><span class="sp"></span><button class="btn sec" onClick=${sortAll}>Sort with Claude</button></div>` : null}
      ${!blocks ? html`<div class="mx list">${[1, 2, 3, 4].map(q => quad(q, false))}</div>`
        : focus ? html`<div class="mx one">${quad(focus, true)}</div>`
        : html`<div class="bx" role="group" aria-label="Importance from bottom to top, urgency from left to right">
            <div class="bx-y" aria-hidden="true"><span>Important</span></div>
            ${quad(2, true)}${quad(1, true)}${quad(4, true)}${quad(3, true)}
            <div class="bx-x" aria-hidden="true"><span>Urgent</span></div>
          </div>`}
    </div></div>`;
}

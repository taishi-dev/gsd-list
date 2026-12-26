/* ===== Task detail ===== */
function TaskDetail({ id, close }) {
  const t = S.tasks.get(id), st = S.settings, today = todayYmd();
  const [edit, setEdit] = useState(null), [ti, setTi] = useState(''), [de, setDe] = useState(''), [cm, setCm] = useState(''), [hist, setHist] = useState(false);
  const tRef = useRef(null), dRef = useRef(null), cRef = useRef(null);
  const grow = el => { if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } };
  useLayoutEffect(() => { grow(tRef.current); grow(dRef.current); grow(cRef.current); });
  useLayoutEffect(() => { if (edit) { const el = edit === 'desc' ? dRef.current : tRef.current; if (el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch (e) { /* ignore */ } } } }, [edit]);
  useEffect(() => { if (!t) close(); }, [!t]);
  if (!t) return null;
  const p = projOf(t.projectId), sec = t.sectionId && S.sections.get(t.sectionId), par = t.parentId && S.tasks.get(t.parentId), kids = kidsOf(id), head = isHeading(t);
  const e = eisOf(t, today), di = dueInfo(t.due, st), win = st.urgentDays == null ? 1 : st.urgentDays;
  const startEdit = which => { setTi(t.content || ''); setDe(t.description || ''); setEdit(which); };
  const save = () => {
    if (!edit) return; const c = ti.trim() || t.content, d = de.trim();
    if (c !== t.content || d !== (t.description || '')) { A.updateTask(id, { content: c, description: d }); queueClassify(id); }
    setEdit(null);
  };
  const shut = () => { save(); close(); };
  const keys = ev => { if (ev.isComposing || ev.keyCode === 229) return; if (ev.key === 'Escape') { ev.stopPropagation(); setEdit(null); } else if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey || ev.target === tRef.current)) { ev.preventDefault(); save(); } };
  const post = () => { if (cm.trim()) { A.addComment(id, cm); setCm(''); } };
  const why = e.by === 'user' ? 'You placed it here, so Claude leaves it alone.'
    : e.rule === 'buy' ? 'Something to buy or book: always urgent and important by your rules.'
    : e.rule === 'habit' ? 'A repeating habit: it sits in "Do it later" by your rules.'
    : (e.reason ? e.reason.replace(/\.$/, '') + '. ' : '') + (e.tier === 0 ? 'Urgent: due today or overdue.' : e.tier === 1 ? 'Urgent by your rules, whatever the date.' : e.tier === 2 && e.start ? 'Urgent: time to start, so the deadline does not surprise you (start date ' + fmtDay(e.start, st, true) + ').' : e.tier === 2 ? (win === 1 ? 'Urgent: due tomorrow.' : 'Urgent: due within ' + win + ' days.') : e.mode === 'no' ? 'Marked not time-critical.' : e.n != null ? 'Not urgent yet: due in ' + e.n + ' days.' : 'Not urgent: no date.');
  const [going, go2] = [false, e => { if (!kinGoing(t)) askClose(e, t); }];
  const stat = statusOf(t), tl = head ? [] : timelineOf(t), stale = head ? 0 : storyStale(t);
  const cAs = closedAs(t), cWhy = closedWhy(t);
  const statMenu = ev => UI.pop(ev.currentTarget, c => html`<div class="menu">
      ${t.checked ? closeItems(t, c) : html`${[[null, 'Automatic'], ['todo', STATUS.todo], ['doing', STATUS.doing], ['waiting', STATUS.waiting]].map(([k, l]) => html`<${MI} key=${l} label=${l} on=${(t.status || null) === k} close=${c} onClick=${() => A.updateTask(id, { status: k })}/>`)}
        <div class="msep"></div><div class="mlab">Close it as</div>${closeItems(t, c)}`}</div>`, { width: 250 });
  return html`<div class="scrim" onMouseDown=${ev => { if (ev.target === ev.currentTarget) shut(); }}>
    <div class="detail" role="dialog" aria-label="Task details" onClick=${onLinkClick}>
      <div class="dt-h">
        <div class="where">
          <button onClick=${() => { shut(); go(p && p.id !== 'inbox' ? 'project' : 'inbox', p && p.id !== 'inbox' ? p.id : undefined); }}><${ProjIcon} p=${p} s=${16}/><span>${p ? p.name : 'Inbox'}</span></button>
          ${sec ? html`<span>/</span><span>${sec.name}</span>` : null}
          ${par ? html`<span>/</span><button onClick=${() => { save(); UI.openTask(par.id); }}><${Ic} n="sub" s=${14}/><span>${clip(par.content || '', 40)}</span></button>` : null}
        </div>
        <button class="ibtn" aria-label="More actions" onClick=${ev => openTaskMenu(ev.currentTarget, t)}><${Ic} n="more" s=${22}/></button>
        <button class="ibtn" aria-label="Close" onClick=${shut}><${Ic} n="close" s=${22}/></button>
      </div>
      <div class="dt-b">
        <div class="dt-main">
          <div class="dt-top">
            ${head ? null : html`<${Chk} t=${t} onClick=${go2}/>`}
            <div style="flex:1;min-width:0">
              ${edit ? html`<div class="dt-edit">
                  <textarea ref=${tRef} id="dt-title" class="ti" rows="1" value=${ti} placeholder="Task name" aria-label="Task name" data-enter="send" onInput=${ev => setTi(ev.target.value)} onKeyDown=${keys}></textarea>
                  <textarea ref=${dRef} id="dt-desc" class="de" rows="2" value=${de} placeholder="Description" aria-label="Description" onInput=${ev => setDe(ev.target.value)} onKeyDown=${keys}></textarea>
                  <div class="row"><button class="btn sec" onClick=${() => setEdit(null)}>Cancel</button><button class="btn pri" onClick=${save}>Save</button></div></div>`
                : html`<div class="dt-title" style=${t.checked ? { textDecoration: 'line-through', color: 'var(--fg-3)' } : null} onClick=${ev => { if (!ev.target.closest('a')) startEdit('title'); }}>${mdInline(titleOf(t))}</div>
                  ${t.checked && !head ? html`<div class=${cx('dt-out', cAs === 'notneeded' && 'nn')}><${Ic} n=${cAs === 'notneeded' ? 'notneeded' : 'done'} s=${18}/>
                    <div><b>${STATUS[cAs]}</b>${t.completedAt ? ' · ' + fmtStamp(t.completedAt) : ''}${t.closedBy === 'claude' ? ' · closed by Claude' : ''}${cWhy ? html`<div class="why">${(cAs === 'notneeded' ? 'Why: ' : 'Result: ') + cWhy}</div>` : null}</div></div>` : null}
                  <div class=${cx('dt-descv', !t.description && 'ph')} onClick=${ev => { if (!ev.target.closest('a')) startEdit('desc'); }}>
                    ${t.description ? html`<${Md} text=${t.description}/>` : html`<span style="display:inline-flex;gap:6px;align-items:center"><${Ic} n="desc" s=${16}/>Description</span>`}</div>`}
            </div>
          </div>
          ${head ? null : html`<div class="dt-sec story">
            <h3>What happened and why<span class="sp"></span>${GSD ? html`<button class="lnk" onClick=${() => openInObsidian(t)} title="Open this task's note in your Obsidian vault"><${Ic} n="link" s=${14}/>Open in Obsidian</button>` : null}</h3>
            ${t.story && t.story.text ? html`<${Md} text=${t.story.text}/><div class="st-by">Summary by ${t.story.by === 'you' ? 'you' : 'Claude'}, ${fmtStamp(t.story.at)}${stale ? '. ' + stale + (stale === 1 ? ' newer entry' : ' newer entries') + ' in the full history' : ''}</div>`
              : html`<ul class="st-out">${outlineOf(t).map((x, i) => html`<li key=${i}>${x}</li>`)}</ul><div class="st-by">Automatic outline. Claude adds the reasons in the nightly review.</div>`}
            <button class="st-more" aria-expanded=${hist ? 'true' : 'false'} onClick=${() => setHist(!hist)}><${Ic} n="down" s=${14}/>${hist ? 'Hide the full history' : 'Show the full history (' + tl.length + ')'}</button>
            ${hist ? html`<ol class="tl">${tl.map((x, i) => html`<li key=${i}><span class="when">${fmtStamp(x.at)}</span>${WHO[x.by] ? html`<span class="who">${WHO[x.by]}</span>` : null}
              <div class="what">${x.note ? html`<${Md} text=${x.text}/>` : x.text}${x.link ? html` <a href=${x.link} target="_blank" rel="noopener noreferrer" data-ext="1">link</a>` : null}</div></li>`)}</ol>` : null}
          </div>`}
          <div class="dt-sec">
            ${kids.length ? html`<h3>Sub-tasks <span class="n">${kids.filter(k => k.checked).length}/${kids.length}</span></h3>` : null}
            ${kids.map(k => html`<${TaskItem} key=${k.id} t=${k} nest sortable showDone/>`)}
            <${AddLine} label="Add sub-task" defaults=${{ parentId: id, projectId: t.projectId || 'inbox', sectionId: t.sectionId || null }}/>
          </div>
          <div class="dt-sec">
            <h3>Comments <span class="n">${(t.comments || []).length || ''}</span></h3>
            ${(t.comments || []).map(c => html`<div class="cm" key=${c.id}>
              <span class="av">${((st.displayName || 'G')[0] || 'G').toUpperCase()}</span>
              <div class="bd"><div class="hd"><b>${st.displayName || 'You'}</b><span>${fmtStamp(c.postedAt)}</span><span class="sp"></span>
                  <button class="ibtn del" style="width:24px;height:24px" aria-label="Delete comment" onClick=${() => UI.confirm({ title: 'Delete this comment?', text: 'It cannot be brought back.', ok: 'Delete', danger: true, onOk: () => A.deleteComment(id, c.id) })}><${Ic} n="trash" s=${16}/></button></div>
                <${Md} text=${c.content}/>
                ${c.attachment && c.attachment.url ? html`<a class="att" href=${c.attachment.url} target="_blank" rel="noopener noreferrer"><${Ic} n="link" s=${14}/><span>${c.attachment.title || c.attachment.url}</span></a>` : null}
              </div></div>`)}
            <div class="cm-new"><textarea ref=${cRef} id="dt-comment" rows="1" value=${cm} placeholder="Comment" aria-label="Write a comment" onInput=${ev => setCm(ev.target.value)}
                onKeyDown=${ev => { if (ev.isComposing || ev.keyCode === 229) return; if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); post(); } }}></textarea>
              ${cm.trim() ? html`<div class="row"><button class="btn sec" onClick=${() => setCm('')}>Cancel</button><button class="btn pri" onClick=${post}>Comment</button></div>` : null}</div>
          </div>
        </div>
        <div class="dt-side">
          <div class="sf"><div class="lb">Project</div>
            <button class="val" onClick=${ev => UI.pop(ev.currentTarget, c => html`<${ProjectPicker} value=${t} close=${c} onPick=${w => A.moveTask(id, w)}/>`)}><${ProjIcon} p=${p} s=${16}/><span class="tx">${(p ? p.name : 'Inbox') + (sec ? ' / ' + sec.name : '')}</span></button></div>
          <div class="sf"><div class="lb">Date</div>
            <button class="val" onClick=${ev => UI.pop(ev.currentTarget, c => html`<${Scheduler} due=${t.due} close=${c} onPick=${d => A.updateTask(id, { due: d })}/>`)}>
              <span class=${di ? 'due ' + di.cls : 'ph'} style="display:inline-grid"><${Ic} n="cal" s=${16}/></span>
              <span class=${cx('tx', di ? 'due ' + di.cls : 'ph')}>${di ? di.text + (t.due.recurring ? ' (' + t.due.string + ')' : '') : 'Add date'}</span>
              ${t.due ? html`<span class="x" role="button" aria-label="Remove date" onClick=${ev => { ev.stopPropagation(); A.updateTask(id, { due: null }); }}><${Ic} n="close" s=${14}/></span>` : null}</button></div>
          <div class="sf"><div class="lb">Deadline</div>
            <button class="val" onClick=${ev => UI.pop(ev.currentTarget, c => html`<${Scheduler} plain due=${t.deadline ? { date: t.deadline } : null} close=${c} onPick=${d => A.updateTask(id, { deadline: d ? d.date : null })}/>`)}>
              <span class=${t.deadline ? '' : 'ph'} style="display:inline-grid"><${Ic} n="target" s=${16}/></span><span class=${cx('tx', !t.deadline && 'ph')}>${t.deadline ? fmtDay(t.deadline, st, true) : 'Add deadline'}</span>
              ${t.deadline ? html`<span class="x" role="button" aria-label="Remove deadline" onClick=${ev => { ev.stopPropagation(); A.updateTask(id, { deadline: null }); }}><${Ic} n="close" s=${14}/></span>` : null}</button></div>
          <div class="sf"><div class="lb">Priority</div>
            <button class="val" onClick=${ev => UI.pop(ev.currentTarget, c => html`<${PriorityMenu} value=${t.priority} close=${c} onPick=${v => A.updateTask(id, { priority: v })}/>`)}><${Flag} p=${t.priority || 4} s=${16}/><span class="tx">P${t.priority || 4}</span></button></div>
          ${head ? null : html`<div class="sf"><div class="lb">Status</div>
            <button class="val" id="dt-status" onClick=${statMenu}><span class=${'stdot ' + stat}></span><span class="tx">${STATUS[stat]}${t.checked || t.status ? '' : ' (automatic)'}</span></button>
            ${cWhy ? html`<div class="qwhy">${(cAs === 'notneeded' ? 'Why: ' : 'Result: ') + cWhy}</div>` : null}</div>`}
          <div class="sf"><div class="lb">Labels<span class="sp"></span>
              <button class="ibtn" style="width:22px;height:22px" aria-label="Edit labels" onClick=${ev => UI.pop(ev.currentTarget, () => html`<${LabelPicker} value=${t.labels || []} onChange=${v => { A.ensureLabels(v); A.updateTask(id, { labels: v }); }}/>`, { align: 'right' })}><${Ic} n="plus" s=${16}/></button></div>
            ${(t.labels || []).length ? html`<div class="lchips">${t.labels.map(l => html`<span class="lchip" key=${l}>${l}<button class="x" aria-label=${'Remove label ' + l} onClick=${() => A.updateTask(id, { labels: t.labels.filter(x => x !== l) })}><${Ic} n="close" s=${12}/></button></span>`)}</div>` : null}</div>
          ${head ? null : html`<div class="sf"><div class="lb">Matrix</div>
            <div class="qgrid">${[1, 2, 3, 4].map(q => html`<button key=${q} class=${cx('qv q' + q, e.q === q && 'on')} aria-pressed=${e.q === q ? 'true' : 'false'} onClick=${() => setQuadrant(id, q)}>${QUAD[q].name}<br/><span style="font-weight:400;opacity:.85">${QUAD[q].desc}</span></button>`)}</div>
            <div class="qwhy">${why} ${e.by === 'user' ? html`<button onClick=${() => clearQuadrant(id)}>Let the rules decide</button>` : e.by === 'claude' ? '(Sorted by Claude.)' : '(Keyword rule, not yet read by Claude.)'}</div></div>`}
          <div class="sf" style="font-size:12px;color:var(--fg-2)">
            ${t.createdAt ? html`<div>Added ${fmtStamp(t.createdAt)}</div>` : null}
            ${t.checked && t.completedAt ? html`<div>${cAs === 'notneeded' ? 'Closed as not needed' : 'Done'} ${fmtStamp(t.completedAt)}${t.closedBy === 'claude' ? ', by Claude' : ''}</div>` : null}
            ${t.duration ? html`<div>Takes about ${fmtDur(t.duration)}</div>` : null}
            ${t.todoistId ? html`<div><a data-ext="1" href=${'https://app.todoist.com/app/task/' + t.todoistId} target="_blank" rel="noopener noreferrer" style="text-decoration:underline">Open the original in Todoist</a></div>` : null}
          </div>
        </div>
      </div>
    </div></div>`;
}

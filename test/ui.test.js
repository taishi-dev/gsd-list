// Runs the built page against an in-memory database filled with the made-up list from seed.js.
// node test/ui.test.js [desktop | phone | dark | close | closekeys | closewhere | closefit | closephone]   (no word: everything)
const { chromium, open, shot, nav, check, state, PAGE } = require('./harness');
const only = process.argv[2] || 'all';

(async () => {
  const browser = await chromium.launch();
  if (only === 'all' || only === 'desktop') {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1440, height: 900 } });
    await page.goto(PAGE + '#today'); await page.waitForSelector('.vh h1');
    await page.waitForTimeout(200); await shot(page, 'd-today-board');
    const counts = await page.evaluate(() => ({ cards: document.querySelectorAll('.card').length, cols: document.querySelectorAll('.bcol').length, sub: document.querySelector('.vh .sub').textContent, nav: [...document.querySelectorAll('.nav')].map(n => n.textContent.trim()).join(' | ') }));
    check('today board renders', counts.cards > 15 && counts.cols === 2, JSON.stringify(counts));
    await nav(page, 'inbox'); await shot(page, 'd-inbox');
    check('inbox rows', (await page.locator('.task').count()) > 90, String(await page.locator('.task').count()));
    await nav(page, 'upcoming'); await shot(page, 'd-upcoming');
    await nav(page, 'matrix'); await shot(page, 'd-matrix');
    const mq = await page.evaluate(() => [...document.querySelectorAll('.mq')].map(q => q.querySelector('.nm').textContent + ':' + q.querySelector('.n').textContent));
    check('matrix quadrants', mq.length === 4, mq.join(', '));
    console.log('     first:', await page.locator('.first').innerText().then(t => t.replace(/\n/g, ' | ')));
    console.log('     Q1 order:', (await page.locator('.mq.q1 .mt .t-content').allInnerTexts()).slice(0, 14).map((t, i) => (i + 1) + '. ' + t.slice(0, 44)).join('\n               '));
    // drag a Q4 task into Q1
    const src = page.locator('.mq.q4 .mt').first(), title = await src.locator('.t-content').innerText();
    await src.dragTo(page.locator('.mq.q1 .mq-h')); await page.waitForTimeout(200);
    const moved = await page.evaluate(t => { const x = [...window.__col('tasks').values()].find(v => v.content === t); return x && x.eis; }, title);
    check('drag to quadrant sets eis by user', !!moved && moved.by === 'user' && moved.important === true, JSON.stringify(moved));
    await nav(page, 'project-6hwqc3rjRRw8qFWR'); await shot(page, 'd-project');
    await nav(page, 'project-6gfqFFgrfj572M2p');
    check('headings have no checkbox', (await page.locator('.task.head').count()) === 8 && (await page.locator('.task.head .chk').count()) === 0);
    await nav(page, 'filters-labels'); await shot(page, 'd-filters');
    await nav(page, 'filter-2335522481');
    check('filter priority 1', (await page.locator('.task').count()) === 7, String(await page.locator('.task').count()));
    // quick add with natural language
    await nav(page, 'inbox');
    await page.keyboard.press('q'); await page.waitForSelector('.qa textarea');
    await page.keyboard.type('Email Linh about PIOP tomorrow 5pm p1 @Gmail');
    await page.waitForTimeout(100); await shot(page, 'd-quickadd');
    const marks = await page.locator('.qa .back mark').allInnerTexts();
    check('quick add highlights', marks.join('|') === 'tomorrow 5pm|p1|@Gmail', marks.join('|'));
    await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    const added = await page.evaluate(() => [...window.__col('tasks').values()].find(v => v.content === 'Email Linh about PIOP'));
    check('quick add saved fields', !!added && added.due.date === '2026-11-11' && added.due.time === '17:00' && added.priority === 1 && added.labels[0] === 'Gmail' && added.projectId === 'inbox', JSON.stringify(added && { due: added.due, p: added.priority, l: added.labels }));
    await page.waitForTimeout(2300);
    check('new task sorted by Claude (mock)', await page.evaluate(() => { const x = [...window.__col('tasks').values()].find(v => v.content === 'Email Linh about PIOP'); return x.eis && x.eis.by === 'claude'; }));
    // recurring + japanese
    await page.keyboard.press('q'); await page.waitForSelector('.qa textarea');
    await page.keyboard.type('ストレッチ 毎日 7時'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    const rec = await page.evaluate(() => [...window.__col('tasks').values()].find(v => v.content === 'ストレッチ'));
    check('japanese recurring add', !!rec && rec.due.recurring && rec.due.time === '07:00' && rec.due.date === '2026-11-10', JSON.stringify(rec && rec.due));
    // complete with undo, then complete a recurring task
    await nav(page, 'today');
    const first = page.locator('.card').first(), ft = await first.locator('.t-content').innerText();
    await first.locator('.chk').click(); await page.waitForSelector('.cc');
    check('the circle on a card asks first', (await page.locator('.cc .mi .tx').allInnerTexts()).join('|') === 'Done|Not needed' && await page.evaluate(t => [...window.__col('tasks').values()].some(v => v.content === t && !v.checked), ft));
    await page.locator('.cc .mi').first().click(); await page.waitForTimeout(450);
    check('complete marks checked, as done', await page.evaluate(t => [...window.__col('tasks').values()].some(v => v.content === t && v.checked && v.closedAs === 'done'), ft));
    await page.locator('.toast button', { hasText: 'Undo' }).click(); await page.waitForTimeout(150);
    check('undo restores', await page.evaluate(t => [...window.__col('tasks').values()].some(v => v.content === t && !v.checked && v.closedAs == null), ft));
    await page.evaluate(() => window.__yk.A.toggleTask([...window.__yk.S.tasks.values()].find(v => v.content === 'ストレッチ').id)); await page.waitForTimeout(100);
    check('recurring moves to tomorrow', await page.evaluate(() => { const x = [...window.__col('tasks').values()].find(v => v.content === 'ストレッチ'); return !x.checked && x.due.date === '2026-11-11'; }));
    // detail
    await page.locator('.card', { hasText: 'Answer Claude' }).first().click(); await page.waitForSelector('.detail');
    await page.waitForTimeout(150); await shot(page, 'd-detail');
    await page.locator('.dt-side .val').nth(1).click(); await page.waitForSelector('.sch'); await shot(page, 'd-scheduler');
    await page.locator('.sch input').fill('next fri 9am'); await page.waitForTimeout(80); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    check('scheduler typed date', await page.evaluate(() => { const x = [...window.__col('tasks').values()].find(v => v.content.startsWith('Answer Claude')); return x.due.date === '2026-11-20' && x.due.time === '09:00'; }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    check('detail closes on Esc', (await page.locator('.detail').count()) === 0);
    // search
    await page.keyboard.press('/'); await page.waitForSelector('.find input'); await page.keyboard.type('bloomberg'); await page.waitForTimeout(100); await shot(page, 'd-search');
    check('search finds', (await page.locator('.find-l .mi').count()) >= 1); await page.keyboard.press('Escape');
    // settings
    await page.evaluate(() => window.__yk && 0); await page.locator('.me').click(); await page.locator('.mi', { hasText: 'Matrix rules' }).click(); await page.waitForSelector('.set'); await page.waitForTimeout(100); await shot(page, 'd-settings');
    await page.keyboard.press('Escape');
    // list layout for today
    await page.evaluate(() => { location.hash = 'today'; }); await page.waitForTimeout(100);
    await page.locator('.tbtn', { hasText: 'Display' }).click(); await page.locator('.mi', { hasText: 'List' }).click(); await page.waitForTimeout(150); await shot(page, 'd-today-list');
    check('today list layout', (await page.locator('.task').count()) > 15);
    const w = await page.evaluate(() => window.__writes.length);
    console.log('     writes so far:', w);
    check('no page errors (desktop)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
  }
  if (only === 'all' || only === 'phone') {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.goto(PAGE + '#today'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200); await shot(page, 'p-today');
    const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    check('phone: no horizontal overflow (today)', over.sw <= over.cw, JSON.stringify(over));
    await nav(page, 'matrix'); await shot(page, 'p-matrix');
    const over2 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vw: document.querySelector('.view').scrollWidth, vc: document.querySelector('.view').clientWidth }));
    check('phone: no horizontal overflow (matrix)', over2.sw <= over2.cw && over2.vw <= over2.vc, JSON.stringify(over2));
    await page.locator('.tabs button', { hasText: 'Browse' }).click(); await page.waitForTimeout(300); await shot(page, 'p-drawer');
    await page.locator('.side .nav', { hasText: 'Inbox' }).click(); await page.waitForTimeout(300);
    await page.locator('.fab').click(); await page.waitForSelector('.qa textarea'); await page.keyboard.type('Buy charger fri'); await page.waitForTimeout(100); await shot(page, 'p-quickadd');
    await page.locator('.qa .pill').first().click(); await page.waitForSelector('.sch'); await page.waitForTimeout(150); await shot(page, 'p-scheduler');
    await page.locator('.popwrap').click({ position: { x: 10, y: 10 } }); await page.waitForTimeout(100);
    await page.locator('.qa .btn.sec').click(); await page.waitForTimeout(100);
    await page.locator('.task').nth(3).click(); await page.waitForSelector('.detail'); await page.waitForTimeout(150); await shot(page, 'p-detail');
    check('no page errors (phone)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
  }
  if (only === 'all' || only === 'dark') {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
    await page.goto(PAGE + '#matrix'); await page.waitForSelector('.mx-bar h1'); await page.waitForTimeout(200); await shot(page, 'k-matrix');
    await nav(page, 'today'); await shot(page, 'k-today');
    check('no page errors (dark)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
  }
  if (only === 'all' || only === 'close') {
    // ---- How a task leaves the list: as done, or as not needed (the reason is optional). It is never just gone.
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
    const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
    const hist = c => page.evaluate(x => { const k = window.__yk, t = [...k.S.tasks.values()].find(v => v.content === x); return k.timelineOf(t).map(e => e.by + ': ' + e.text); }, c);
    const ask = c => page.evaluate(x => { const k = window.__yk; k.UI.notNeeded([...k.S.tasks.values()].find(v => v.content === x).id); }, c).then(() => page.waitForSelector('.nn-dlg'));
    const row = c => page.locator('.task', { hasText: c }).first();
    const rclick = async c => { await row(c).click({ button: 'right', position: { x: 300, y: 12 } }); await page.waitForSelector('.pop .mi'); };
    const submit = async () => { await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(200); };
    const undo = async msg => { await page.locator('.toast', { hasText: msg }).last().locator('button', { hasText: 'Undo' }).click(); await page.waitForTimeout(150); };
    const brief = t => JSON.stringify(t && { checked: t.checked, as: t.closedAs, why: t.closedWhy, by: t.closedBy, at: t.completedAt, due: t.due && t.due.date });
    const size = () => page.evaluate(() => window.__yk.S.tasks.size);
    await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    let t, h;

    // the circle asks: Done and Not needed are offered at the same time, and nothing is saved before he picks
    const tapAt = async c => { await row(c).locator('.chk').scrollIntoViewIfNeeded(); const b = await row(c).locator('.chk').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.click(x, y); await page.waitForSelector('.cc'); await page.waitForTimeout(80); return [x, y]; };
    const card = xy => page.evaluate(([x, y]) => { const c = document.querySelector('.cc'); if (!c) return null; const f = c.querySelector('.mi').getBoundingClientRect(), i = c.querySelector('.mi .ic').getBoundingClientRect(), r = c.getBoundingClientRect(), q = k => (c.querySelector(k) || {}).textContent || '';
      return { name: q('.cc-t'), rows: [...c.querySelectorAll('.mi .tx')].map(e => e.textContent).join('|'), chips: [...c.querySelectorAll('.chip')].map(e => e.textContent).join('|'), label: q('.cc-lb'), note: q('.cc-note'),
        under: x >= f.left && x <= f.right && y >= f.top && y <= f.bottom, onCircle: Math.abs(i.left + i.width / 2 - x) <= 1, up: !!document.querySelector('.pop.up'), inside: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, focus: document.activeElement ? document.activeElement.textContent : '' }; }, xy);
    let xy = await tapAt('Return the library books'), cd = await card(xy);
    t = await T('Return the library books');
    check('one click on the circle saves nothing', !!t && !t.checked && t.closedAs == null && (await page.locator('.toast').count()) === 0, brief(t));
    check('it offers Done and Not needed together, with the ready reasons', !!cd && cd.name === 'Return the library books' && cd.rows === 'Done|Not needed' && cd.label === 'Not needed because' && cd.chips === 'Plan changed|Solved itself|Someone else did it|Too late|Duplicate|Other…' && cd.note === '', JSON.stringify(cd));
    check('"Done" lies on the circle, under the pointer, and has the focus', !!cd && cd.under && cd.onCircle && !cd.up && cd.inside && /^Done/.test(cd.focus), JSON.stringify(cd));
    await shot(page, 'nn-d-12-circle');
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    check('Esc closes the card and changes nothing', (await page.locator('.cc').count()) === 0 && !(await T('Return the library books')).checked);
    await tapAt('Return the library books'); await page.mouse.click(1000, 520); await page.waitForTimeout(100);
    check('a click outside closes the card and does nothing else', (await page.locator('.cc').count()) === 0 && (await page.locator('.detail').count()) === 0 && !(await T('Return the library books')).checked);
    xy = await tapAt('Return the library books'); await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(450);
    t = await T('Return the library books');
    check('a second click on the same spot closes the task as done, by you', !!t && t.checked && t.closedAs === 'done' && t.closedBy === 'you' && !!t.completedAt && t.closedWhy == null, brief(t));
    check('its message offers Undo only', (await page.locator('.toast').last().locator('button').allInnerTexts()).join('|') === 'Undo' && (await row('Return the library books').count()) === 0);
    await undo('1 task completed');
    t = await T('Return the library books'); check('undo reopens it', !!t && !t.checked && t.closedAs == null, brief(t));
    await tapAt('Return the library books'); await page.locator('.cc .chip', { hasText: 'Plan changed' }).click(); await page.waitForTimeout(450);
    t = await T('Return the library books');
    check('one click on a ready reason closes it as not needed, with that reason', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Plan changed' && t.closedBy === 'you', brief(t));
    h = await hist('Return the library books'); check('history: not needed, and why', h.includes('you: Not needed: Plan changed'), h.join(' | '));
    await undo('Closed as not needed');
    await tapAt('Return the library books'); await page.locator('.cc .mi', { hasText: 'Not needed' }).click(); await page.waitForTimeout(450);
    t = await T('Return the library books');
    check('the line "Not needed" closes it without a reason', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy == null, brief(t));
    await undo('Closed as not needed');
    await tapAt('Return the library books'); await page.locator('.cc .chip', { hasText: 'Other' }).click(); await page.waitForSelector('.nn-dlg');
    check('"Other…" opens the box for his own words; still nothing is saved', (await page.locator('.cc').count()) === 0 && !(await T('Return the library books')).checked);
    await page.locator('.nn-dlg .chip', { hasText: 'Plan changed' }).click(); await page.locator('#nn-why').fill('taking the train instead'); await submit();
    t = await T('Return the library books');
    check('a ready reason plus own words are saved as one line', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Plan changed: taking the train instead' && t.closedBy === 'you', brief(t));
    await undo('Closed as not needed');
    // the 240 ms in which the row fades: the choice is not saved over an outcome that arrived meanwhile (another device, a Claude session)
    await tapAt('Return the library books'); await page.locator('.cc .chip', { hasText: 'Plan changed' }).click();
    await page.evaluate(() => { const k = window.__yk; k.A.closeTask([...k.S.tasks.values()].find(v => v.content === 'Return the library books').id, 'done', 'Returned at the branch'); });
    await page.waitForTimeout(450); t = await T('Return the library books');
    check('a close that arrives while the row fades is not written over', !!t && t.checked && t.closedAs === 'done' && t.closedWhy === 'Returned at the branch', brief(t));
    await page.evaluate(() => { const k = window.__yk; k.A.reopenTask([...k.S.tasks.values()].find(v => v.content === 'Return the library books').id); }); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
    // the keyboard: Enter on the circle, then N, or Enter again for done
    const centre = async c => { const b = await row(c).locator('.chk').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await row('Return the library books').locator('.chk').focus(); xy = await centre('Return the library books'); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
    cd = await card(xy);
    check('Enter on the circle opens the card on it, with "Done" in focus', !!cd && cd.under && cd.onCircle && /^Done/.test(cd.focus) && cd.inside, JSON.stringify(cd));
    await page.keyboard.press('n'); await page.waitForTimeout(450);
    t = await T('Return the library books'); check('the key N means not needed', !!t && t.checked && t.closedAs === 'notneeded', brief(t));
    await undo('Closed as not needed');
    await row('Return the library books').locator('.chk').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80); await page.keyboard.press('Enter'); await page.waitForTimeout(450);
    t = await T('Return the library books'); check('Enter, Enter means done', !!t && t.checked && t.closedAs === 'done' && t.closedWhy == null, brief(t));
    // a task with open sub-tasks says so before he picks
    await tapAt('Move to the new apartment'); cd = await card([0, 0]);
    check('the card warns that open sub-tasks close too', !!cd && cd.note === 'Also closes its 2 open sub-tasks.', JSON.stringify(cd));
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);

    // the menu (right-click here, long press on a phone): not needed, no reason given
    await rclick('Buy a birthday card');
    check('right-click opens the task menu with both ways to close', (await page.locator('.pop .mlab').allInnerTexts()).includes('Close it as') && (await page.locator('.pop .mi .tx').allInnerTexts()).join('|').includes('Done|Not needed…|Delete') && (await page.locator('.detail').count()) === 0);
    await page.locator('.pop .mi', { hasText: 'Not needed' }).click(); await page.waitForSelector('.nn-dlg');
    check('the reason is marked optional, with five ready reasons', /Optional/.test(await page.locator('.nn-dlg .nn-lb').innerText()) && (await page.locator('.nn-dlg .chip').allInnerTexts()).join('|') === 'Plan changed|Solved itself|Someone else did it|Too late|Duplicate');
    await submit();
    t = await T('Buy a birthday card');
    check('not needed without a reason is accepted', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy == null && t.closedBy === 'you' && !!t.completedAt, brief(t));
    check('it left the Inbox list', (await row('Buy a birthday card').count()) === 0);
    h = await hist('Buy a birthday card'); check('history: "Not needed"', h.includes('you: Not needed'), h.join(' | '));
    await undo('Closed as not needed');
    t = await T('Buy a birthday card');
    check('undo reopens it and clears the outcome', !!t && !t.checked && t.closedAs == null && t.closedWhy == null && t.closedBy == null && t.completedAt == null && (await row('Buy a birthday card').count()) === 1, brief(t));
    await ask('Water the plants'); await page.locator('.nn-dlg .chip', { hasText: 'Too late' }).click(); await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    t = await T('Water the plants');
    check('Esc closes the box and changes nothing', (await page.locator('.nn-dlg').count()) === 0 && !!t && !t.checked && t.closedAs == null, brief(t));

    // a repeating task on the circle: done this time or skip this time; stopping for good is never one tap
    xy = await tapAt('Read the Bloomberg market wrap'); cd = await card(xy);
    check('the circle of a repeating task offers this time only', !!cd && cd.rows === 'Done this time|Skip this time|Say why, or stop for good…' && cd.chips === '' && cd.under, JSON.stringify(cd));
    await page.locator('.cc .mi', { hasText: 'Skip this time' }).click(); await page.waitForTimeout(200);
    t = await T('Read the Bloomberg market wrap');
    check('circle, skip: it stays open and moves to its next date', !!t && !t.checked && t.closedAs == null && t.due.date === '2026-11-11' && !t.lastCompletedAt, brief(t));
    await undo('Skipped this time');
    xy = await tapAt('Stretch for ten minutes'); await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(200);
    t = await T('Stretch for ten minutes');
    check('circle, second click: done this time, next date', !!t && !t.checked && t.due.date === '2026-11-11' && !!t.lastCompletedAt && /Completed\. Next: /.test(await page.locator('.toast').last().innerText()), brief(t));
    await undo('Completed. Next');
    t = await T('Stretch for ten minutes'); h = await hist('Stretch for ten minutes');
    check('undo of "done this time": the date and the time of the round before are as they were, and the history says so', !!t && !t.checked && t.due.date === '2026-11-10' && !t.lastCompletedAt && h[h.length - 1] === 'you: Undone: back to 10 Nov 2026', brief(t) + ' last=' + (t && t.lastCompletedAt) + ' | ' + h.join(' | '));
    xy = await tapAt('Stretch for ten minutes'); await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(200);
    await page.evaluate(() => { const k = window.__yk, x = [...k.S.tasks.values()].find(v => v.content === 'Stretch for ten minutes'); k.A.updateTask(x.id, { due: { ...x.due, date: '2026-11-20' } }); }); await page.waitForTimeout(100);
    await undo('Completed. Next');
    t = await T('Stretch for ten minutes');
    check('an Undo that no longer fits the task changes nothing', !!t && t.due.date === '2026-11-20' && !!t.lastCompletedAt, brief(t));
    await page.evaluate(() => { const k = window.__yk, x = [...k.S.tasks.values()].find(v => v.content === 'Stretch for ten minutes'); k.A.updateTask(x.id, { due: { ...x.due, date: '2026-11-10' }, lastCompletedAt: null }); }); await page.waitForTimeout(100);
    // the last time of a repeating task: it closes like any other task, the card says so, and "Skip this time" is not offered
    await page.evaluate(() => { window.__yk.A.addTask({ content: 'Water the balcony herbs', due: { date: '2026-11-10', time: null, string: 'every day until 2026-11-10', recurring: true } }); }); await page.waitForTimeout(150);
    xy = await tapAt('Water the balcony herbs'); cd = await card(xy);
    check('on its last date a repeating task gets the normal card, with a note', !!cd && cd.rows === 'Done|Not needed' && /^Plan changed\|/.test(cd.chips) && cd.note === 'Its last time: it does not repeat after this.' && cd.under, JSON.stringify(cd));
    await page.locator('.cc .chip', { hasText: 'Other' }).click(); await page.waitForSelector('.nn-dlg');
    check('and the box does not offer "Skip this time" then', (await page.locator('.nn-dlg .seg').count()) === 0 && (await page.locator('.nn-dlg button[type=submit]').innerText()) === 'Mark not needed');
    await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    await tapAt('Read the Bloomberg market wrap'); await page.locator('.cc .mi', { hasText: 'stop for good' }).click(); await page.waitForSelector('.nn-dlg');
    check('"Say why, or stop for good…" opens the box with both choices', (await page.locator('.nn-dlg .seg button').allInnerTexts()).join('|') === 'Skip this time|Stop for good');
    await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    // a repeating task: skip this time, or stop for good
    await ask('Read the Bloomberg market wrap');
    check('a repeating task offers "Skip this time" (chosen) and "Stop for good"', (await page.locator('.nn-dlg .seg button').allInnerTexts()).join('|') === 'Skip this time|Stop for good' && (await page.locator('.nn-dlg .seg button.on').innerText()) === 'Skip this time' && (await page.locator('.nn-dlg button[type=submit]').innerText()) === 'Skip this time');
    await page.locator('.nn-dlg .chip', { hasText: 'Too late' }).click(); await submit();
    t = await T('Read the Bloomberg market wrap');
    check('skip: it stays open and moves to its next date', !!t && !t.checked && t.closedAs == null && t.due.date === '2026-11-11' && t.due.recurring && !t.lastCompletedAt, brief(t));
    h = await hist('Read the Bloomberg market wrap'); check('skip: the history says why', h.some(x => /^you: Not needed this time: Too late\. Next: /.test(x)), h.join(' | '));
    await undo('Skipped this time');
    t = await T('Read the Bloomberg market wrap'); check('skip: undo moves the date back', !!t && t.due.date === '2026-11-10', brief(t));
    await ask('Stretch for ten minutes'); await page.locator('.nn-dlg .seg button', { hasText: 'Stop for good' }).click();
    check('stop for good: the button says what will happen', (await page.locator('.nn-dlg button[type=submit]').innerText()) === 'Mark not needed' && /stops repeating/.test(await page.locator('.nn-dlg .nn-note').innerText()));
    await page.locator('#nn-why').fill('  doing a yoga class instead  '); await submit();
    t = await T('Stretch for ten minutes');
    check('stop for good: closed as not needed, own words trimmed', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'doing a yoga class instead', brief(t));

    // sub-tasks leave with their parent
    const fam = () => page.evaluate(() => ['Move to the new apartment', 'Book the moving van', 'Pack the kitchen boxes', 'Change the address at the bank'].map(c => { const x = [...window.__yk.S.tasks.values()].find(v => v.content === c); return [x.checked, x.closedAs || '', x.closedWhy || ''].join('/'); }).join(' | '));
    const moveId = (await T('Move to the new apartment')).id, why = 'Plan changed: staying one more year';
    await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
    xy = await tapAt('Move to the new apartment'); await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(450);
    check('card, "Done" on a parent: its open sub-tasks are done with it, the one done before keeps its own closing', (await fam()) === 'true/done/ | true/done/ | true/done/ | true/done/' && /3 tasks completed/.test(await page.locator('.toast').last().innerText()), await fam());
    await undo('3 tasks completed');
    check('its undo opens exactly those three again', (await fam()) === 'false// | false// | false// | true/done/', await fam());
    // an older Undo must not write over a newer state: one sub-task is closed again, a minute later, before the first Undo is used
    xy = await tapAt('Move to the new apartment'); await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(450);
    await page.evaluate(() => { window.__YK_NOW__ = '2026-11-10T18:31:00+09:00'; const k = window.__yk, id = [...k.S.tasks.values()].find(v => v.content === 'Book the moving van').id; k.A.reopenTask(id, true); k.A.closeTask(id, 'notneeded', 'Duplicate'); }); await page.waitForTimeout(150);
    check('a newer message about the same task replaces the older one', (await page.locator('.toast').allInnerTexts()).map(x => x.replace(/\s*\n\s*/g, ' / ')).join(' | ') === '3 tasks completed / Undo | Closed as not needed / Undo', (await page.locator('.toast').allInnerTexts()).join(' | ').replace(/\s*\n\s*/g, ' / '));
    await undo('3 tasks completed');
    check('an older Undo leaves alone the task that was closed again after it', (await fam()) === 'false// | true/notneeded/Duplicate | false// | true/done/', await fam());
    await page.evaluate(() => { const k = window.__yk; k.A.reopenTask([...k.S.tasks.values()].find(v => v.content === 'Book the moving van').id); window.__YK_NOW__ = '2026-11-10T18:30:00+09:00'; }); await page.waitForTimeout(100);
    await page.evaluate(([id, w]) => window.__yk.A.closeTask(id, 'notneeded', w), [moveId, why]); await page.waitForTimeout(150);
    check('open sub-tasks close the same way as the parent; one already done stays done', (await fam()) === ['true/notneeded/' + why, 'true/notneeded/' + why, 'true/notneeded/' + why, 'true/done/'].join(' | ') && /3 tasks closed as not needed/.test(await page.locator('.toast').last().innerText()), await fam());
    await page.evaluate(id => window.__yk.A.closeTask(id, 'done'), moveId); await page.waitForTimeout(150);
    check('changing the outcome of the parent takes the sub-tasks closed with it along', (await fam()) === 'true/done/ | true/done/ | true/done/ | true/done/', await fam());
    await undo('Changed to done');
    check('undo gives each of them its outcome and reason back', (await fam()) === ['true/notneeded/' + why, 'true/notneeded/' + why, 'true/notneeded/' + why, 'true/done/'].join(' | '), await fam());

    // the Closed list
    await nav(page, 'completed');
    const want = await page.evaluate(() => { const c = [...window.__yk.S.tasks.values()].filter(x => x.checked), nn = c.filter(x => x.closedAs === 'notneeded').length; return { all: c.length, done: c.length - nn, nn }; });
    const seen = () => page.evaluate(() => ({ title: document.querySelector('.vh h1').textContent, sub: document.querySelector('.vh .sub').textContent.trim(), seg: [...document.querySelectorAll('.closed-f button')].map(b => [...b.querySelectorAll('span')].map(x => x.textContent).join(' ')).join('|'),
      on: document.querySelector('.closed-f button.on span').textContent, rows: document.querySelectorAll('.task').length, nn: document.querySelectorAll('.task .chk.nn').length, side: [...document.querySelectorAll('.side .nav .tx')].map(n => n.textContent).includes('Closed') }));
    let v = await seen();
    check('Closed list: title, counts and the three filters', v.title === 'Closed' && v.side && v.sub === want.done + ' done · ' + want.nn + ' not needed' && v.seg === 'All ' + want.all + '|Done ' + want.done + '|Not needed ' + want.nn && want.done >= 6 && want.nn >= 5, JSON.stringify(v) + ' ' + JSON.stringify(want));
    check('Closed list: everything is shown, a cross marks the not-needed ones', v.on === 'All' && v.rows === want.all && v.nn === want.nn, JSON.stringify(v));
    const line = async c => (await row(c).innerText()).replace(/\s*\n\s*/g, ' / ');
    check('a not-needed row says why and who closed it', /Why: Plan changed: the visit was cancelled/.test(await line('Book the campus tour for visitors')) && /Not needed · .* · by Claude/.test(await line('Book the campus tour for visitors')), await line('Book the campus tour for visitors'));
    check('a done row says the result', /Result: Bought the used copy at the campus store/.test(await line('Buy the textbook')) && /Done · .* · by Claude/.test(await line('Buy the textbook')), await line('Buy the textbook'));
    check('a task closed before this format reads as done', /Done · /.test(await line('Old task from before the outcome was recorded')) && (await row('Old task from before the outcome was recorded').locator('.chk.nn').count()) === 0, await line('Old task from before the outcome was recorded'));
    await page.locator('.closed-f button', { hasText: 'Not needed' }).click(); await page.waitForTimeout(120); v = await seen();
    check('filter "Not needed" shows only those', v.on === 'Not needed' && v.rows === want.nn && v.nn === want.nn, JSON.stringify(v));
    await page.locator('.closed-f button', { hasText: 'Done' }).click(); await page.waitForTimeout(120); v = await seen();
    check('filter "Done" shows only those', v.on === 'Done' && v.rows === want.done && v.nn === 0, JSON.stringify(v));
    await page.locator('.closed-f button', { hasText: 'Not needed' }).click(); await nav(page, 'inbox'); await nav(page, 'completed'); v = await seen();
    check('the filter choice is remembered', v.on === 'Not needed' && v.rows === want.nn, JSON.stringify(v));
    h = await hist('Book the campus tour for visitors');
    check('history: a task Claude closed keeps one closing entry (Claude\'s own)', h.filter(x => /Not needed|Completed/.test(x)).join(' | ') === 'claude: Not needed: the visit was cancelled, so there is no tour to book.', h.join(' | '));
    h = await hist('Reply to the survey'); check('history: closed without a log entry still shows how it was closed', h.includes('you: Not needed: Too late'), h.join(' | '));
    h = await hist('Old task from before the outcome was recorded'); check('history: an old closed task shows "Completed"', h.includes('app: Completed'), h.join(' | '));

    // the task screen of a closed task
    await row('Book the campus tour for visitors').click(); await page.waitForSelector('.detail'); await page.waitForTimeout(120);
    const box = (await page.locator('.dt-out').innerText()).replace(/\s*\n\s*/g, ' / ');
    check('the task screen says how it left the list, by whom and why', /Not needed · .* · closed by Claude/.test(box) && /Why: Plan changed: the visit was cancelled/.test(box) && (await page.locator('#dt-status .tx').innerText()) === 'Not needed', box);
    const stat = async label => { await page.locator('#dt-status').click(); await page.waitForSelector('.pop .mi'); if (label) { await page.locator('.pop .mi').filter({ hasText: label }).click(); await page.waitForTimeout(150); } };
    await stat();
    check('a closed task can change its outcome or be reopened', (await page.locator('.pop .mi .tx').allInnerTexts()).join('|') === 'Done|Not needed: change the reason…|Reopen');
    await page.locator('.pop .mi', { hasText: 'change the reason' }).click(); await page.waitForSelector('.nn-dlg');
    check('editing the reason starts from the saved one', (await page.locator('.nn-dlg h2').innerText()) === 'Why it was not needed' && (await page.locator('.nn-dlg .chip.on').innerText()) === 'Plan changed' && (await page.locator('#nn-why').inputValue()) === 'the visit was cancelled' && (await page.locator('.nn-dlg button[type=submit]').innerText()) === 'Save');
    await page.locator('.nn-dlg .chip', { hasText: 'Solved itself' }).click(); await page.locator('#nn-why').fill('they came by themselves'); await submit();
    t = await T('Book the campus tour for visitors');
    check('the new reason is saved; the outcome and who closed it stay', !!t && t.closedAs === 'notneeded' && t.closedWhy === 'Solved itself: they came by themselves' && t.closedBy === 'claude', brief(t));
    h = await hist('Book the campus tour for visitors'); check('history: the changed reason', h.includes('you: Reason: Solved itself: they came by themselves'), h.join(' | '));
    await stat(/^\s*Done\s*$/);
    t = await T('Book the campus tour for visitors');
    check('changed to done: the old reason is dropped, and it was you who changed it', !!t && t.checked && t.closedAs === 'done' && t.closedWhy == null && t.closedBy === 'you', brief(t));
    check('the task screen follows', /^Done · /.test((await page.locator('.dt-out').innerText()).trim()) && (await page.locator('#dt-status .tx').innerText()) === 'Done');
    await stat('Reopen');
    t = await T('Book the campus tour for visitors');
    check('reopen clears the outcome', !!t && !t.checked && t.closedAs == null && t.closedWhy == null && t.closedBy == null && t.completedAt == null && (await page.locator('.dt-out').count()) === 0 && /Not started|Ongoing|Waiting/.test(await page.locator('#dt-status .tx').innerText()), brief(t));
    await stat();
    check('an open task has its statuses plus both ways to close', (await page.locator('.pop .mi .tx').allInnerTexts()).join('|') === 'Automatic|Not started|Ongoing|Waiting|Done|Not needed…');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    xy = await tapAt('Reply to the survey'); cd = await card(xy); t = await T('Reply to the survey'); const was0 = t;
    check('the cross of a not-needed task asks too: Reopen comes first, nothing is changed yet', !!cd && cd.rows === 'Reopen|Change to done|Change the reason…' && cd.chips === '' && cd.under && !!t && t.checked && t.closedAs === 'notneeded', JSON.stringify(cd));
    await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(200);
    t = await T('Reply to the survey');
    check('a second click on the same spot reopens it', !!t && !t.checked && t.closedAs == null && /Reopened/.test(await page.locator('.toast').last().innerText()), brief(t));
    await undo('Reopened');
    t = await T('Reply to the survey'); h = await hist('Reply to the survey');
    check('undo of a reopen gives the outcome, the reason, who closed it and when back, exactly', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Too late' && !!was0.completedAt && t.completedAt === was0.completedAt && (t.closedBy || null) === (was0.closedBy || null), brief(t) + ' was ' + brief(was0));
    check('history after that undo: "Reopened", then "Reopening undone", and no second closing line', h.slice(-2).join(' | ') === 'you: Reopened | you: Reopening undone' && h.filter(x => /Not needed|Completed/.test(x)).length === 1, h.join(' | '));
    await page.locator('.closed-f button', { hasText: 'All' }).click(); await page.waitForTimeout(120);
    xy = await tapAt('Buy the textbook'); cd = await card(xy);
    check('the check mark of a done task offers Reopen and the change', !!cd && cd.rows === 'Reopen|Change to not needed…' && cd.under, JSON.stringify(cd));
    await page.locator('.cc .mi', { hasText: 'Change to not needed' }).click(); await page.waitForSelector('.nn-dlg');
    check('the box says the task changes from done to not needed', /changes from done to not needed/.test(await page.locator('.nn-dlg p').first().innerText()));
    await page.locator('.nn-dlg .chip', { hasText: 'Duplicate' }).click(); await submit();
    t = await T('Buy the textbook');
    check('done becomes not needed, with the reason', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Duplicate' && t.closedBy === 'you', brief(t));
    h = await hist('Buy the textbook'); check('the history says the change in words', h.includes('you: Changed to not needed: Duplicate'), h.join(' | '));
    await undo('Changed to not needed');
    t = await T('Buy the textbook');
    check('undo puts it back to done, with its result and who closed it', !!t && t.checked && t.closedAs === 'done' && t.closedWhy === 'Bought the used copy at the campus store' && t.closedBy === 'claude', brief(t));
    const tb0 = t; await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
    await tapAt('Buy the textbook'); await page.keyboard.press('r'); await page.waitForTimeout(200);
    t = await T('Buy the textbook'); check('the key R reopens', !!t && !t.checked && t.closedAs == null && t.completedAt == null, brief(t));
    await undo('Reopened');
    t = await T('Buy the textbook'); h = await hist('Buy the textbook');
    check('undo of reopening a task that Claude closed: still closed by Claude, at the same time, with its result', !!t && t.checked && t.closedAs === 'done' && t.closedBy === 'claude' && t.completedAt === tb0.completedAt && t.closedWhy === tb0.closedWhy, brief(t));
    check('and the history does not say that you completed it', !h.some(x => /^you: Completed/.test(x)) && h[h.length - 1] === 'you: Reopening undone', h.join(' | '));
    // Reopen on a parent takes the sub-tasks along that were closed with it, says so first, and its Undo gives each of them back
    await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
    xy = await tapAt('Move to the new apartment'); cd = await card(xy);
    check('the card of a closed parent says that its sub-tasks reopen with it, and that a change of outcome takes them along', !!cd && cd.rows === 'Reopen|Change to done|Change the reason…' && cd.note === 'Also reopens the 2 sub-tasks closed with it.A change of outcome also changes them.' && cd.under, JSON.stringify(cd));
    await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(200);
    check('Reopen on a parent reopens the sub-tasks closed with it; the one closed earlier stays closed', (await fam()) === 'false// | false// | false// | true/done/' && /3 tasks reopened/.test(await page.locator('.toast').last().innerText()), await fam());
    await undo('3 tasks reopened');
    check('its undo gives each of them the outcome and the reason back', (await fam()) === ['true/notneeded/' + why, 'true/notneeded/' + why, 'true/notneeded/' + why, 'true/done/'].join(' | '), await fam());
    h = await hist('Book the moving van'); check('history of a sub-task: "Reopened", then "Reopening undone"', h.indexOf('you: Reopening undone') > 0 && h[h.indexOf('you: Reopening undone') - 1] === 'you: Reopened', h.join(' | '));

    // deleting is not closing: it asks first
    await nav(page, 'inbox'); const n0 = await size();
    await rclick('Clean the desk'); await page.locator('.pop .mi', { hasText: 'Delete' }).click(); await page.waitForSelector('.dlg[role=alertdialog]');
    const dl = (await page.locator('.dlg[role=alertdialog]').innerText()).replace(/\s*\n\s*/g, ' / ');
    check('Delete asks first and points to closing instead', /Delete this task\?/.test(dl) && /added by mistake/.test(dl) && /stays under Closed/.test(dl) && (await page.locator('.dlg[role=alertdialog] button').allInnerTexts()).join('|') === 'Cancel|Not needed…|Delete', dl);
    await page.locator('.dlg[role=alertdialog] button', { hasText: 'Cancel' }).click(); await page.waitForTimeout(100);
    check('Cancel keeps the task', (await size()) === n0 && !!(await T('Clean the desk')) && !(await T('Clean the desk')).checked);
    await rclick('Clean the desk'); await page.locator('.pop .mi', { hasText: 'Delete' }).click(); await page.locator('.dlg[role=alertdialog] button', { hasText: 'Not needed' }).click(); await page.waitForSelector('.nn-dlg');
    await page.locator('.nn-dlg .chip', { hasText: 'Duplicate' }).click(); await submit();
    t = await T('Clean the desk');
    check('"Not needed…" in that box closes the task instead of deleting it', (await size()) === n0 && !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Duplicate', brief(t));
    await rclick('Charge the camera batteries'); await page.locator('.pop .mi', { hasText: 'Delete' }).click(); await page.locator('.dlg[role=alertdialog] button', { hasText: /^Delete$/ }).click(); await page.waitForTimeout(150);
    check('Delete still deletes', (await size()) === n0 - 1 && !(await T('Charge the camera batteries')));
    await undo('Task deleted');
    check('and its undo brings the task back', (await size()) === n0 && !!(await T('Charge the camera batteries')));

    // the notes for Obsidian
    const notes = await page.evaluate(() => { const k = window.__yk, f = c => [...k.S.tasks.values()].find(x => x.content === c), files = k.vaultFiles();
      return { nn: k.noteOf(f('Clean the desk')), done: k.noteOf(f('Buy the textbook')), old: k.noteOf(f('Old task from before the outcome was recorded')), open: k.noteOf(f('Water the plants')), DONE: files['Tasks/DONE.md'], INDEX: files['INDEX.md'], OPEN: files['Tasks/INDEX.md'] }; });
    const head = n => n.split('\n---\n')[0];
    check('note of a not-needed task: status, outcome, reason, who', /\nstatus: "Not needed"\n/.test(notes.nn) && /\ntags: \[gsd-list, gsd-not-needed\]\n/.test(notes.nn) && /\nclosed: 2026-11-10\n/.test(notes.nn) && /\nclosed_as: notneeded\n/.test(notes.nn) && /\nclosed_why: "Duplicate"\n/.test(notes.nn) && /\nclosed_by: you\n/.test(notes.nn)
      && /\n\*\*Status:\*\* Not needed\. \*\*Why:\*\* Duplicate\. /.test(notes.nn) && /\nUp: \[Closed tasks\]\(DONE\.md\)\n/.test(notes.nn) && /- Closed as not needed on .*: Duplicate\./.test(notes.nn), notes.nn.slice(0, 700));
    check('note of a done task: the result and who closed it', /\nstatus: "Done"\n/.test(notes.done) && /\nclosed_as: done\n/.test(notes.done) && /\nclosed_why: "Bought the used copy at the campus store"\n/.test(notes.done) && /\nclosed_by: claude\n/.test(notes.done) && /\*\*Status:\*\* Done\. \*\*Result:\*\* Bought the used copy at the campus store\. /.test(notes.done) && /- Completed on .* by Claude: Bought the used copy at the campus store\./.test(notes.done), notes.done.slice(0, 700));
    check('note of a task closed before this format: done, no outcome fields', /\nstatus: "Done"\n/.test(notes.old) && /\nclosed: \d{4}-\d\d-\d\d\n/.test(notes.old) && !/closed_as|closed_why|closed_by/.test(notes.old), notes.old.slice(0, 500));
    check('note of an open task has no closing fields', !/\nclosed/.test(head(notes.open)) && /\nUp: \[Open tasks\]\(INDEX\.md\)\n/.test(notes.open), head(notes.open));
    const iNn = notes.DONE.indexOf('\n## Not needed ('), iDone = notes.DONE.indexOf('\n## Done (');
    check('the list of closed tasks in the vault has a Done part and a Not needed part', /\n# Closed tasks\n/.test(notes.DONE) && iDone > 0 && iNn > iDone && notes.DONE.indexOf('[Clean the desk]') > iNn && notes.DONE.indexOf('[Buy the textbook]') > iDone && notes.DONE.indexOf('[Buy the textbook]') < iNn
      && /\[Clean the desk\]\([^)]*\): not needed [^.]*\. Why: Duplicate\n/.test(notes.DONE) && /\[Buy the textbook\]\([^)]*\): done [^.]*, closed by Claude\. Result: Bought the used copy at the campus store\n/.test(notes.DONE) && /\d+ closed: \d+ done, \d+ not needed\./.test(notes.DONE), notes.DONE.slice(0, 1200));
    check('the index notes name the list "Closed tasks"', /\[Closed tasks\]\(Tasks\/DONE\.md\): everything that left the list, as done or as not needed/.test(notes.INDEX) && /Related: \[Closed tasks\]\(DONE\.md\)/.test(notes.OPEN) && !/Clean the desk/.test(notes.OPEN));

    // a copy of a closed task starts open
    const dupId = await page.evaluate(() => { const k = window.__yk; return k.A.duplicateTask([...k.S.tasks.values()].find(x => x.content === 'Buy the textbook').id); }); await page.waitForTimeout(120);
    const dup = await page.evaluate(id => JSON.parse(JSON.stringify(window.__yk.S.tasks.get(id) || null)), dupId);
    check('a copy of a closed task starts open, with no outcome', !!dup && !dup.checked && !('closedAs' in dup) && !('closedWhy' in dup) && !('closedBy' in dup) && !dup.completedAt, JSON.stringify(dup));
    await page.keyboard.press('/'); await page.waitForSelector('.find input'); await page.waitForTimeout(80);
    check('search offers "Go to Closed"', (await page.locator('.find-l .mi').allInnerTexts()).some(x => /Go to Closed/.test(x))); await page.keyboard.press('Escape');
    check('no page errors (closing)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
  }
  if (only === 'all' || only === 'closekeys') {
    // ---- The close card and the keyboard: a held key chooses nothing, the keys stay in the card, and the place in the list is kept.
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
    const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
    const brief = t => JSON.stringify(t && { checked: t.checked, as: t.closedAs, why: t.closedWhy, by: t.closedBy });
    const row = c => page.locator('.task', { hasText: c }).first();
    const undo = async msg => { await page.locator('.toast', { hasText: msg }).last().locator('button', { hasText: 'Undo' }).click(); await page.waitForTimeout(150); };
    // what is open, and where the keyboard is
    const st = () => page.evaluate(() => { const a = document.activeElement, cc = document.querySelector('.cc'), tx = a && a.querySelector ? a.querySelector('.tx') : null, cs = a && a !== document.body ? getComputedStyle(a) : null;
      return { cc: document.querySelectorAll('.cc').length, pops: document.querySelectorAll('.pop').length, find: document.querySelectorAll('.find').length, inCard: !!(cc && cc.contains(a)), up: !!document.querySelector('.pop.up'),
        on: !a || a === document.body ? 'BODY' : tx ? tx.textContent : a.classList.contains('chip') ? a.textContent : (a.getAttribute('aria-label') || a.id || a.tagName), ring: cs ? cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + a.matches(':focus-visible') : '' }; });
    const onChk = async c => { const k = row(c).locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.focus(); };
    const enter = async c => { await onChk(c); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80); };
    await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    const A1 = 'Return the library books', B1 = 'Draft the weekly review';
    let t, s;
    // a key that is held down repeats itself: the Enter that opened the card must not press "Done" as well
    await onChk(A1); await page.keyboard.down('Enter'); await page.waitForTimeout(500); await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.waitForTimeout(120); await page.keyboard.up('Enter'); await page.waitForTimeout(450);
    t = await T(A1); s = await st();
    check('Enter held down on the circle only opens the card: nothing is saved', !!t && !t.checked && s.cc === 1 && s.pops === 1 && s.on === 'Done' && (await page.locator('.toast').count()) === 0, brief(t) + ' ' + JSON.stringify(s));
    check('the line that has the keyboard is clearly marked', s.ring === 'solid 2px true', s.ring);
    await shot(page, 'nn-d-13-focus');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); s = await st();
    check('a reason that has the keyboard is marked too', s.on === 'Plan changed' && s.ring === 'solid 2px true', JSON.stringify(s));
    await page.keyboard.press('ArrowRight'); s = await st(); const r1 = s.on; await page.keyboard.press('ArrowLeft'); s = await st();
    check('left and right walk the reasons', r1 === 'Solved itself' && s.on === 'Plan changed', r1 + ' / ' + s.on);
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown'); s = await st(); const end = s.on;
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp'); s = await st();
    check('the arrows stop at the ends: no jump from "Done" into the reasons', end === 'Other…' && s.on === 'Done' && s.cc === 1, end + ' / ' + s.on);
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); s = await st();
    check('left and right do nothing on a line', s.on === 'Done' && s.cc === 1, JSON.stringify(s));
    const walk = []; for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); s = await st(); walk.push(s.inCard ? s.on : '!' + s.on); }
    check('Tab stays in the card and goes round', walk.join('|') === 'Not needed|Plan changed|Solved itself|Someone else did it|Too late|Duplicate|Other…|Done|Not needed', walk.join('|'));
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab'); s = await st();
    check('Shift+Tab goes back round', s.inCard && s.on === 'Other…', JSON.stringify(s));
    await page.keyboard.press('Control+k'); await page.waitForTimeout(120); s = await st();
    check('Ctrl+K does not open search underneath the card', s.find === 0 && s.cc === 1 && s.inCard, JSON.stringify(s));
    const nm = await page.locator('.cc .cc-t').boundingBox(); await page.mouse.click(nm.x + nm.width / 2, nm.y + nm.height / 2); await page.waitForTimeout(100); s = await st(); t = await T(A1);
    check('a click on the name line of the card changes nothing and keeps the keyboard in the card', s.cc === 1 && s.inCard && !t.checked, JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150); s = await st();
    check('Esc closes the card, and the keyboard is back on the circle', s.cc === 0 && /^Done or not needed: Return the library books/.test(s.on), JSON.stringify(s));
    await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80); await page.keyboard.press('d'); await page.waitForTimeout(450);
    t = await T(A1); check('Enter, then D: done', !!t && t.checked && t.closedAs === 'done' && t.closedWhy == null, brief(t)); await undo('1 task completed');
    await enter(A1); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space'); await page.waitForTimeout(450);
    t = await T(A1); check('arrow down, then Space: not needed', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy == null, brief(t)); await undo('Closed as not needed');
    await enter(A1); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(450);
    t = await T(A1); check('two arrows down, then Enter: not needed, with the first reason', !!t && t.closedAs === 'notneeded' && t.closedWhy === 'Plan changed', brief(t)); await undo('Closed as not needed');
    // the place in the list: when a task leaves with the keyboard, the keyboard goes to the next task's circle
    const ord = await page.evaluate(() => [...document.querySelectorAll('.task .chk')].map(k => k.getAttribute('aria-label'))), nextName = ord[ord.findIndex(x => x.includes(A1)) + 1];
    await enter(A1); await page.keyboard.press('Enter'); await page.waitForTimeout(550); s = await st(); t = await T(A1);
    check('after closing with the keyboard, the keyboard is on the next task\'s circle', !!t && t.checked && !!nextName && s.on === nextName && s.cc === 0, JSON.stringify(s) + ' expected ' + nextName);
    await undo('1 task completed');
    // the same with the mouse does not move the keyboard to another task
    const cb = await row(A1).locator('.chk').boundingBox(); await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.waitForSelector('.cc'); await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.waitForTimeout(550); s = await st();
    check('after closing with the mouse, the keyboard is not moved to another task', s.on === 'BODY' && s.cc === 0, JSON.stringify(s));
    await undo('1 task completed');
    // low in the window the card is turned over: the arrows follow what is seen
    await row(B1).evaluate(e => e.scrollIntoView({ block: 'end' })); await page.waitForTimeout(120);
    await row(B1).locator('.chk').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80); s = await st();
    const seen = await page.evaluate(() => [...document.querySelectorAll('.cc button')].map(b => [Math.round(b.getBoundingClientRect().top), b.getBoundingClientRect().left, (b.querySelector('.tx') || b).textContent]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]).join('|'));
    check('low in the window the card opens upward: "Done" is its lowest line and has the keyboard', s.up && s.on === 'Done' && seen === 'Plan changed|Solved itself|Someone else did it|Too late|Duplicate|Other…|Not needed|Done', JSON.stringify(s) + ' ' + seen);
    await page.keyboard.press('ArrowDown'); s = await st(); const d1 = s.on; await page.keyboard.press('ArrowUp'); s = await st(); const u1 = s.on; await page.keyboard.press('ArrowUp'); s = await st();
    check('there the arrows follow what is seen: up from "Done" is "Not needed", then the reasons', d1 === 'Done' && u1 === 'Not needed' && s.on === 'Other…', [d1, u1, s.on].join(' / '));
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(450);
    t = await T(B1); check('and Enter saves the line that is marked', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy == null, brief(t)); await undo('Closed as not needed');
    // search: the card gives the keyboard back to the search box
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await page.keyboard.press('/'); await page.waitForSelector('.find input'); await page.keyboard.type('the'); await page.waitForTimeout(150);
    let fc = await page.locator('.find-l .chk').first().boundingBox(); await page.mouse.click(fc.x + fc.width / 2, fc.y + fc.height / 2); await page.waitForSelector('.cc'); await page.waitForTimeout(80); s = await st();
    check('search: the circle of a result opens the card', s.cc === 1 && s.on === 'Done' && s.find === 1, JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150); s = await st();
    check('search: after Esc the search is still open and the keyboard is back in the search box', s.cc === 0 && s.find === 1 && s.on === 'Search', JSON.stringify(s));
    await page.keyboard.type('x'); check('search: typing goes on where it was', (await page.locator('#search-in').inputValue()) === 'thex', await page.locator('#search-in').inputValue());
    await page.locator('#search-in').fill('library books'); await page.waitForTimeout(150);
    fc = await page.locator('.find-l .chk').first().boundingBox(); await page.mouse.click(fc.x + fc.width / 2, fc.y + fc.height / 2); await page.waitForSelector('.cc'); await page.mouse.click(fc.x + fc.width / 2, fc.y + fc.height / 2); await page.waitForTimeout(450);
    t = await T(A1); s = await st();
    check('search: a second click closes the result as done, and the keyboard is back in the search box', !!t && t.checked && t.closedAs === 'done' && s.find === 1 && s.on === 'Search', brief(t) + ' ' + JSON.stringify(s));
    await undo('1 task completed'); await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    // the Not needed box takes the keyboard itself; Ctrl+K does not open search underneath it
    await enter(A1); await page.locator('.cc .chip', { hasText: 'Other' }).click(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(250);
    check('"Other…" hands the keyboard to the box for his own words', (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'nn-why');
    await page.keyboard.press('Control+k'); await page.waitForTimeout(120);
    check('Ctrl+K does not open search underneath the Not needed box', (await page.locator('.find').count()) === 0 && (await page.locator('.nn-dlg').count()) === 1);
    await page.keyboard.press('Escape'); await page.waitForTimeout(120);
    check('no page errors (keys)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
    // a narrow window on a computer is laid out like a phone, but it has a keyboard: the card takes the keyboard there too
    const nw = await open(browser, { viewport: { width: 700, height: 800 } }), pg = nw.page;
    const TN = c => pg.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
    const sn = () => pg.evaluate(() => { const a = document.activeElement, cc = document.querySelector('.cc'); return { pops: document.querySelectorAll('.pop').length, inCard: !!(cc && cc.contains(a)), on: a && a.querySelector && a.querySelector('.tx') ? a.querySelector('.tx').textContent : (a ? a.tagName : '') }; });
    await pg.goto(PAGE + '#inbox'); await pg.waitForSelector('.vh h1'); await pg.waitForTimeout(200);
    const kn = pg.locator('.task', { hasText: A1 }).first().locator('.chk'); await kn.scrollIntoViewIfNeeded(); await kn.focus();
    await pg.keyboard.down('Enter'); await pg.waitForTimeout(500); await pg.keyboard.down('Enter'); await pg.keyboard.down('Enter'); await pg.waitForTimeout(120); await pg.keyboard.up('Enter'); await pg.waitForTimeout(450);
    t = await TN(A1); s = await sn();
    check('narrow window: Enter held down opens one card, with the keyboard on "Done", and saves nothing', !!t && !t.checked && s.pops === 1 && s.inCard && s.on === 'Done', brief(t) + ' ' + JSON.stringify(s));
    await pg.keyboard.press('n'); await pg.waitForTimeout(450); t = await TN(A1); s = await sn();
    check('narrow window: the key N means not needed', !!t && t.checked && t.closedAs === 'notneeded' && s.pops === 0, brief(t) + ' ' + JSON.stringify(s));
    check('no page errors (narrow window)', nw.errs.length === 0, nw.errs.slice(0, 6).join('\n     '));
    await nw.ctx.close();
  }
  if (only === 'all' || only === 'closewhere') {
    // ---- The same card on every circle: board cards, the Matrix, search results and the task screen, on a computer and on a phone.
    for (const [name, opts, touch] of [['computer', { viewport: { width: 1440, height: 900 } }, false], ['phone', { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true }, true]]) {
      const { ctx, page, errs } = await open(browser, opts);
      const point = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
      // one tap on the circle: the card, with its first line under the pointer and nothing saved. A second tap on the same spot: saved.
      const twice = async (label, loc) => {
        await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        await loc.scrollIntoViewIfNeeded(); await page.waitForTimeout(60);
        const b = await loc.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, title = (await loc.getAttribute('aria-label')).replace(/^Done or not needed: /, '');
        const read = () => page.evaluate(n => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === n); return t ? { checked: !!t.checked, as: t.closedAs || null, by: t.closedBy || null, due: t.due ? t.due.date : null, last: t.lastCompletedAt || null } : null; }, title);
        const t0 = await read();
        await point(x, y); await page.waitForSelector('.cc'); await page.waitForTimeout(100);
        const c = await page.evaluate(([x, y]) => { const cc = document.querySelector('.cc'), f = cc.querySelector('button'), hit = document.elementFromPoint(x, y); return { first: f.querySelector('.tx').textContent, hitFirst: !!hit && f.contains(hit), name: cc.querySelector('.cc-t').textContent, cards: document.querySelectorAll('.cc').length }; }, [x, y]);
        const t1 = await read();
        await point(x, y); await page.waitForTimeout(450);
        const t2 = await read(), saved = c.first === 'Done' ? !!t2 && t2.checked && t2.as === 'done' && t2.by === 'you' : c.first === 'Done this time' ? !!t2 && !t2.checked && t2.due !== t0.due && !!t2.last : false;
        check(name + ', ' + label + ': one tap asks and saves nothing, the first line is under the pointer, a second tap on the same spot saves it',
          !!t0 && !t0.checked && JSON.stringify(t1) === JSON.stringify(t0) && c.hitFirst && c.cards === 1 && c.name === title && saved, JSON.stringify(c) + ' ' + JSON.stringify(t0) + ' -> ' + JSON.stringify(t2));
        const u = page.locator('.toast button', { hasText: 'Undo' }).last(); if (await u.count()) { if (touch) await u.tap(); else await u.click(); } await page.waitForTimeout(200);
        const t3 = await read(); check(name + ', ' + label + ': Undo puts it back', !!t3 && !t3.checked && t3.due === t0.due && t3.last === t0.last, JSON.stringify(t3));
      };
      await page.goto(PAGE + '#today'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
      await twice('Today', page.locator('.card .chk, .task .chk').first());
      await nav(page, 'upcoming'); await twice('Upcoming', page.locator('.card .chk, .task .chk').first());
      await nav(page, 'matrix');
      if (touch) { await page.locator('.bx .mq.q1 .mq-h').tap(); await page.waitForSelector('.mx.one .mq.q1'); await page.waitForTimeout(150); }
      await twice('Matrix', page.locator(touch ? '.mx.one .mt .chk' : '.mq.q1 .mt .chk').first());
      await twice('Matrix, last item of the block', page.locator(touch ? '.mx.one .mt .chk' : '.mq.q1 .mt .chk').last());
      await nav(page, 'inbox');
      await page.evaluate(() => window.__yk.UI.search()); await page.waitForSelector('#search-in'); await page.locator('#search-in').fill('the'); await page.waitForTimeout(200);
      await twice('search result', page.locator('.find-l .chk').first());
      await twice('search result, further down', page.locator('.find-l .chk').nth(5));
      check(name + ', search: the search is still open afterwards', (await page.locator('.find').count()) === 1);
      await page.evaluate(() => { const k = window.__yk; document.querySelector('.find [aria-label="Close search"]').click(); k.UI.openTask([...k.S.tasks.values()].find(v => v.content === 'Water the plants').id); }); await page.waitForSelector('.detail'); await page.waitForTimeout(200);
      await twice('task screen', page.locator('.detail .dt-top .chk').first());
      check(name + ', task screen: it stays open', (await page.locator('.detail').count()) === 1);
      check(name + ': no page errors (every circle)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
  }
  if (only === 'all' || only === 'closefit') {
    // ---- Wherever a circle is on the screen and whatever the size of the window: the first line of the card is under the
    //      pointer, so a second tap on the same spot can only mean that line. Low windows are the hard case: there the card
    //      fits neither below nor above the circle.
    const sizes = [[667, 375, true], [640, 360, true], [844, 390, true], [412, 430, true], [360, 640, true], [412, 915, true], [768, 1024, true], [1280, 400, false], [700, 500, false], [1280, 800, false]];
    for (const [w, hgt, touch] of sizes) {
      const { ctx, page, errs } = await open(browser, touch ? { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: hgt } });
      const P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ';
      const point = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
      const T = c => page.evaluate(x => { const all = [...window.__yk.S.tasks.values()], t = all.find(v => v.content === x) || all.find(v => (v.content || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') === x); return t ? { checked: !!t.checked, as: t.closedAs || null, why: t.closedWhy || null } : null; }, c);
      // every circle that can be tapped right now (not under a bar, a button or a message), with the task it belongs to
      const circles = () => page.evaluate(() => [...document.querySelectorAll('.task .chk')].map(k => { const r = k.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
        return hit && k.contains(hit) ? { x, y, r: r.height / 2, name: k.closest('.task').querySelector('.t-content').textContent, rec: !!k.closest('.task').querySelector('.due svg + svg, .m.due svg:nth-of-type(2)') } : null; }).filter(Boolean));
      const look = xy => page.evaluate(([x, y]) => { const cc = document.querySelector('.cc'); if (!cc) return null; const pop = cc.closest('.pop'), pr = pop.getBoundingClientRect(), bs = [...cc.querySelectorAll(':scope > button.mi')], f = bs[0], fr = f.getBoundingClientRect(), hit = document.elementFromPoint(x, y), a = document.activeElement;
        const seen = b => { const r = b.getBoundingClientRect(); return Math.round(Math.min(r.bottom, pr.bottom, innerHeight) - Math.max(r.top, pr.top, 0)); };
        return { first: f.querySelector('.tx').textContent, hitFirst: !!hit && f.contains(hit), hit: hit ? (hit.closest('button') ? hit.closest('button').textContent : String(hit.className)) : 'nothing', margin: Math.round(Math.min(y - fr.top, fr.bottom - y)), up: pop.classList.contains('up'),
          scrolls: pop.scrollHeight > pop.clientHeight + 1, firstSeen: seen(f), secondSeen: bs[1] ? seen(bs[1]) : 99, lineH: Math.round(fr.height), box: [Math.round(pr.top), Math.round(pr.bottom)], wide: pr.left >= 0 && pr.right <= innerWidth + 0.5,
          ring: !!a && cc.contains(a) && a.matches(':focus-visible'), cards: document.querySelectorAll('.cc').length }; }, xy);
      const shutCard = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('.cc', { state: 'detached' }); };
      const scrollTo = frac => page.evaluate(f => { let e = document.querySelector('.task'); while (e && e !== document.body) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 4) break; e = e.parentElement; } if (!e || e === document.body) e = document.scrollingElement; e.scrollTop = Math.round((e.scrollHeight - e.clientHeight) * f); }, frac);
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
      const bad = []; let n = 0, ups = 0, scrolled = 0, rings = 0, rims = 0;
      for (const frac of [0, 0.35, 0.7, 1]) {
        await scrollTo(frac); await page.waitForTimeout(100);
        const cs = await circles(), step = Math.max(1, Math.ceil(cs.length / 9)), pick = cs.filter((_, i) => i % step === 0 || i === cs.length - 1);
        for (let i = 0; i < pick.length; i++) {
          // also taps near the upper and the lower rim of the circle, where that rim can be tapped (it is not under a bar or outside the window)
          const c = pick[i], off = [0, -0.7, 0.7][i % 3] * c.r, x = c.x;
          const y = off && await page.evaluate(([x, y, n]) => { const hit = document.elementFromPoint(x, y), k = hit && hit.closest('.chk'); return !!k && k.closest('.task').querySelector('.t-content').textContent === n; }, [x, c.y + off, c.name]) ? c.y + off : c.y;
          if (y !== c.y) rims++;
          await point(x, y); await page.waitForSelector('.cc', { timeout: 4000 }); await page.waitForTimeout(40);
          const k = await look([x, y]); n++; if (k.up) ups++; if (k.scrolls) scrolled++; if (k.ring) rings++;
          if (!k.hitFirst || k.margin < 5 || k.firstSeen < k.lineH / 2 + 5 || k.secondSeen < k.lineH - 1 || !k.wide || k.cards !== 1) bad.push(JSON.stringify({ at: [Math.round(x), Math.round(y)], task: c.name.slice(0, 24), ...k }));
          await shutCard();
        }
      }
      check(P + 'on every circle tried (' + n + ', ' + rims + ' near the rim, ' + ups + ' upward, ' + scrolled + ' scrolling inside) the first line is under the pointer and the next line is in sight', n >= 8 && rims >= 4 && bad.length === 0, bad.slice(0, 4).join('\n     '));
      if (touch) check(P + 'a tap does not draw the keyboard mark on the card', rings === 0, String(rings));
      if (hgt <= 430) check(P + 'a window this low really is the hard case: the card has to scroll inside somewhere', scrolled > 0, String(scrolled));
      // really tap twice on the same spot: in the middle of the window (the band that used to save "Not needed"), and at its upper and lower end
      await scrollTo(0.35); await page.waitForTimeout(100);
      let cs = (await circles()).filter(c => !c.rec);
      const mid = cs.slice().sort((a, b) => Math.abs(a.y - hgt / 2) - Math.abs(b.y - hgt / 2))[0], spots = [['the middle', mid], ['the top', cs[0]], ['the bottom', cs[cs.length - 1]]];
      for (const [where, c0] of spots) {
        await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        const c = (await circles()).find(q => q.name === c0.name); if (!c) { check(P + 'two taps at ' + where, false, 'circle of "' + c0.name + '" not tappable'); continue; }
        await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(60); const k = await look([c.x, c.y]);
        await point(c.x, c.y); await page.waitForTimeout(450);
        const t = await T(c.name);
        check(P + 'two taps on the same spot at ' + where + ' of the window mean "Done"', !!t && t.checked && t.as === 'done' && t.why == null && k.first === 'Done', JSON.stringify(t) + ' ' + JSON.stringify(k));
        const u = page.locator('.toast button', { hasText: 'Undo' }).last(); if (await u.count()) { if (touch) await u.tap(); else await u.click(); } await page.waitForTimeout(200);
      }
      if (hgt === 375 && touch) { await scrollTo(0.35); await page.waitForTimeout(100); cs = await circles(); const m = cs.slice().sort((a, b) => Math.abs(a.y - hgt / 2) - Math.abs(b.y - hgt / 2))[0]; await point(m.x, m.y); await page.waitForSelector('.cc'); await page.waitForTimeout(80); await shot(page, 'nn-p-14-sideways'); await shutCard(); }
      if (touch && (hgt === 915 || hgt === 640)) {
        // the message about the task closed just before must not lie on the next card, and its "Undo" must not take a tap meant for the card
        await scrollTo(0); await page.waitForTimeout(100); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        const lowest = async skip => { const l = (await circles()).filter(c => !c.rec && !skip.includes(c.name)); return l[l.length - 1]; };
        cs = (await circles()).filter(c => !c.rec); const a = cs[1];
        await point(a.x, a.y); await page.waitForSelector('.cc'); await point(a.x, a.y); await page.waitForTimeout(450);
        const ta = await T(a.name), shown = await page.locator('.toast').count();
        const [ux, uy] = await page.evaluate(() => { const u = document.querySelector('.toast button').getBoundingClientRect(); return [u.left + u.width / 2, u.top + u.height / 2]; });
        // the lowest circle that can be tapped: its card opens upward, over the place of the message
        const b = await lowest([a.name]);
        await point(b.x, b.y); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
        const cov = await page.evaluate(() => { const pr = document.querySelector('.pop').getBoundingClientRect(), tr = document.querySelector('.toast').getBoundingClientRect();
          return { meets: !(tr.bottom < pr.top || tr.top > pr.bottom || tr.right < pr.left || tr.left > pr.right), hidden: [...document.querySelectorAll('.cc button')].filter(q => { const r = q.getBoundingClientRect(); return ![[0.5, 0.5], [0.2, 0.3], [0.8, 0.7]].every(([fx, fy]) => { const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); return hit && q.contains(hit); }); }).map(q => q.textContent) }; });
        check(P + 'with the message of the task closed before still on the screen, every line and reason of the next card can be tapped', !!ta && ta.checked && shown === 1 && cov.hidden.length === 0, JSON.stringify(cov) + ' ' + JSON.stringify(ta));
        console.log('     (the card ' + (cov.meets ? 'lies over' : 'does not touch') + ' the message at this size)');
        if (hgt === 915) await shot(page, 'nn-p-15-message');
        await page.locator('.cc > .mi', { hasText: 'Not needed' }).tap(); await page.waitForTimeout(450);
        const tb = await T(b.name), ta3 = await T(a.name);
        check(P + 'and "Not needed" on that card closes its task, while the one before stays done', !!tb && tb.checked && tb.as === 'notneeded' && !!ta3 && ta3.checked && ta3.as === 'done', JSON.stringify(tb) + ' ' + JSON.stringify(ta3));
        // a tap where "Undo" of the first message is drawn, while another card is open, undoes nothing: the card, or the area around it, takes the tap
        const c3 = await lowest([a.name, b.name]);
        await point(c3.x, c3.y); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
        const at = await page.evaluate(([x, y]) => { const h = document.elementFromPoint(x, y); return !h ? 'nothing' : h.closest('.toast') ? 'the message' : h.closest('.pop') ? 'the card' : 'the area around the card'; }, [ux, uy]);
        await point(ux, uy); await page.waitForTimeout(450);
        const ta4 = await T(a.name), tb4 = await T(b.name);
        check(P + 'a tap where "Undo" of a message is drawn, while a card is open, undoes nothing: ' + at + ' takes it', at !== 'the message' && at !== 'nothing' && !!ta4 && ta4.checked && ta4.as === 'done' && !!tb4 && tb4.checked && tb4.as === 'notneeded', at + ' ' + JSON.stringify(ta4) + ' ' + JSON.stringify(tb4));
        for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); }
      }
      if (!touch && hgt === 800) {
        // a circle at the very bottom edge of the window: the card may move a little, never so far that "Done" leaves the pointer
        await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        const name = 'Back up the laptop', k0 = page.locator('.task', { hasText: name }).first().locator('.chk');
        await k0.evaluate(e => { let s = e.closest('.task'); while (s && s !== document.body) { const c = getComputedStyle(s); if (/(auto|scroll)/.test(c.overflowY) && s.scrollHeight > s.clientHeight + 4) break; s = s.parentElement; } if (!s || s === document.body) s = document.scrollingElement; const r = e.getBoundingClientRect(); s.scrollTop += (r.top + r.height / 2) - (innerHeight - 5); });
        await page.waitForTimeout(120);
        const b = await k0.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await point(x, y); await page.waitForSelector('.cc'); await page.waitForTimeout(80); const k = await look([x, y]);
        check(P + 'a circle 5px above the bottom edge: the card opens upward with "Done" under the pointer and more than half in sight', Math.abs(y - (hgt - 5)) <= 1.5 && k.up && k.hitFirst && k.margin >= 5 && k.firstSeen >= k.lineH / 2 + 5 && k.secondSeen >= k.lineH - 1, 'y=' + y + ' ' + JSON.stringify(k));
        await point(x, y); await page.waitForTimeout(450); const t = await T(name);
        check(P + 'and the second click there means "Done"', !!t && t.checked && t.as === 'done', JSON.stringify(t));
      }
      check(P + 'no page errors (placing the card)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
  }
  if (only === 'all' || only === 'closeundo') {
    // ---- Undo, history and the notes on the card, second round: an older Undo never overrides what was changed after it,
    //      the history never shows a closing that did not happen, and the card and the box say what else a choice does.
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
    const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
    const brief = t => JSON.stringify(t && { checked: t.checked, as: t.closedAs, why: t.closedWhy, by: t.closedBy });
    const row = c => page.locator('.task, .card', { hasText: c }).first();      // a row in a list, a card on a board
    const undo = async msg => { await page.locator('.toast', { hasText: msg }).last().locator('button', { hasText: 'Undo' }).click(); await page.waitForTimeout(150); };
    const clock = v => page.evaluate(x => { window.__YK_NOW__ = x; }, v);
    const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
    // what another device would do: a change that arrives without a message here
    const elsewhere = (c, f) => page.evaluate(([x, f]) => { const y = window.__yk, t = [...y.S.tasks.values()].find(v => v.content === x); y.A.updateTask(t.id, f); }, [c, f]);
    const lines = c => page.evaluate(x => { const y = window.__yk, t = [...y.S.tasks.values()].find(v => v.content === x); return y.timelineOf(t).map(e => e.text); }, c);
    const card = async c => { const k = row(c).locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(60); };
    const esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(120); };
    await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    let t, u, v;
    // 1. a parent is closed with its sub-tasks; one sub-task then gets its own outcome; the parent's older Undo leaves that one alone
    const PAR = 'Move to the new apartment', K1 = 'Book the moving van', K2 = 'Pack the kitchen boxes', K0 = 'Change the address at the bank';
    await clock('2026-11-10T09:30:00+09:00');
    await card(PAR); await page.locator('.cc > .mi', { hasText: 'Done' }).first().click(); await page.waitForTimeout(450);
    await clock('2026-11-10T09:31:00+09:00');
    await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.closeTask(k.id, 'notneeded', 'Duplicate'); }, K1); await page.waitForTimeout(150);
    const both = await page.locator('.toast').allTextContents();
    await undo('3 tasks completed');
    t = await T(PAR); u = await T(K1); v = await T(K2); const k0 = await T(K0);
    check('an older Undo of "3 tasks completed" leaves alone the sub-task that got another outcome after it', both.length === 2 && !t.checked && !v.checked && u.checked && u.closedAs === 'notneeded' && u.closedWhy === 'Duplicate' && k0.checked && k0.closedAs === 'done',
      both.join(' | ') + ' parent ' + brief(t) + ' changed ' + brief(u) + ' other ' + brief(v));
    await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.reopenTask(k.id); }, K1); await page.waitForTimeout(100); await quiet();
    // 2. Undo of a saved reason, of a changed outcome and of a reopening: each does nothing once the task was changed again
    const R1 = 'Reply to the survey', R2 = 'Submit the lab report', R3 = 'Register for the seminar';
    await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.closeTask(k.id, 'notneeded', 'First words'); }, R1); await page.waitForTimeout(120);
    await elsewhere(R1, { closedWhy: 'Second words' }); await page.waitForTimeout(80); await undo('Reason saved'); t = await T(R1);
    check('an older Undo of "Reason saved" does nothing once the reason was changed again', t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Second words', brief(t));
    await elsewhere(R1, { closedWhy: 'Too late' }); await quiet();
    await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.closeTask(k.id, 'notneeded', 'Duplicate'); }, R2); await page.waitForTimeout(120);
    await elsewhere(R2, { closedWhy: 'My own words' }); await page.waitForTimeout(80); await undo('Changed to not needed'); t = await T(R2);
    check('an older Undo of "Changed to not needed" does nothing once the task got its own reason', t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'My own words', brief(t));
    await elsewhere(R2, { closedAs: 'done', closedWhy: null }); await quiet();
    const was3 = await T(R3);
    await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.reopenTask(k.id, true); }, R3); await page.waitForTimeout(120);
    await elsewhere(R3, { checked: true, completedAt: '2026-11-10T00:40:00.000Z', closedAs: 'notneeded', closedWhy: 'Closed again elsewhere', closedBy: 'you' }); await page.waitForTimeout(80); await undo('Reopened'); t = await T(R3);
    check('an older Undo of "Reopened" does nothing once the task was closed again', t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Closed again elsewhere' && t.completedAt === '2026-11-10T00:40:00.000Z', brief(t) + ' ' + t.completedAt);
    await elsewhere(R3, { completedAt: was3.completedAt, closedAs: was3.closedAs, closedWhy: was3.closedWhy || null, closedBy: was3.closedBy }); await quiet();
    // 3. "Done this time", undone: the time of the round before comes back exactly
    const REP = 'Stretch for ten minutes';
    await elsewhere(REP, { lastCompletedAt: '2026-11-09T22:00:00.000Z' }); await page.waitForTimeout(80); const rep0 = await T(REP);
    await page.evaluate(() => { location.hash = '#today'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    await card(REP); await page.locator('.cc > .mi', { hasText: 'Done this time' }).click(); await page.waitForTimeout(300); t = await T(REP);
    await undo('Completed. Next'); u = await T(REP);
    check('undo of "done this time" gives back the exact time of the round before', t.due.date === '2026-11-11' && t.lastCompletedAt !== rep0.lastCompletedAt && u.due.date === '2026-11-10' && u.lastCompletedAt === '2026-11-09T22:00:00.000Z', t.due.date + ' ' + t.lastCompletedAt + ' -> ' + u.due.date + ' ' + u.lastCompletedAt);
    await quiet();
    // 4. a repeating task that came without a date (a Claude session or an import can write one): done this time, and Undo works
    await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(150);
    const ND = 'Repeats without a date';
    await page.evaluate(x => { window.__yk.A.addTask({ content: x, due: { date: null, time: null, string: 'every day', recurring: true } }); }, ND); await page.waitForTimeout(200);
    await card(ND); const ndRows = await page.locator('.cc > .mi .tx').allTextContents();
    await page.locator('.cc > .mi', { hasText: 'Done this time' }).click(); await page.waitForTimeout(300); t = await T(ND);
    await undo('Completed. Next'); u = await T(ND); const ndLines = await lines(ND);
    check('a repeating task without a date: "done this time" gives it its next date, and Undo takes that away again without an error',
      ndRows[0] === 'Done this time' && t.due.date === '2026-11-11' && !!t.lastCompletedAt && u.due.date === null && u.due.recurring === true && !u.lastCompletedAt && ndLines[ndLines.length - 1] === 'Undone: back to no date' && errs.length === 0,
      JSON.stringify(ndRows) + ' ' + JSON.stringify(t.due) + ' -> ' + JSON.stringify(u.due) + ' ' + JSON.stringify(ndLines.slice(-2)) + ' ' + errs.join(' / '));
    await quiet();
    // 5. the history: an outcome changed later has its own line at its own time, and no second closing line is made up
    const H1 = 'Clean the desk', H2 = 'Back up the laptop';
    const closeAt = async (c, when, as, why) => { await clock(when); await page.evaluate(([x, as, why]) => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.closeTask(k.id, as, why); }, [c, as, why]); await page.waitForTimeout(100); };
    await closeAt(H1, '2026-11-10T09:30:00+09:00', 'done'); await closeAt(H1, '2026-11-10T09:40:00+09:00', 'notneeded', 'Duplicate');
    await closeAt(H2, '2026-11-10T09:40:00+09:00', 'notneeded', 'Too late'); await closeAt(H2, '2026-11-10T09:50:00+09:00', 'done');
    const closing = l => l.filter(x => /^(Completed|Done\b|Not needed|Changed to)/.test(x)).join(' | ');
    const h1 = closing(await lines(H1)), h2 = closing(await lines(H2));
    check('history: closed as done, changed to not needed ten minutes later: one closing line and one change line', h1 === 'Completed | Changed to not needed: Duplicate', h1);
    check('history: closed as not needed, changed to done ten minutes later: the same', h2 === 'Not needed: Too late | Changed to done', h2);
    const h3 = closing(await lines('Ask about the club fee')), h4 = closing(await lines('Buy the textbook'));
    check('history: a task closed without a line of its own gets one from its outcome, and a task Claude closed with a line keeps just that one', h3 === 'Not needed' && h4 === 'Done: bought the used copy at the campus store.', h3 + ' / ' + h4);
    for (const c of [H1, H2]) await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.reopenTask(k.id); }, c);
    await clock('2026-11-10T18:30:00+09:00'); await page.waitForTimeout(150); await quiet();
    // 6. the card asks again at the moment of saving: the task may have changed on another device while the card was open
    await page.evaluate(() => { location.hash = '#today'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    const BL = 'Read the Bloomberg market wrap';
    // in one step: the change arrives, and the line is pressed before the screen has caught up
    const press = (c, f, line) => page.evaluate(([x, f, line]) => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.updateTask(k.id, f); document.querySelectorAll('.cc > .mi')[line].click(); }, [c, f, line]);
    await card(BL); await press(BL, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'notneeded', closedWhy: 'Stopped on the phone', closedBy: 'you' }, 0); await page.waitForTimeout(300); t = await T(BL);
    check('"Done this time" on a task that was closed elsewhere a moment before changes nothing', t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Stopped on the phone' && t.due.date === '2026-11-10', brief(t) + ' ' + t.due.date);
    await elsewhere(BL, { checked: false, completedAt: null, closedAs: null, closedWhy: null, closedBy: null }); await page.waitForTimeout(200);
    await card(BL); await press(BL, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'done', closedWhy: null, closedBy: 'you' }, 1); await page.waitForTimeout(300); t = await T(BL);
    check('"Skip this time" on a task that was closed elsewhere a moment before opens no box and changes nothing', (await page.locator('.nn-dlg').count()) === 0 && t.checked && t.closedAs === 'done' && t.due.date === '2026-11-10', brief(t) + ' boxes ' + (await page.locator('.nn-dlg').count()));
    await elsewhere(BL, { checked: false, completedAt: null, closedAs: null, closedWhy: null, closedBy: null }); await page.waitForTimeout(200); await quiet();
    await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    await card(R1); const r1Rows = await page.locator('.cc > .mi .tx').allTextContents();
    await press(R1, { checked: false, completedAt: null, closedAs: null, closedWhy: null, closedBy: null }, 1); await page.waitForTimeout(300); t = await T(R1);
    check('"Change to done" on a task that was reopened elsewhere a moment before does not close it again', r1Rows[1] === 'Change to done' && !t.checked && t.closedAs == null, JSON.stringify(r1Rows) + ' ' + brief(t));
    await elsewhere(R1, { checked: true, completedAt: '2026-11-05T06:00:00.000Z', closedAs: 'notneeded', closedWhy: 'Too late', closedBy: 'you' }); await page.waitForTimeout(200); await quiet();
    // 7. what else a choice does is said before he picks: on the card and in the Not needed box
    await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    const notes = () => page.locator('.cc .cc-note > div').allTextContents();
    const mk = (c, due, kids) => page.evaluate(([c, due, kids]) => { const A = window.__yk.A, id = A.addTask({ content: c, due }); (kids || []).forEach(k => A.addTask({ content: k, parentId: id })); }, [c, due, kids]);
    await mk('Quarterly report for the club', { date: '2026-11-10', time: null, string: 'every quarter', recurring: true });
    await mk('Last run with a helper', { date: '2026-11-10', time: null, string: 'every day until 2026-11-10', recurring: true }, ['Bring the stopwatch']);
    await mk('Weekly flat check', { date: '2026-11-10', time: null, string: 'every week', recurring: true }, ['Check the smoke alarm', 'Air the rooms']);
    await page.waitForTimeout(250);
    await card('Quarterly report for the club'); let ns = await notes(), rs = await page.locator('.cc > .mi .tx').allTextContents();
    check('a repeat wording the app cannot work out is not called "its last time": the card says that this closes it for good', rs.join('|') === 'Done|Not needed' && ns.length === 1 && /cannot work out its next date/.test(ns[0]) && /every quarter/.test(ns[0]) && !/last time/.test(ns[0]), rs.join('|') + ' ' + JSON.stringify(ns));
    await esc();
    await card('Last run with a helper'); ns = await notes();
    check('a task on its last date that has an open sub-task shows both notes', ns.length === 2 && ns[0] === 'Also closes its 1 open sub-task.' && ns[1] === 'Its last time: it does not repeat after this.', JSON.stringify(ns));
    await esc();
    await card('Weekly flat check'); ns = await notes();
    await page.locator('.cc > .mi', { hasText: 'Say why, or stop for good' }).click(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
    const also0 = await page.locator('.nn-dlg .nn-also').count();
    await page.locator('.nn-dlg .seg button', { hasText: 'Stop for good' }).click(); await page.waitForTimeout(100);
    const also1 = await page.locator('.nn-dlg .nn-also').allTextContents();
    check('a repeating task with sub-tasks: skipping a time closes nothing else, and "Stop for good" says that its sub-tasks close with it', ns.length === 0 && also0 === 0 && also1.join('') === 'Also closes its 2 open sub-tasks.', JSON.stringify(ns) + ' ' + also0 + ' ' + JSON.stringify(also1));
    await page.locator('.nn-dlg button', { hasText: 'Cancel' }).click(); await page.waitForTimeout(120);
    await card(PAR); await page.locator('.cc .chip', { hasText: 'Other' }).click(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
    const also2 = await page.locator('.nn-dlg .nn-also').allTextContents();
    check('the Not needed box of a task with open sub-tasks says that they close with it', also2.join('') === 'Also closes its 2 open sub-tasks.', JSON.stringify(also2));
    await page.locator('.nn-dlg button', { hasText: 'Cancel' }).click(); await page.waitForTimeout(120);
    await card(PAR); await page.locator('.cc > .mi', { hasText: 'Done' }).first().click(); await page.waitForTimeout(450);
    await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    await card(PAR); await page.locator('.cc > .mi', { hasText: 'Change to not needed' }).click(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
    const also3 = await page.locator('.nn-dlg .nn-also').allTextContents();
    check('the box that changes a closed parent to not needed says that the sub-tasks closed with it change too', also3.join('') === 'Also changes the 2 sub-tasks closed with it.', JSON.stringify(also3));
    await page.locator('.nn-dlg button', { hasText: 'Cancel' }).click(); await page.waitForTimeout(120);
    await page.evaluate(x => { const y = window.__yk, k = [...y.S.tasks.values()].find(q => q.content === x); y.A.reopenTask(k.id); }, PAR); await page.waitForTimeout(150);
    t = await T(PAR); u = await T(K1); check('(the parent and its sub-tasks are open again for the next block)', !t.checked && !u.checked, brief(t) + brief(u));
    check('no page errors (undo and history)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
  }
  if (only === 'all' || only === 'closekeys2') {
    // ---- The keyboard, second round: a held key never goes on into what its press opened, the keyboard finds its place
    //      again after every way a close step can end, and the box, the messages and a screen reader are served too.
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
    const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
    const brief = t => JSON.stringify(t && { checked: t.checked, as: t.closedAs, why: t.closedWhy, by: t.closedBy });
    const row = c => page.locator('.task, .card', { hasText: c }).first();
    const undo = async msg => { await page.locator('.toast', { hasText: msg }).last().locator('button', { hasText: 'Undo' }).click(); await page.waitForTimeout(150); };
    const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
    const st = () => page.evaluate(() => { const a = document.activeElement, cc = document.querySelector('.cc'), dl = document.querySelector('.nn-dlg'), tx = a && a.querySelector ? a.querySelector('.tx') : null;
      return { cc: document.querySelectorAll('.cc').length, box: document.querySelectorAll('.nn-dlg').length, find: document.querySelectorAll('.find').length, detail: document.querySelectorAll('.detail').length, toasts: document.querySelectorAll('.toast').length,
        inCard: !!(cc && cc.contains(a)), inBox: !!(dl && dl.contains(a)), on: !a || a === document.body ? 'BODY' : tx ? tx.textContent : a.classList.contains('chip') ? a.textContent : (a.getAttribute('aria-label') || a.id || a.tagName) }; });
    const view = async h => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200); };
    const onChk = async c => { const k = row(c).locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.focus(); };
    const enter = async c => { await onChk(c); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80); };
    // a key that is held down: the first press, a pause, then the repeats the keyboard sends, then the release
    const hold = async (key, n) => { await page.keyboard.down(key); await page.waitForTimeout(500); for (let i = 0; i < (n || 4); i++) { await page.keyboard.down(key); await page.waitForTimeout(33); } await page.keyboard.up(key); await page.waitForTimeout(500); };
    const toLine = async label => { for (let i = 0; i < 14; i++) { if ((await st()).on === label) return true; await page.keyboard.press('ArrowDown'); } return (await st()).on === label; };
    const circles = () => page.evaluate(() => [...document.querySelectorAll('.task .chk, .card .chk')].map(k => k.getAttribute('aria-label')));
    const after = async c => { const o = await circles(); return o[o.findIndex(x => x.includes(c)) + 1]; };
    await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
    const A1 = 'Return the library books', NX = 'Internship application';
    let t, s, ok;
    // 1. a held key and the Not needed box
    await enter(A1); ok = await toLine('Other…'); await hold('Enter'); t = await T(A1); s = await st();
    check('Enter held down on "Other…" opens the box and saves nothing: the box waits for a new key press', ok && s.box === 1 && !t.checked && s.toasts === 0 && (await page.locator('#nn-why').inputValue()) === '' && s.on === 'Reason in your own words', brief(t) + ' ' + JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150); s = await st();
    check('Esc in the box: nothing saved, and the keyboard is back on the circle', s.box === 0 && /^Done or not needed: Return the library books/.test(s.on) && !(await T(A1)).checked, JSON.stringify(s));
    await view('#today'); const REP = 'Stretch for ten minutes';
    await enter(REP); ok = await toLine('Say why, or stop for good…'); await hold('Enter'); t = await T(REP); s = await st();
    check('the same on a repeating task: "Say why, or stop for good…" held down opens the box, and the date stays', ok && s.box === 1 && t.due.date === '2026-11-10' && !t.checked && s.toasts === 0, t.due.date + ' ' + JSON.stringify(s));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await view('#completed'); const CL = 'Submit the lab report';
    await enter(CL); await hold('n', 6); t = await T(CL); s = await st();
    check('N held down on a closed task opens the box once: no letters run into the field, nothing is changed', s.box === 1 && (await page.locator('#nn-why').inputValue()) === '' && t.closedAs === 'done', JSON.stringify(s) + ' field "' + (await page.locator('#nn-why').inputValue()) + '" ' + brief(t));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    // 2. a held key and what gets the keyboard next
    await view('#inbox');
    let nextName = await after(A1);
    await enter(A1); await hold('Enter', 6); t = await T(A1); s = await st(); const nx = await T('Internship application: finish the entry sheet');
    check('Enter held down on "Done" closes that one task: the next task gets the keyboard, and no card opens on it', t.checked && t.closedAs === 'done' && s.cc === 0 && s.toasts === 1 && s.on === nextName && !!nx && !nx.checked, brief(t) + ' ' + JSON.stringify(s) + ' expected ' + nextName);
    await undo('1 task completed'); await quiet();
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await page.keyboard.press('/'); await page.waitForSelector('.find input'); await page.keyboard.type('the'); await page.waitForTimeout(150);
    const second = await page.locator('.find-l .chk').nth(1).getAttribute('aria-label'), secondName = second.replace(/^Done or not needed: /, '');
    await page.locator('.find-l .chk').nth(1).focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
    await hold('Enter', 6); s = await st(); const done2 = await page.evaluate(x => [...window.__yk.S.tasks.values()].filter(v => v.checked && x.startsWith((v.content || '').slice(0, 40)) && v.completedAt > '2026-11-10T09').length, secondName);
    check('search: Enter held down on "Done" closes that result, the search stays open and no task screen opens', done2 === 1 && s.find === 1 && s.detail === 0 && s.cc === 0 && s.on === 'Search' && s.toasts === 1, JSON.stringify(s) + ' closed ' + done2 + ' (' + secondName + ')');
    await undo('1 task completed'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); await quiet();
    // 3. where the keyboard is after each way a close step can end
    await enter(A1); await toLine('Other…'); await page.keyboard.press('Enter'); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
    await page.keyboard.press('Tab'); s = await st(); const onCancel = s.on; await page.keyboard.press('Enter'); await page.waitForTimeout(200); s = await st();
    check('the box left with Cancel by keyboard: the keyboard is back on the circle', onCancel === 'BUTTON' && s.box === 0 && /^Done or not needed: Return the library books/.test(s.on), onCancel + ' ' + JSON.stringify(s));
    nextName = await after(A1);
    await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(80); await toLine('Other…'); await page.keyboard.press('Enter'); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
    await page.keyboard.type('Returned by a friend'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); t = await T(A1); s = await st();
    check('the box saved with Enter: the task leaves, and the keyboard is on the next task\'s circle', t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Returned by a friend' && s.box === 0 && s.on === nextName, brief(t) + ' ' + JSON.stringify(s) + ' expected ' + nextName);
    await undo('Closed as not needed'); await quiet();
    await view('#completed'); nextName = await after(CL);
    await enter(CL); await page.keyboard.press('r'); await page.waitForTimeout(300); t = await T(CL); s = await st();
    check('"Reopen" by keyboard: the row leaves the Closed list, and the keyboard is on the next circle', !t.checked && s.cc === 0 && !!nextName && s.on === nextName, brief(t) + ' ' + JSON.stringify(s) + ' expected ' + nextName);
    await undo('Reopened'); await quiet();
    await view('#today'); nextName = await after(REP);
    await enter(REP); await page.keyboard.press('Enter'); await page.waitForTimeout(300); t = await T(REP); s = await st();
    check('"Done this time" by keyboard: the card leaves Today, and the keyboard is on the next circle', t.due.date === '2026-11-11' && s.cc === 0 && !!nextName && s.on === nextName, t.due.date + ' ' + JSON.stringify(s) + ' expected ' + nextName);
    await undo('Completed. Next'); await quiet();
    await view('#upcoming'); const BL = 'Read the Bloomberg market wrap'; nextName = await after(BL);
    await enter(BL); const up0 = await page.evaluate(() => document.querySelector('.view').scrollTop); await page.keyboard.press('d'); await page.waitForTimeout(300); t = await T(BL); s = await st();
    const up1 = await page.evaluate(() => document.querySelector('.view').scrollTop);
    check('"Done this time" where the task moves to another day further down: the keyboard goes to the next circle, and the list is not thrown to that day', t.due.date === '2026-11-11' && s.cc === 0 && !!nextName && s.on === nextName && Math.abs(up1 - up0) < 2, t.due.date + ' ' + JSON.stringify(s) + ' expected ' + nextName + ', scroll ' + up0 + ' -> ' + up1);
    await undo('Completed. Next'); await quiet();
    await view('#inbox'); nextName = await after(A1);
    let cb = await row(A1).locator('.chk').boundingBox(); await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
    await page.keyboard.press('d'); await page.waitForTimeout(550); t = await T(A1); s = await st();
    check('a card opened with the mouse and answered with the key D: the keyboard goes on to the next task', t.checked && s.on === nextName, brief(t) + ' ' + JSON.stringify(s) + ' expected ' + nextName);
    await undo('1 task completed'); await quiet();
    await enter(A1); cb = await page.locator('.cc > .mi').first().boundingBox(); await page.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.waitForTimeout(550); t = await T(A1); s = await st();
    check('a card opened with the keyboard and answered with the mouse: the keyboard is not moved to another task', t.checked && s.on === 'BODY', brief(t) + ' ' + JSON.stringify(s));
    await undo('1 task completed'); await quiet();
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await page.keyboard.press('/'); await page.waitForSelector('.find input'); await page.keyboard.type('library'); await page.waitForTimeout(150);
    let fc = await page.locator('.find-l .chk').first().boundingBox(); await page.mouse.click(fc.x + fc.width / 2, fc.y + fc.height / 2); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
    await page.locator('.cc .chip', { hasText: 'Other' }).click(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(200); s = await st();
    await page.keyboard.type('x');
    check('search: after the box is closed with Esc the keyboard is in the search box again, and typing goes on', s.box === 0 && s.find === 1 && s.on === 'Search' && (await page.locator('#search-in').inputValue()) === 'libraryx', JSON.stringify(s) + ' ' + (await page.locator('#search-in').inputValue()));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    // 4. Tab stays inside the box
    await enter(A1); await toLine('Other…'); await page.keyboard.press('Enter'); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
    const walk = []; for (let i = 0; i < 10; i++) { await page.keyboard.press('Tab'); s = await st(); walk.push(s.inBox ? (s.on === 'Reason in your own words' ? 'field' : s.on === 'BUTTON' ? 'button' : s.on) : '!' + s.on); }
    const back = []; for (let i = 0; i < 10; i++) { await page.keyboard.press('Shift+Tab'); s = await st(); back.push(s.inBox ? 'in' : '!' + s.on); }
    check('Tab and Shift+Tab stay inside the Not needed box and go round', walk.every(x => x[0] !== '!') && walk.filter(x => x === 'field').length >= 1 && back.every(x => x === 'in'), walk.join('|') + ' / ' + back.join('|'));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    // 5. Ctrl+Z is the newest Undo, except while he types
    await enter(A1); await page.keyboard.press('Enter'); await page.waitForTimeout(550); t = await T(A1);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200); const tz = await T(A1); s = await st();
    check('Ctrl+Z after closing with the keyboard undoes it, and the message goes', t.checked && !tz.checked && s.toasts === 0, brief(t) + ' -> ' + brief(tz) + ' ' + JSON.stringify(s));
    await page.keyboard.press('Control+z'); await page.waitForTimeout(120);
    check('Ctrl+Z with no message on the screen does nothing', !(await T(A1)).checked && errs.length === 0, errs.join(' / '));
    await enter(A1); await page.keyboard.press('Enter'); await page.waitForTimeout(550);
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await page.keyboard.press('/'); await page.waitForSelector('.find input'); await page.keyboard.type('abc'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150); t = await T(A1);
    check('Ctrl+Z while typing in a field is the field\'s own undo: the task stays closed', t.checked && (await page.locator('.toast').count()) === 1, brief(t));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150); await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    await page.keyboard.press('Meta+z'); await page.waitForTimeout(200); t = await T(A1);
    check('after that typing, Cmd+Z outside the field does not reach back to the close (its Undo button still does)', t.checked && (await page.locator('.toast button[data-undo]').count()) === 1, brief(t));
    await undo('1 task completed'); t = await T(A1);
    await enter(A1); await page.keyboard.press('Enter'); await page.waitForTimeout(550); await page.keyboard.press('Meta+z'); await page.waitForTimeout(200); const tm = await T(A1);
    check('and right after a close Cmd+Z undoes it, like Ctrl+Z', !t.checked && !tm.checked, brief(t) + ' ' + brief(tm));
    await quiet();
    await page.keyboard.press('q'); await page.waitForSelector('.qa textarea, .qa input'); await page.keyboard.type('Zed test task'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const openMsg = await page.locator('.toast button', { hasText: 'Open' }).count(); await page.keyboard.press('Escape'); await page.waitForTimeout(150); await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    await page.keyboard.press('Control+z'); await page.waitForTimeout(200); s = await st(); t = await T('Zed test task');
    check('Ctrl+Z does not press a message button that is not an Undo', openMsg === 1 && s.detail === 0 && !!t, 'open buttons ' + openMsg + ' ' + JSON.stringify(s));
    await quiet();
    // 6. what a screen reader gets
    const PAR = 'Move to the new apartment';
    await enter(PAR);
    const ax = await page.evaluate(() => { const cc = document.querySelector('.cc'), pop = cc.closest('.pop'), d = cc.getAttribute('aria-describedby'), n = d && document.getElementById(d), chips = [...cc.querySelectorAll('.chip')], first = cc.querySelector('button.mi');
      return { role: cc.getAttribute('role'), label: cc.getAttribute('aria-label'), note: n ? n.textContent : null, popRole: pop.getAttribute('role'), group: cc.querySelector('.cc-why').getAttribute('role') + ':' + cc.querySelector('.cc-why').getAttribute('aria-label'),
        chips: chips.every(c => c.getAttribute('role') === 'menuitem' && /^Not needed because: /.test(c.getAttribute('aria-label'))), key: first.getAttribute('aria-keyshortcuts'), hint: first.querySelector('.kbd').closest('[aria-hidden]') ? 'hidden' : 'read', name: cc.querySelector('.cc-t').getAttribute('aria-hidden') }; });
    check('for a screen reader the card is one menu named after the task, the note is read with it, and each reason says what it is a reason for',
      ax.role === 'menu' && ax.label === 'Done or not needed: Move to the new apartment' && ax.note === 'Also closes its 2 open sub-tasks.' && !ax.popRole && ax.group === 'group:Not needed because' && ax.chips && ax.key === 'D' && ax.hint === 'hidden' && ax.name === 'true', JSON.stringify(ax));
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    // 7. the window changes its size while a card is open: the card closes and nothing is saved
    await enter(A1); await page.setViewportSize({ width: 1100, height: 700 }); await page.waitForTimeout(250); s = await st(); t = await T(A1);
    check('when the window changes its size the open card closes, saves nothing and gives the keyboard back to the circle', s.cc === 0 && !t.checked && /^Done or not needed: Return the library books/.test(s.on), JSON.stringify(s) + ' ' + brief(t));
    await page.keyboard.press('d'); await page.waitForTimeout(300); t = await T(A1);
    check('and no unseen card takes a key afterwards', !t.checked && (await st()).cc === 0, brief(t));
    // a change that leaves the card on its point does not close it (on a phone: the on-screen keyboard goes down and the window only grows)
    await enter(A1); const before = await page.evaluate(() => { const r = document.querySelector('.cc > .mi').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
    await page.setViewportSize({ width: 1100, height: 780 }); await page.waitForTimeout(250); s = await st();
    const afterR = await page.evaluate(() => { const b = document.querySelector('.cc > .mi'); if (!b) return null; const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
    check('a window that only grows taller leaves the card where it is, with the keyboard in it', s.cc === 1 && s.inCard && JSON.stringify(afterR) === JSON.stringify(before), JSON.stringify(s) + ' ' + JSON.stringify(before) + ' -> ' + JSON.stringify(afterR));
    await page.setViewportSize({ width: 1100, height: 240 }); await page.waitForTimeout(250); s = await st(); t = await T(A1);
    check('a window made so low that the card is cut closes it: nothing is saved', s.cc === 0 && !t.checked, JSON.stringify(s) + ' ' + brief(t));
    await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(250);
    // 8. a held key still repeats where it should: letters in a field, Backspace, new lines in a long text
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await page.keyboard.press('/'); await page.waitForSelector('.find input');
    await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'search-in');      // the field has the keyboard before the first key: a key pressed earlier would rightly not repeat into it
    await hold('a', 5); const held = await page.locator('#search-in').inputValue(); await hold('Backspace', 3); const cut = await page.locator('#search-in').inputValue();
    check('a letter held down in a field repeats, and so does Backspace', held === 'aaaaaa' && cut === 'aa', '"' + held + '" then "' + cut + '"');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    await page.keyboard.press('q'); await page.waitForSelector('.qa textarea, .qa input'); await page.waitForTimeout(150);
    const qaField = await page.evaluate(() => { const a = document.activeElement; return a ? a.tagName + (a.isContentEditable ? ' editable' : '') : 'none'; });
    await hold('z', 4); const qv = await page.evaluate(() => { const a = document.activeElement; return a ? (a.value != null ? a.value : a.textContent) : null; });
    check('the key that opened quick add does not run on into it, and a letter held down afterwards repeats there', qv === 'zzzzz', qaField + ' "' + qv + '"');
    const openTasks = await page.evaluate(() => window.__yk.S.tasks.size); await hold('Enter', 5); await page.waitForTimeout(300);
    const added = (await page.evaluate(() => window.__yk.S.tasks.size)) - openTasks;
    check('Enter held down in quick add adds the task once', added === 1 && !!(await T('zzzzz')), 'added ' + added);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); await quiet();
    check('no page errors (keys, second round)', errs.length === 0, errs.slice(0, 6).join('\n     '));
    await ctx.close();
    // a narrow window on a computer: the box takes the keyboard there too, and Tab stays in it
    const nw = await open(browser, { viewport: { width: 600, height: 800 } }), pg = nw.page;
    await pg.goto(PAGE + '#inbox'); await pg.waitForSelector('.vh h1'); await pg.waitForTimeout(200);
    const kn = pg.locator('.task', { hasText: A1 }).first().locator('.chk'); await kn.scrollIntoViewIfNeeded(); await kn.focus(); await pg.keyboard.press('Enter'); await pg.waitForSelector('.cc'); await pg.waitForTimeout(80);
    for (let i = 0; i < 12; i++) await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.nn-dlg'); await pg.waitForTimeout(200);
    const nf = await pg.evaluate(() => document.activeElement && document.activeElement.id); await pg.keyboard.type('dnr DNR /q'); const nvl = await pg.locator('#nn-why').inputValue();
    const nwalk = []; for (let i = 0; i < 10; i++) { await pg.keyboard.press('Tab'); nwalk.push(await pg.evaluate(() => { const d = document.querySelector('.nn-dlg'); return !!d && d.contains(document.activeElement); })); }
    check('narrow window on a computer: the box for his own words has the keyboard, typing lands in it, and Tab stays in the box', nf === 'nn-why' && nvl === 'dnr DNR /q' && nwalk.every(Boolean), nf + ' "' + nvl + '" ' + nwalk.join(','));
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(150);
    check('no page errors (narrow window, second round)', nw.errs.length === 0, nw.errs.slice(0, 6).join('\n     '));
    await nw.ctx.close();
    // a low window: the card scrolls inside, and the line that has the keyboard is always in sight
    for (const [w, hgt] of [[700, 360], [1280, 330]]) {
      const lw = await open(browser, { viewport: { width: w, height: hgt } }), lp = lw.page;
      await lp.goto(PAGE + '#inbox'); await lp.waitForSelector('.vh h1'); await lp.waitForTimeout(200);
      const seenAll = async key => { const out = []; for (let i = 0; i < 9; i++) { await lp.keyboard.press(key); out.push(await lp.evaluate(() => { const a = document.activeElement, p = a.closest('.pop'), r = a.getBoundingClientRect(), q = p.getBoundingClientRect(), h = p.querySelector('.cc-h').getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { on: (a.querySelector('.tx') || a).textContent, full: r.top >= Math.max(q.top, 0) - 0.5 && r.bottom <= Math.min(q.bottom, innerHeight) + 0.5 && (r.top >= h.bottom - 0.5 || h.top > r.bottom), hit: !!hit && a.contains(hit), scrolls: p.scrollHeight > p.clientHeight + 1 }; })); } return out; };
      const k2 = lp.locator('.task .chk').nth(1); await k2.focus(); await lp.keyboard.press('Enter'); await lp.waitForSelector('.cc'); await lp.waitForTimeout(100);
      const down = await seenAll('ArrowDown'), up = await seenAll('ArrowUp'), tab = await seenAll('Tab');
      const all = [...down, ...up, ...tab], badL = all.filter(x => !x.full || !x.hit).map(x => x.on);
      check('low window ' + w + 'x' + hgt + ': the card scrolls inside, and every line the arrows or Tab reach is fully in sight', all.some(x => x.scrolls) && badL.length === 0 && down[down.length - 1].on === 'Other…' && up[up.length - 1].on === 'Done', 'hidden: ' + badL.join(', ') + ' / ' + down.map(x => x.on).join('|'));
      await lp.keyboard.press('Escape'); await lp.waitForTimeout(120);
      // a circle low in the window: the card opens upward and starts at its lower end; walking up must bring the reasons into sight
      // (at about 62% of the window height neither side has room for the whole card: it opens upward and scrolls)
      const low = await lp.evaluate(() => { const k = [...document.querySelectorAll('.task')].find(r => r.textContent.includes('Pay the phone bill')).querySelector('.chk'); let e = k.closest('.task'); while (e && e !== document.body) { const c = getComputedStyle(e); if (/(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 4) break; e = e.parentElement; } if (!e || e === document.body) e = document.scrollingElement;
        const r = k.getBoundingClientRect(); e.scrollTop += (r.top + r.height / 2) - innerHeight * 0.62; k.focus({ preventScroll: true }); const q = k.getBoundingClientRect(); return k.getAttribute('aria-label') + ' at ' + Math.round(q.top + q.height / 2); });
      await lp.keyboard.press('Enter'); await lp.waitForSelector('.cc'); await lp.waitForTimeout(100);
      const isUp = await lp.evaluate(() => !!document.querySelector('.pop.up')), upw = await seenAll('ArrowUp'), badU = upw.filter(x => !x.full || !x.hit).map(x => x.on);
      check('low window ' + w + 'x' + hgt + ': the same on a card that opened upward', isUp && upw.some(x => x.scrolls) && badU.length === 0 && upw[upw.length - 1].on === 'Plan changed', 'up ' + isUp + ' hidden: ' + badU.join(', ') + ' / ' + upw.map(x => x.on).join('|') + ' (' + low + ')');
      await lp.keyboard.press('Escape'); await lp.waitForTimeout(120);
      check('no page errors (low window ' + w + 'x' + hgt + ')', lw.errs.length === 0, lw.errs.slice(0, 6).join('\n     '));
      await lw.ctx.close();
    }
  }
  if (only === 'all' || only === 'closelow') {
    // ---- Placement and touch, second round: windows so low that the styles cut the card before it is placed, the head of
    //      the card (name and note) on a card that scrolls, the real size of the tap areas, a message and the Not needed
    //      box, and a phone that is turned while a card is open.
    const mk = async (w, hgt, touch) => { const o = await open(browser, touch ? { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: hgt } }); await o.page.goto(PAGE + '#inbox'); await o.page.waitForSelector('.vh h1'); await o.page.waitForTimeout(200); return o; };
    const tools = (page, touch) => {
      const point = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? { checked: !!t.checked, as: t.closedAs || null, why: t.closedWhy || null } : null; }, c);
      // scrolls the list until the circle of the named task is `y` px from the top (a negative y counts from the bottom edge); null when it cannot be tapped there
      const place = (name, y) => page.evaluate(([name, y]) => { const row = [...document.querySelectorAll('.task')].find(r => r.querySelector('.t-content').textContent === name), k = row.querySelector('.chk'); let e = row;
        while (e && e !== document.body) { const c = getComputedStyle(e); if (/(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 4) break; e = e.parentElement; } if (!e || e === document.body) e = document.scrollingElement;
        const want = y < 0 ? innerHeight + y : y; let r = k.getBoundingClientRect(); e.scrollTop += (r.top + r.height / 2) - want; r = k.getBoundingClientRect();
        const x = r.left + r.width / 2, cy = r.top + r.height / 2, hit = document.elementFromPoint(x, cy); return hit && k.contains(hit) ? { x, y: cy } : null; }, [name, y]);
      // what the card looks like right now, seen from the point that was tapped
      const look = xy => page.evaluate(([x, y]) => { const cc = document.querySelector('.cc'); if (!cc) return null; const pop = cc.closest('.pop'), q = pop.getBoundingClientRect(), hit = document.elementFromPoint(x, y), b = hit && hit.closest('button'), f = cc.querySelector('button.mi'), fr = f.getBoundingClientRect();
        const inSight = el => { if (!el) return null; const r = el.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= Math.max(q.top, 0) - 0.5 && r.bottom <= Math.min(q.bottom, innerHeight) + 0.5 && !!h && el.contains(h); };
        return { under: b ? (b.querySelector('.tx') || b).textContent : (hit ? String(hit.className) : 'nothing'), first: f.querySelector('.tx').textContent, margin: Math.round(Math.min(y - fr.top, fr.bottom - y)), up: pop.classList.contains('up'), scrolls: pop.scrollHeight > pop.clientHeight + 1,
          name: inSight(cc.querySelector('.cc-t')), note: inSight(cc.querySelector('.cc-note')), noteText: cc.querySelector('.cc-note') ? cc.querySelector('.cc-note').textContent : '', box: [Math.round(q.top), Math.round(q.bottom)], onScreen: q.top >= -0.5 && q.bottom <= innerHeight + 0.5 }; }, xy);
      const esc = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('.cc', { state: 'detached' }); };
      const undo = async () => { const u = page.locator('.toast button', { hasText: 'Undo' }).last(); if (await u.count()) { if (touch) await u.tap(); else await u.click(); } await page.waitForTimeout(200); };
      return { point, T, place, look, esc, undo };
    };
    const PAR = 'Move to the new apartment', PLAIN = 'Fix the broken bike light';
    // 1. windows lower than the card: the styles cut the card before it is placed. "Done" must still be under the pointer.
    for (const [w, hgt, touch, name] of [[800, 280, true, PAR], [1000, 240, false, PAR], [800, 270, true, PLAIN], [1280, 236, false, PLAIN], [900, 290, true, PAR], [1280, 256, false, PAR]]) {
      const { ctx, page, errs } = await mk(w, hgt, touch), { point, T, place, look, esc, undo } = tools(page, touch), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ';
      const bad = []; let tried = 0, ups = 0, scrolls = 0;
      for (const off of [-12, -20, -28, -36, -60, -100, 100, 60]) {
        const c = await place(name, off); if (!c) continue;
        await point(c.x, c.y); await page.waitForSelector('.cc', { timeout: 4000 }); await page.waitForTimeout(60);
        const k = await look([c.x, c.y]); tried++; if (k.up) ups++; if (k.scrolls) scrolls++;
        if (k.under !== 'Done' || k.first !== 'Done' || k.margin < 5 || k.name !== true || (name === PAR && k.note !== true)) bad.push(JSON.stringify({ at: Math.round(c.y), ...k }));
        await esc();
      }
      check(P + 'a window lower than the card: at every height tried (' + tried + ', ' + ups + ' upward, ' + scrolls + ' scrolling) "Done" is under the pointer, with the name' + (name === PAR ? ' and the note' : '') + ' in sight', tried >= 5 && ups >= 2 && scrolls === tried && bad.length === 0, bad.slice(0, 3).join('\n     '));
      const c = await place(name, -20);
      await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(60); await point(c.x, c.y); await page.waitForTimeout(450);
      const t = await T(name), kid = name === PAR ? await T('Book the moving van') : null, msg = (await page.locator('.toast').allTextContents()).join(' | ');
      check(P + 'two taps on the same spot 20px above the bottom edge mean "Done"' + (name === PAR ? ', for the task and its sub-tasks' : ''), !!t && t.checked && t.as === 'done' && (!kid || (kid.checked && kid.as === 'done')), JSON.stringify(t) + ' ' + msg);
      await undo();
      check(P + 'no page errors (low window)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // 2. a card that opens upward and has to scroll: its head stays in sight, and it takes the side with more room
    for (const [w, hgt, touch] of [[667, 375, true], [640, 360, true], [844, 390, true], [568, 320, true], [1280, 330, false]]) {
      const { ctx, page, errs } = await mk(w, hgt, touch), { point, T, place, look, esc, undo } = tools(page, touch), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ';
      const c = await place(PAR, Math.round(hgt * 0.62));
      await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(60); const k = await look([c.x, c.y]);
      check(P + 'a parent at 62% of the height: the card opens upward and scrolls, "Done" is under the pointer, and the name and the note are in sight', k.up && k.scrolls && k.under === 'Done' && k.name === true && k.note === true && k.noteText === 'Also closes its 2 open sub-tasks.', JSON.stringify(k));
      if (hgt === 375) await shot(page, 'nn-p-16-note-sideways');
      await point(c.x, c.y); await page.waitForTimeout(450); const t = await T(PAR);
      check(P + 'and the second tap there closes it as done', !!t && t.checked && t.as === 'done', JSON.stringify(t));
      await undo();
      // higher up the room below is the larger one: the card opens downward there
      const hi = await place(PAR, Math.round(hgt * 0.3));
      if (hi) { await point(hi.x, hi.y); await page.waitForSelector('.cc'); await page.waitForTimeout(60); const k2 = await look([hi.x, hi.y]);
        check(P + 'at 30% of the height the larger room is below: the card opens downward', !k2.up && k2.under === 'Done' && k2.name === true && k2.note === true, JSON.stringify(k2)); await esc(); }
      else check(P + 'at 30% of the height the larger room is below: the card opens downward', false, 'circle not tappable');
      check(P + 'no page errors (head in sight)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    {
      // on a screen with room, low in the window: upward without scrolling, the note right under the name, above the lines
      const { ctx, page, errs } = await mk(412, 915, true), { point, place, look, esc } = tools(page, true);
      const c = await place(PAR, -120); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(60); const k = await look([c.x, c.y]);
      const ord = await page.evaluate(() => { const y = s => Math.round(document.querySelector(s).getBoundingClientRect().top); return [y('.cc .cc-t'), y('.cc .cc-note'), y('.cc .cc-why'), y('.cc > .mi:nth-of-type(2)'), y('.cc > .mi')]; });
      check('phone 412x915, a parent low on the screen: upward, nothing scrolls, and from the top it reads name, note, reasons, "Not needed", "Done"', k.up && !k.scrolls && k.under === 'Done' && k.note === true && ord.every((v, i) => i === 0 || v > ord[i - 1]), JSON.stringify(k) + ' ' + ord.join('<'));
      await esc(); check('no page errors (upward with a note)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
    }
    // 3. the real size of what a finger can hit: 44px for every line and every reason, on a phone and on a wide touch screen
    for (const [w, hgt] of [[412, 915], [1024, 768], [844, 390]]) {
      const { ctx, page, errs } = await mk(w, hgt, true), { point, place, esc } = tools(page, true), P = 'touch ' + w + 'x' + hgt + ': ';
      const c = await place(PLAIN, Math.round(hgt * 0.35)); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
      const sz = await page.evaluate(() => { const cc = document.querySelector('.cc'), pop = cc.closest('.pop'); pop.scrollTop = pop.scrollHeight;       // bring the reasons into sight where the card scrolls
        const span = b => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, cy = r.top + r.height / 2, q = pop.getBoundingClientRect(); let up = 0, dn = 0;
          while (up < 40 && cy - up - 1 > q.top && b.contains(document.elementFromPoint(x, cy - up - 1))) up++; while (dn < 40 && cy + dn + 1 < q.bottom && b.contains(document.elementFromPoint(x, cy + dn + 1))) dn++; return up + dn + 1; };
        return { lines: [...cc.querySelectorAll(':scope > button.mi')].map(b => Math.round(b.getBoundingClientRect().height)), chips: [...cc.querySelectorAll('.chip')].map(b => [b.textContent, span(b)]), coarse: matchMedia('(pointer:coarse)').matches }; });
      check(P + 'every line is 44px high and every reason takes taps on at least 44px', sz.coarse && sz.lines.every(h => h >= 44) && sz.chips.length === 6 && sz.chips.every(c => c[1] >= 44), JSON.stringify(sz));
      await esc(); check(P + 'no page errors (tap areas)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
    }
    {
      // 4. search on a touch screen: closing a result does not put the cursor back into the search box (that would raise the on-screen keyboard)
      const { ctx, page, errs } = await mk(412, 915, true), { T } = tools(page, true);
      await page.evaluate(() => window.__yk.UI.search()); await page.waitForSelector('.find input'); await page.locator('#search-in').fill('library books'); await page.waitForTimeout(200);
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      const fc = await page.locator('.find-l .chk').first().boundingBox(); await page.touchscreen.tap(fc.x + fc.width / 2, fc.y + fc.height / 2); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
      await page.touchscreen.tap(fc.x + fc.width / 2, fc.y + fc.height / 2); await page.waitForTimeout(500);
      const t = await T('Return the library books'), on = await page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'BODY' : a.id || a.tagName; });
      check('search on a touch screen: after closing a result the search stays open and the cursor is not put back into the search box', !!t && t.checked && t.as === 'done' && (await page.locator('.find').count()) === 1 && on !== 'search-in', JSON.stringify(t) + ' keyboard on ' + on);
      check('no page errors (search on touch)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
    }
    // 5. a message about the task closed before must not lie on the Not needed box either, or take a tap meant for it
    for (const [w, hgt] of [[667, 375], [360, 640], [320, 568]]) {
      const { ctx, page, errs } = await mk(w, hgt, true), { point, T, place, undo } = tools(page, true), P = 'touch ' + w + 'x' + hgt + ': ';
      const a = await place('Ask the bank about the wire limit', Math.round(hgt * 0.45)); await point(a.x, a.y); await page.waitForSelector('.cc'); await point(a.x, a.y); await page.waitForTimeout(450);
      const shown = await page.locator('.toast').count();
      const b = await place(PLAIN, Math.round(hgt * 0.45)); await point(b.x, b.y); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
      await page.evaluate(() => { const p = document.querySelector('.pop'); p.scrollTop = p.scrollHeight; }); await page.locator('.cc .chip', { hasText: 'Other' }).tap(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(200);
      const cov = await page.evaluate(() => [...document.querySelectorAll('.nn-dlg button, .nn-dlg input')].filter(e => { const r = e.getBoundingClientRect(); return ![[0.5, 0.5], [0.15, 0.3], [0.85, 0.7]].every(([fx, fy]) => { const h = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); return h && e.contains(h); }); }).map(e => e.textContent || e.id));
      await page.locator('.nn-dlg .chip', { hasText: 'Duplicate' }).tap(); await page.waitForTimeout(150);
      const pressed = await page.locator('.nn-dlg .chip', { hasText: 'Duplicate' }).getAttribute('aria-pressed'), ta = await T('Ask the bank about the wire limit');
      check(P + 'with a message still on the screen, every button of the Not needed box can be tapped, and a tap on a reason marks it and undoes nothing', shown === 1 && (await page.locator('.toast').count()) === 1 && cov.length === 0 && pressed === 'true' && !!ta && ta.checked && ta.as === 'done', 'covered: ' + JSON.stringify(cov) + ' pressed ' + pressed + ' ' + JSON.stringify(ta));
      if (hgt === 375) await shot(page, 'nn-p-17-box-message');
      await page.locator('.nn-dlg button', { hasText: 'Mark not needed' }).tap(); await page.waitForTimeout(300); const tb = await T(PLAIN);
      check(P + 'and saving the box closes its task as not needed with that reason', !!tb && tb.checked && tb.as === 'notneeded' && tb.why === 'Duplicate', JSON.stringify(tb));
      check(P + 'no page errors (box and message)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
    }
    {
      // 6. the phone is turned while a card is open: the card closes instead of staying where nobody sees it
      const { ctx, page, errs } = await mk(412, 915, true), { point, T, place } = tools(page, true);
      const c = await place(PAR, -60); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(80);
      await page.setViewportSize({ width: 915, height: 412 }); await page.waitForTimeout(300);
      const left = await page.evaluate(() => ({ cards: document.querySelectorAll('.cc').length, layers: document.querySelectorAll('.popwrap').length })); await page.keyboard.press('d'); await page.waitForTimeout(300); const t = await T(PAR);
      check('a phone turned sideways while a card is open: the card closes, no unseen layer is left, and nothing is saved', left.cards === 0 && left.layers === 0 && !!t && !t.checked, JSON.stringify(left) + ' ' + JSON.stringify(t));
      check('no page errors (turning the phone)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
    }
  }
  if (only === 'all' || only === 'closephone') {
    // ---- The same on a phone, down to a very small one: reachable by touch, and nothing cut off.
    for (const [w, hgt] of [[412, 915], [360, 640]]) {
      const { ctx, page, errs } = await open(browser, { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true });
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
      const brief = t => JSON.stringify(t && { checked: t.checked, as: t.closedAs, why: t.closedWhy, by: t.closedBy });
      const fits = sel => page.evaluate(s => { const e = [...document.querySelectorAll(s)].pop(); if (!e) return { ok: false, why: 'missing ' + s }; const r = e.getBoundingClientRect(), kids = [...e.querySelectorAll('button, input')].map(k => k.getBoundingClientRect());
        return { ok: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5 && kids.every(k => k.left >= r.left - 0.5 && k.right <= r.right + 0.5 && k.bottom <= r.bottom + 0.5) && document.documentElement.scrollWidth <= innerWidth, box: [r.left, r.top, r.right, r.bottom].map(Math.round).join(','), vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth }; }, sel);
      const P = 'phone ' + w + 'x' + hgt + ': ';
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
      let t, f;
      // long press on a task (the browser reports it as a context-menu event)
      await page.locator('.task', { hasText: 'Return the library books' }).first().dispatchEvent('contextmenu'); await page.waitForSelector('.pop.sheet .mi'); await page.waitForTimeout(250);
      f = await fits('.pop.sheet');
      check(P + 'a long press opens the menu as a sheet that fits the screen', f.ok && (await page.locator('.pop .mi .tx').allInnerTexts()).join('|').includes('Done|Not needed…|Delete') && (await page.locator('.detail').count()) === 0, JSON.stringify(f));
      await page.locator('.pop .mi', { hasText: 'Not needed' }).tap(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
      f = await fits('.nn-dlg');
      const chipH = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.nn-dlg .chip')].map(c => c.getBoundingClientRect().height)));
      check(P + 'the Not needed box fits, with reasons big enough to tap', f.ok && chipH >= 32 && (await page.evaluate(() => document.activeElement && document.activeElement.id)) !== 'nn-why', JSON.stringify(f) + ' chip ' + chipH);
      await page.locator('.nn-dlg .chip', { hasText: 'Someone else did it' }).tap(); await page.locator('.nn-dlg button[type=submit]').tap(); await page.waitForTimeout(200);
      t = await T('Return the library books');
      check(P + 'one tap on a reason, one on the button: closed as not needed', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Someone else did it', brief(t));
      // the circle: one tap shows both answers on the circle, a second tap on the same spot means done, a reason is one tap
      const tapAt = async (c, last) => { const k = last ? page.locator('.task .chk').nth(last) : page.locator('.task', { hasText: c }).first().locator('.chk'); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 }); if (!last) await k.evaluate(e => e.scrollIntoView({ block: 'center' })); const b = await k.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.touchscreen.tap(x, y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); return [x, y]; };
      const card = xy => page.evaluate(([x, y]) => { const c = document.querySelector('.cc'), f = c.querySelector('.mi').getBoundingClientRect(), i = c.querySelector('.mi .ic').getBoundingClientRect();
        return { rows: [...c.querySelectorAll('.mi .tx')].map(e => e.textContent).join('|'), first: c.querySelector('.mi .tx').textContent, under: x >= f.left && x <= f.right && y >= f.top && y <= f.bottom, onCircle: Math.abs(i.left + i.width / 2 - x) <= 1, up: !!document.querySelector('.pop.up'), sheet: !!document.querySelector('.pop.sheet'),
          rowH: Math.min(...[...c.querySelectorAll('.mi')].map(e => e.getBoundingClientRect().height)), chipH: Math.min(...[...c.querySelectorAll('.chip')].map(e => e.getBoundingClientRect().height)), name: c.querySelector('.cc-t').getBoundingClientRect().top < f.top }; }, xy);
      let xy = await tapAt('Buy a birthday card'), cd = await card(xy); f = await fits('.cc');
      t = await T('Buy a birthday card');
      check(P + 'one tap on the circle saves nothing and shows both answers on the circle', !t.checked && cd.rows === 'Done|Not needed' && cd.under && cd.onCircle && !cd.sheet && cd.name, JSON.stringify(cd));
      check(P + 'the card fits the screen, with lines and reasons big enough to tap', f.ok && cd.rowH >= 44 && cd.chipH >= 32, JSON.stringify(f) + ' ' + JSON.stringify(cd));
      if (w === 412) await shot(page, 'nn-p-12-circle');
      await page.touchscreen.tap(xy[0], xy[1]); await page.waitForTimeout(450);
      t = await T('Buy a birthday card'); f = await fits('.toast');
      check(P + 'a second tap on the same spot: done', !!t && t.checked && t.closedAs === 'done' && t.closedBy === 'you', brief(t));
      check(P + 'the message fits and offers Undo only', f.ok && (await page.locator('.toast').last().locator('button').allInnerTexts()).join('|') === 'Undo', JSON.stringify(f));
      await page.locator('.toast').last().locator('button', { hasText: 'Undo' }).tap(); await page.waitForTimeout(200);
      await tapAt('Buy a birthday card'); await page.locator('.cc .chip', { hasText: 'Too late' }).tap(); await page.waitForTimeout(450);
      t = await T('Buy a birthday card');
      check(P + 'one tap on the circle, one on a reason: not needed, with the reason', !!t && t.checked && t.closedAs === 'notneeded' && t.closedWhy === 'Too late', brief(t));
      // a task at the bottom edge: the card opens upward and "Done" is still under the finger
      const lastIx = await page.evaluate(() => { const ks = [...document.querySelectorAll('.task .chk')]; let n = 0; ks.forEach((k, i) => { if (k.getBoundingClientRect().bottom < innerHeight - 70) n = i; }); return n; });
      xy = await tapAt(null, lastIx); cd = await card(xy); f = await fits('.cc');
      check(P + 'at the bottom edge the card opens upward and "Done" stays under the finger', cd.up && cd.first === 'Done' && cd.under && cd.onCircle && f.ok && cd.name, JSON.stringify(cd) + ' ' + JSON.stringify(f));
      await page.touchscreen.tap(w - 20, 80); await page.waitForTimeout(150);
      check(P + 'a tap outside closes the card and opens nothing', (await page.locator('.cc').count()) === 0 && (await page.locator('.detail').count()) === 0);
      // the tallest version of the box: a repeating task, with a long name
      await page.evaluate(() => { const k = window.__yk, x = [...k.S.tasks.values()].find(v => v.content === 'Read the Bloomberg market wrap'); k.A.updateTask(x.id, { content: 'Read the Bloomberg market wrap and write three lines about what moved the yen and why it matters today' }); k.UI.notNeeded(x.id); });
      await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150); f = await fits('.nn-dlg');
      check(P + 'the box for a repeating task with a long name still fits', f.ok, JSON.stringify(f));
      await page.locator('.nn-dlg button', { hasText: 'Cancel' }).tap(); await page.waitForTimeout(100);
      // the task screen: status row
      await page.locator('.task', { hasText: 'Water the plants' }).first().tap(); await page.waitForSelector('.detail'); await page.locator('#dt-status').scrollIntoViewIfNeeded(); await page.locator('#dt-status').tap(); await page.waitForSelector('.pop.sheet .mi'); await page.waitForTimeout(250);
      f = await fits('.pop.sheet');
      check(P + 'the status row offers both ways to close, in a sheet that fits', f.ok && (await page.locator('.pop .mi .tx').allInnerTexts()).join('|') === 'Automatic|Not started|Ongoing|Waiting|Done|Not needed…', JSON.stringify(f));
      await page.locator('.pop .mi', { hasText: 'Not needed' }).tap(); await page.waitForSelector('.nn-dlg'); await page.locator('.nn-dlg button[type=submit]').tap(); await page.waitForTimeout(250);
      t = await T('Water the plants');
      check(P + 'the task screen shows the outcome at the top', !!t && t.closedAs === 'notneeded' && /^Not needed · /.test((await page.locator('.dt-out').innerText()).trim()), brief(t));
      // delete asks, with three buttons that stay inside the box
      await page.locator('.detail .ibtn[aria-label="More actions"]').tap(); await page.waitForSelector('.pop.sheet .mi'); await page.locator('.pop .mi', { hasText: 'Delete' }).tap(); await page.waitForSelector('.dlg[role=alertdialog]'); await page.waitForTimeout(150);
      f = await fits('.dlg[role=alertdialog]');
      check(P + 'the delete question fits (a closed task is only offered Cancel or Delete)', f.ok && (await page.locator('.dlg[role=alertdialog] button').allInnerTexts()).join('|') === 'Cancel|Delete', JSON.stringify(f));
      await page.locator('.dlg[role=alertdialog] button', { hasText: 'Cancel' }).tap(); await page.locator('.detail [aria-label="Close"]').tap(); await page.waitForTimeout(150);
      await page.evaluate(() => { const k = window.__yk; k.UI.openTask([...k.S.tasks.values()].find(v => v.content === 'Top up the transit card').id); }); await page.waitForSelector('.detail');
      await page.locator('.detail .ibtn[aria-label="More actions"]').tap(); await page.waitForSelector('.pop.sheet .mi'); await page.locator('.pop .mi', { hasText: 'Delete' }).tap(); await page.waitForSelector('.dlg[role=alertdialog]'); await page.waitForTimeout(150);
      f = await fits('.dlg[role=alertdialog]');
      check(P + 'the delete question of an open task fits with its three buttons', f.ok && (await page.locator('.dlg[role=alertdialog] button').allInnerTexts()).join('|') === 'Cancel|Not needed…|Delete', JSON.stringify(f));
      await page.locator('.dlg[role=alertdialog] button', { hasText: 'Cancel' }).tap(); await page.locator('.detail [aria-label="Close"]').tap(); await page.waitForTimeout(150);
      // the Closed list
      await nav(page, 'completed'); await page.waitForTimeout(150);
      const over = await page.evaluate(() => { const s = document.querySelector('.closed-f').getBoundingClientRect(); return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vw: document.querySelector('.view').scrollWidth, vc: document.querySelector('.view').clientWidth, right: Math.round(s.right), rows: document.querySelectorAll('.task').length }; });
      check(P + 'the Closed list has no sideways overflow and its filter fits', over.sw <= over.cw && over.vw <= over.vc && over.right <= w && over.rows >= 8, JSON.stringify(over));
      await shot(page, 'close-phone-' + w);
      check(P + 'no page errors', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
  }
  if (only === 'all' || only === 'closethird') {
    // ---- The third round: what the third independent check found. Keys that are held down, the undo shortcut, the
    //      card at the edges of the window and while the window changes, a question over a message, the history of a
    //      close that had no line, sub-tasks with their own outcome, and repeats that end.
    // ---- A. Keys: a key that is held down acts once, wherever it is pressed, and Ctrl+Z takes back the step made last.
    {
      const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
      const idOf = c => page.evaluate(x => [...window.__yk.S.tasks.values()].find(v => v.content === x).id, c);
      const shut = cs => Promise.all(cs.map(c => T(c).then(t => !!(t && t.checked))));
      const size = () => page.evaluate(() => window.__yk.S.tasks.size);
      const val = sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.value : null; }, sel);
      const n = sel => page.locator(sel).count();
      const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
      const blur = () => page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
      // every layer closed, one fresh Esc at a time
      const home = async () => { for (let i = 0; i < 6 && (await n('.popwrap, .dlg, .find, .qa, .detail')) > 0; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); } await blur(); };
      const hold = async (key, k) => { await page.keyboard.down(key); await page.waitForTimeout(500); for (let i = 0; i < (k || 4); i++) { await page.keyboard.down(key); await page.waitForTimeout(33); } await page.keyboard.up(key); await page.waitForTimeout(300); };
      // closes a task with the pointer: its circle, then the first line of the card
      const closeBy = async c => { const k = page.locator('.task', { hasText: c }).first().locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(450); };
      const hasKb = id => page.waitForFunction(i => document.activeElement && document.activeElement.id === i, id);
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
      const A = 'Send the signed housing form', B = 'Call the dentist to move the appointment', C = 'Reply to the professor about office hours', W = 'Water the plants', D = 'Clean the desk', L = 'Return the library books', F = 'Fix the broken bike light';
      let t, s, v;
      // 1. Enter held down where its first press took a suggestion
      await page.keyboard.press('q'); await hasKb('qa-name'); let n0 = await size();
      await page.keyboard.type('Held enter probe #Inb'); await page.waitForTimeout(150); const sug = await n('.qa .menu .mi');
      await hold('Enter'); v = await val('#qa-name');
      check('Enter held down on a suggestion in quick add takes the suggestion and adds nothing', sug >= 1 && (await size()) === n0 && v === 'Held enter probe #Inbox ', 'suggestions ' + sug + ', added ' + ((await size()) - n0) + ', field ' + JSON.stringify(v));
      await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      check('a fresh Enter then adds the task, once', (await size()) === n0 + 1 && !!(await T('Held enter probe')), 'added ' + ((await size()) - n0));
      await home(); await quiet();
      // 2. Esc held down closes one layer
      await page.evaluate(i => window.__yk.UI.openTask(i), await idOf(F)); await page.waitForSelector('#dt-comment'); await page.click('#dt-comment'); await page.keyboard.type('half a comment');
      await page.click('.detail .dt-top .chk'); await page.waitForSelector('.pop .cc'); await hold('Escape', 3);
      check('Esc held down closes the card only: the task screen and the half-written comment stay', (await n('.cc')) === 0 && (await n('.detail')) === 1 && (await val('#dt-comment')) === 'half a comment', 'card ' + (await n('.cc')) + ' task screen ' + (await n('.detail')) + ' comment ' + JSON.stringify(await val('#dt-comment')));
      await home();
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('Text that took a while'); await page.click('.qa .pills .pill >> nth=1'); await page.waitForSelector('.pop'); await hold('Escape', 3);
      check('Esc held down closes a menu only: quick add and its text stay', (await n('.pop')) === 0 && (await val('#qa-name')) === 'Text that took a while', 'menu ' + (await n('.pop')) + ' field ' + JSON.stringify(await val('#qa-name')));
      await home();
      // 3. Ctrl+Z held down takes back one step; with Shift or Alt it is not this shortcut
      for (const c of [A, B, C]) await closeBy(c);
      await page.keyboard.press('Control+Shift+z'); await page.keyboard.press('Control+Alt+z'); await page.waitForTimeout(150);
      check('Ctrl+Shift+Z and Ctrl+Alt+Z take nothing back', (await shut([A, B, C])).every(Boolean) && (await n('.toast')) === 3, JSON.stringify(await shut([A, B, C])));
      await page.keyboard.down('Control'); await hold('z'); await page.keyboard.up('Control'); await page.waitForTimeout(150);
      check('Ctrl+Z held down takes back one step, not every one on the screen', JSON.stringify(await shut([A, B, C])) === '[true,true,false]' && (await n('.toast')) === 2, JSON.stringify(await shut([A, B, C])) + ' messages ' + (await n('.toast')));
      await page.keyboard.press('Meta+z'); await page.waitForTimeout(150); const two = JSON.stringify(await shut([A, B, C]));
      await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
      check('each fresh press takes back the next one (Cmd+Z too)', two === '[true,false,false]' && JSON.stringify(await shut([A, B, C])) === '[false,false,false]', two + ' then ' + JSON.stringify(await shut([A, B, C])));
      await quiet();
      // 4. after a close made in search the field only holds the keyboard: Ctrl+Z takes the close back and eats no letter
      await page.keyboard.press('/'); await hasKb('search-in'); await page.keyboard.type('library'); const lid = await idOf(L); await page.waitForSelector('.find .chk[data-id="' + lid + '"]');
      await page.click('.find .chk[data-id="' + lid + '"]'); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(450);
      t = await T(L); const kbIn = await page.evaluate(() => document.activeElement && document.activeElement.id);
      await page.keyboard.press('Control+z'); await page.waitForTimeout(200); s = await T(L);
      check('Ctrl+Z after a close made in search takes it back and leaves the search text alone', t.checked && kbIn === 'search-in' && !s.checked && (await val('#search-in')) === 'library' && (await n('.toast')) === 0, 'closed ' + t.checked + ' -> ' + s.checked + ', keyboard in ' + kbIn + ', text ' + JSON.stringify(await val('#search-in')));
      await page.click('.find .chk[data-id="' + lid + '"]'); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(450);
      await page.keyboard.type('x'); await page.keyboard.press('Control+z'); await page.waitForTimeout(200); t = await T(L);
      check('once he has typed again, Ctrl+Z is the field\'s own undo: the task stays closed', t.checked && (await val('#search-in')) !== 'libraryx' && (await n('.toast')) === 1, 'closed ' + t.checked + ', text ' + JSON.stringify(await val('#search-in')));
      await home(); await page.keyboard.press('Control+z'); await page.waitForTimeout(200); t = await T(L);
      check('and after that typing Ctrl+Z does not reach back to the close, also outside the field; its Undo button still does', t.checked && (await n('.toast button[data-undo]')) === 1, 'closed ' + t.checked);
      await page.locator('.toast button[data-undo]').last().click(); await page.waitForTimeout(150); t = await T(L);
      check('the Undo button of that message takes it back', !t.checked, 'closed ' + t.checked);
      await quiet();
      // 5. while a row is still fading its message is not there yet: Ctrl+Z takes back nothing, not the close before it either
      await closeBy(W); await page.waitForTimeout(200);
      const dk = page.locator('.task', { hasText: D }).first().locator('.chk'); await dk.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(60);
      await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
      check('Ctrl+Z while the row is still fading takes back nothing: not the close before it either', JSON.stringify(await shut([W, D])) === '[true,true]' && (await n('.toast')) === 2, JSON.stringify(await shut([W, D])) + ' messages ' + (await n('.toast')));
      await page.keyboard.press('Control+z'); await page.waitForTimeout(150); const one = JSON.stringify(await shut([W, D]));
      await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
      check('a press after the fade takes back the newest close, the next press the one before', one === '[true,false]' && JSON.stringify(await shut([W, D])) === '[false,false]', one + ' then ' + JSON.stringify(await shut([W, D])));
      await quiet();
      // 6. a task was added since: the add is the step made last
      await closeBy(W); await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('Zed third task'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); await home();
      await page.keyboard.press('Control+z'); await page.waitForTimeout(200); t = await T(W);
      check('after a task was added, Ctrl+Z does not reach back to the close before it', t.checked && !!(await T('Zed third task')) && (await n('.detail')) === 0, 'closed ' + t.checked);
      await page.locator('.toast button[data-undo]').last().click(); await page.waitForTimeout(150); await quiet();
      // 7. a card or a question is open: Ctrl+Z leaves the message alone
      await closeBy(W); await dk.click(); await page.waitForSelector('.cc'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
      const underCard = (await T(W)).checked && (await n('.cc')) === 1; await page.keyboard.press('Escape'); await page.waitForTimeout(120);
      await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(D)); await page.waitForSelector('.nn-dlg'); await page.locator('.nn-dlg .chip').first().focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
      const underBox = (await T(W)).checked && (await n('.nn-dlg')) === 1; await page.keyboard.press('Escape'); await page.waitForTimeout(120);
      await page.evaluate(() => window.__yk.UI.confirm({ title: 'A question', text: 'x', onOk: () => {} })); await page.waitForSelector('.dlg[role=alertdialog]'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
      const underAsk = (await T(W)).checked; await page.keyboard.press('Escape'); await page.waitForTimeout(120); await blur();
      check('Ctrl+Z under an open card, under the Not needed box and under a question takes nothing back', underCard && underBox && underAsk, 'card ' + underCard + ' box ' + underBox + ' question ' + underAsk);
      await page.keyboard.press('Control+z'); await page.waitForTimeout(150); t = await T(W);
      check('with those closed again and nothing typed, Ctrl+Z takes the close back', !t.checked, 'closed ' + t.checked);
      await quiet();
      // 8. a task closed from its own task screen
      await page.evaluate(i => window.__yk.UI.openTask(i), await idOf(F)); await page.waitForSelector('.detail .dt-top .chk'); await page.click('.detail .dt-top .chk'); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(450);
      t = await T(F); await blur(); await page.keyboard.press('Control+z'); await page.waitForTimeout(200); s = await T(F);
      check('a task closed from its own task screen is taken back by Ctrl+Z', t.checked && !s.checked, 'closed ' + t.checked + ' -> ' + s.checked);
      await home(); await quiet();
      // 9. keys of an input method are never taken from a field, held down or not, and they save nothing
      await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(D)); await page.waitForSelector('#nn-why');
      const ime = sel => page.evaluate(q => { const el = document.querySelector(q); el.focus(); const mk = (rep, comp) => { const e = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, isComposing: comp, repeat: rep }); Object.defineProperty(e, 'keyCode', { get: () => 229 }); el.dispatchEvent(e); return e.defaultPrevented; }; return [mk(false, true), mk(true, true), mk(true, true), mk(false, false), mk(true, false)]; }, sel);
      v = await ime('#nn-why'); await page.waitForTimeout(150); t = await T(D);
      check('a key of an input method (also held down) is never taken from the field and saves nothing', v.every(x => x === false) && (await n('.nn-dlg')) === 1 && !t.checked, JSON.stringify(v) + ' box ' + (await n('.nn-dlg')) + ' closed ' + t.checked);
      // a reason button keeps the keyboard when it is pressed: Enter held down presses it once
      const chip = page.locator('.nn-dlg .chip').first(); await chip.focus(); const on0 = await chip.getAttribute('aria-pressed'); await hold('Enter', 5); const on1 = await chip.getAttribute('aria-pressed');
      await page.keyboard.press('Enter'); await page.waitForTimeout(100); const on2 = await chip.getAttribute('aria-pressed');
      check('Enter held down on a reason in the Not needed box picks it once', on0 !== on1 && on2 === on0, on0 + ' -> ' + on1 + ' -> ' + on2);
      await home();
      // the label field and the repeat field: the Enter that confirms composed text picks nothing
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('probe'); await page.click('.qa .pills .pill >> nth=2'); await page.waitForSelector('#label-find'); await page.click('#label-find');
      await page.evaluate(() => document.execCommand('insertText', false, 'にほ')); const lab0 = await page.evaluate(() => window.__yk.S.labels.size);
      v = await ime('#label-find'); await page.waitForTimeout(150);
      check('label field: the Enter that confirms composed text adds no label', (await val('#label-find')) === 'にほ' && (await page.evaluate(() => window.__yk.S.labels.size)) === lab0, 'field ' + JSON.stringify(await val('#label-find')) + ' labels ' + lab0 + ' -> ' + (await page.evaluate(() => window.__yk.S.labels.size)));
      await page.keyboard.press('Escape'); await page.waitForTimeout(120);
      await page.click('.qa .pills .pill >> nth=0'); await page.waitForSelector('#sch-in'); await page.locator('.pop button', { hasText: 'Repeat' }).click(); await page.waitForSelector('#rep-in'); await page.click('#rep-in');
      await page.fill('#rep-in', 'every 2 days'); v = await ime('#rep-in'); await page.waitForTimeout(150); const repStill = (await n('#rep-in')) === 1 && (await val('#rep-in')) === 'every 2 days';
      await page.keyboard.press('Enter'); await page.waitForTimeout(200); const pill = await page.locator('.qa .pills .pill').first().innerText();
      check('repeat field: the Enter that confirms composed text picks nothing; a plain Enter picks the repeat', repStill && (await n('#rep-in')) === 0 && !!pill, 'field stayed ' + repStill + ', then field ' + (await n('#rep-in')) + ', pill ' + JSON.stringify(pill));
      await home();
      // 10. a field that took the keyboard while a row was fading keeps it
      await dk.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(40);
      await page.keyboard.press('q'); await page.waitForSelector('#qa-name'); await page.waitForTimeout(450); await page.keyboard.type('typed while it faded');
      check('quick add opened while the row was fading keeps the keyboard: what is typed lands in it', (await val('#qa-name')) === 'typed while it faded' && (await T(D)).checked, JSON.stringify(await val('#qa-name')));
      await home(); await page.locator('.toast button[data-undo]').last().click(); await page.waitForTimeout(150); await quiet();
      check('no page errors (keys, third round)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // ---- B. Placement and resize: a card near the top of the window, the heights just above the card's own height,
    //      a window that only grows (the on-screen keyboard going down in search), and what a resize may close.
    {
      const mk = async (w, hgt, touch, hash) => { const o = await open(browser, touch ? { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: hgt } }); await o.page.goto(PAGE + '#' + (hash || 'inbox')); await o.page.waitForSelector('.vh h1'); await o.page.waitForTimeout(250); return o; };
      const tools = (page, touch) => {
        const point = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
        const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? { checked: !!t.checked, as: t.closedAs || null, due: t.due ? t.due.date : null } : null; }, c);
        // scrolls the list until the circle of the named task is `y` px from the top (a negative y counts from the lower edge); null when it cannot be tapped there
        const place = (name, y, sel) => page.evaluate(([name, y, sel]) => { const row = [...document.querySelectorAll(sel || '.task')].find(r => r.querySelector('.t-content').textContent === name), k = row.querySelector('.chk'); let e = row;
          while (e && e !== document.body) { const c = getComputedStyle(e); if (/(auto|scroll)/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 4) break; e = e.parentElement; } if (!e || e === document.body) e = document.scrollingElement;
          const want = y < 0 ? innerHeight + y : y; let r = k.getBoundingClientRect(); e.scrollTop += (r.top + r.height / 2) - want; r = k.getBoundingClientRect();
          const x = r.left + r.width / 2, cy = r.top + r.height / 2, hit = document.elementFromPoint(x, cy); return hit && k.contains(hit) ? { x, y: cy } : null; }, [name, y, sel]);
        // the card as it is seen from the point that was tapped
        const look = xy => page.evaluate(([x, y]) => { const cc = document.querySelector('.cc'); if (!cc) return null; const pop = cc.closest('.pop'), q = pop.getBoundingClientRect(), hit = document.elementFromPoint(x, y), b = hit && hit.closest('button');
          const inSight = el => { const r = el.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.top >= q.top - 0.5 && r.bottom <= q.bottom + 0.5 && !!h && el.contains(h); };
          const notes = [...cc.querySelectorAll('.cc-note > div')];
          return { under: b ? (b.querySelector('.tx') || b).textContent : (hit ? String(hit.className) : 'nothing'), top: Math.round(q.top), bottom: Math.round(q.bottom), low: pop.classList.contains('low'), up: pop.classList.contains('up'), scrolls: pop.scrollHeight > pop.clientHeight + 1,
            name: inSight(cc.querySelector('.cc-t')), notes: notes.length, notesSeen: notes.filter(inSight).length, inside: q.top >= -0.5 && q.bottom <= innerHeight + 0.5 }; }, xy);
        const esc = async () => { await page.keyboard.press('Escape'); await page.waitForSelector('.cc', { state: 'detached' }); };
        const undo = async () => { const u = page.locator('.toast button', { hasText: 'Undo' }).last(); if (await u.count()) { if (touch) await u.tap(); else await u.click(); } await page.waitForTimeout(200); };
        return { point, T, place, look, esc, undo };
      };
      const PAR = 'Move to the new apartment', PLAIN = 'Fix the broken bike light', LONG = 'every blue moon when the tide is high';
      // 1. a card with a long note, or with two notes, on a circle right under the top bar: the head has no room above the
      //    tapped point, so it lies below the lines. The whole card is inside the window, the name and every note in sight.
      for (const [w, hgt, touch] of [[412, 915, true], [1280, 800, false], [844, 390, true]]) {
        const { ctx, page, errs } = await mk(w, hgt, touch), { point, T, place, look, esc, undo } = tools(page, touch), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ';
        await page.evaluate(([a, b, s]) => { const k = window.__yk, id = c => [...k.S.tasks.values()].find(v => v.content === c).id; k.A.updateTask(id(a), { due: { date: null, time: null, string: s, recurring: true } }); k.A.updateTask(id(b), { due: { date: null, time: null, string: 'every blue moon', recurring: true } }); }, [PAR, PLAIN, LONG]);
        await page.waitForTimeout(200);
        const bar = await page.evaluate(() => { const t = document.querySelector('.topbar'); return t ? Math.round(t.getBoundingClientRect().bottom) : 56; });
        const bad = []; let tried = 0, lows = 0;
        for (const name of [PAR, PLAIN]) for (const gap of [12, 24, 40, 60, 90, 130]) {
          const c = await place(name, bar + gap); if (!c) continue; tried++;
          await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); const l = await look([c.x, c.y]); if (l.low) lows++;
          const want = name === PAR ? 2 : 1;
          if (!(l.under === 'Done' && l.inside && l.name && l.notes === want && l.notesSeen === want)) bad.push(name.slice(0, 4) + '@' + Math.round(c.y) + ' ' + JSON.stringify(l));
          // a resize event that changes no size leaves it open
          await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(120);
          if (!(await page.locator('.cc').count())) { bad.push(name.slice(0, 4) + '@' + Math.round(c.y) + ' closed by a resize event that changed nothing'); continue; }
          await esc();
        }
        check(P + 'a card with a long note or with two notes, right under the top bar, lies inside the window with its name and every note in sight and "Done" under the pointer', tried >= 8 && lows >= 2 && bad.length === 0, 'tried ' + tried + ', head below the lines in ' + lows + ' ' + bad.slice(0, 3).join(' | '));
        // the second tap on the same spot closes it for good, with its sub-tasks, as the notes said
        const c = await place(PAR, bar + 14); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); await point(c.x, c.y); await page.waitForTimeout(450);
        const t = await T(PAR), k1 = await T('Book the moving van');
        check(P + 'and a second tap on the same spot there means "Done"', !!t && t.checked && t.as === 'done' && k1.checked, JSON.stringify(t));
        await undo();
        check(P + 'no page errors (card under the top bar)', errs.length === 0, errs.slice(0, 6).join('\n     '));
        await ctx.close();
      }
      // 2. window heights just above the card's own height, with the circle at the lower edge: the styles must not cut the
      //    card shorter than the placing reckoned with. "Done" is under the pointer and the second tap saves.
      for (const [w, touch, name, hs] of [[1280, false, PLAIN, [242, 244, 246, 248, 250, 252]], [1280, false, PAR, [264, 266, 268, 270, 272, 274]], [768, true, PLAIN, [284, 286, 288, 290, 292, 294]]]) {
        const bad = []; let tried = 0;
        for (const hgt of hs) {
          const { ctx, page, errs } = await mk(w, hgt, touch), { point, T, place, look, undo } = tools(page, touch);
          for (const [off, dy] of [[-12, 0], [-12, 7], [-18, 0], [-18, -6]]) {
            const c = await place(name, off); if (!c) continue; tried++;
            await point(c.x, c.y + dy); await page.waitForTimeout(200); const l = await look([c.x, c.y + dy]);
            if (!l || l.under !== 'Done') { bad.push(hgt + '@' + off + '+' + dy + ' ' + JSON.stringify(l)); if (l) await page.keyboard.press('Escape'); await page.waitForTimeout(100); continue; }
            await point(c.x, c.y + dy); await page.waitForTimeout(450); const t = await T(name);
            if (!(t.checked && t.as === 'done')) bad.push(hgt + '@' + off + '+' + dy + ' second tap saved nothing');
            await undo(); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
          }
          if (errs.length) bad.push(hgt + ' page errors ' + errs[0]);
          await ctx.close();
        }
        check((touch ? 'touch ' : 'mouse ') + w + ' wide, heights ' + hs[0] + ' to ' + hs[hs.length - 1] + ' (just above the card\'s height), circle at the lower edge: "Done" is under the pointer and the second tap saves', tried >= 12 && bad.length === 0, 'tried ' + tried + ' ' + bad.slice(0, 3).join(' | '));
      }
      // 3. search on a phone: the on-screen keyboard goes down after the tap, so the window only grows and the result moves.
      //    The card stays where the finger is, and the second tap on the same spot means "Done"; the search stays open.
      for (const [w, h0, h1, touch] of [[412, 615, 915, true], [412, 480, 915, true], [1280, 500, 800, false]]) {
        const { ctx, page, errs } = await mk(w, h0, touch), { point, T, look } = tools(page, touch), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + h0 + ' -> ' + h1 + ': ';
        await page.evaluate(() => window.__yk.UI.search()); await page.waitForSelector('#search-in'); await page.locator('#search-in').fill('library'); await page.waitForSelector('.find .chk');
        const r = await page.locator('.find .chk').first().boundingBox(), xy = [r.x + r.width / 2, r.y + r.height / 2];
        await point(xy[0], xy[1]); await page.waitForSelector('.cc'); await page.waitForTimeout(120); const a = await look(xy);
        await page.setViewportSize({ width: w, height: h1 }); await page.waitForTimeout(300); const b = await look(xy);
        const moved = await page.locator('.find .chk').first().boundingBox();
        await point(xy[0], xy[1]); await page.waitForTimeout(450); const t = await T('Return the library books');
        check(P + 'a card on a search result stays when the window only grows, and the second tap on the same spot means "Done"; the search stays open',
          !!a && a.under === 'Done' && !!b && b.under === 'Done' && Math.abs((moved.y + moved.height / 2) - xy[1]) > 4 && t.checked && t.as === 'done' && (await page.locator('.find').count()) === 1, JSON.stringify(a) + ' -> ' + JSON.stringify(b) + ' circle y ' + Math.round(xy[1]) + ' -> ' + Math.round(moved.y + moved.height / 2) + ' ' + JSON.stringify(t));
        check(P + 'no page errors (search, window grows)', errs.length === 0, errs.slice(0, 6).join('\n     '));
        await ctx.close();
      }
      // 4. what a change of size closes: the width alone; a height that got smaller and moved the circle; a card cut more than
      //    its placing allowed. And what it does not: a resize event with nothing changed, a window that only grew.
      {
        const { ctx, page, errs } = await mk(1280, 800, false), { point, T, place, look, esc } = tools(page, false);
        const openOn = async (name, y) => { const c = await place(name, y); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); return c; };
        const cards = () => page.locator('.cc').count();
        await openOn(PLAIN, 300); await page.setViewportSize({ width: 1180, height: 800 }); await page.waitForTimeout(250);
        check('a change of the width alone closes the open card: nothing is saved', (await cards()) === 0 && !(await T(PLAIN)).checked, 'cards ' + (await cards()));
        await openOn(PLAIN, 300); await page.setViewportSize({ width: 1180, height: 900 }); await page.waitForTimeout(250); const grew = await cards();
        await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(150);
        check('a window that only grows taller, and a resize event that changes nothing, leave the card open', grew === 1 && (await cards()) === 1, 'after growing ' + grew + ', after the empty event ' + (await cards()));
        await esc(); await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(250);
        // in search the result list hangs on the window height: a lower window moves the circle away from under the card
        await page.keyboard.press('/'); await page.waitForSelector('#search-in'); await page.locator('#search-in').fill('library'); await page.waitForSelector('.find .chk');
        let r = await page.locator('.find .chk').first().boundingBox(); await point(r.x + r.width / 2, r.y + r.height / 2); await page.waitForSelector('.cc'); await page.waitForTimeout(120);
        await page.setViewportSize({ width: 1280, height: 700 }); await page.waitForTimeout(250); const r2 = await page.locator('.find .chk').first().boundingBox();
        check('a window that got lower and moved the circle away closes the card: nothing is saved', (await cards()) === 0 && Math.abs(r2.y - r.y) > 4 && !(await T('Return the library books')).checked && (await page.locator('.find').count()) === 1, 'cards ' + (await cards()) + ', circle y ' + Math.round(r.y) + ' -> ' + Math.round(r2.y));
        await page.keyboard.press('Escape'); await page.waitForTimeout(150); await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(250);
        check('no page errors (resize)', errs.length === 0, errs.slice(0, 6).join('\n     '));
        await ctx.close();
      }
      // 5. Upcoming: "Done this time" moves the task to another day. A choice made with the pointer leaves the list where
      //    it is; one made with the keyboard puts the keyboard on the next task and does not throw the list to that day.
      for (const [w, hgt, touch] of [[1280, 700, false], [412, 915, true]]) {
        const { ctx, page, errs } = await mk(w, hgt, touch, 'upcoming'), { point, T } = tools(page, touch), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ', REP = 'Stretch for ten minutes';
        const top = () => page.evaluate(() => document.querySelector('.view').scrollTop);
        const kb = () => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'BODY' : (a.getAttribute('aria-label') || a.tagName); });
        const k = page.locator('.task, .card', { hasText: REP }).first().locator('.chk'); await k.scrollIntoViewIfNeeded(); const top0 = await top(), bb = await k.boundingBox();
        await point(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForSelector('.cc'); await page.waitForTimeout(120); const line = await page.locator('.cc > .mi .tx').first().innerText();
        await point(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(500); const t = await T(REP), top1 = await top(), on = await kb();
        check(P + 'Upcoming, "Done this time" with the pointer: the task moves to tomorrow, the list stays where it is and the keyboard is not sent after the task', line === 'Done this time' && t.due === '2026-11-11' && Math.abs(top1 - top0) < 2 && on === 'BODY', line + ' ' + t.due + ' scroll ' + top0 + ' -> ' + top1 + ' keyboard ' + on);
        if (!touch) {
          await page.locator('.toast button', { hasText: 'Undo' }).last().click(); await page.waitForTimeout(200); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
          const all = await page.evaluate(() => [...document.querySelectorAll('.task .chk, .card .chk')].map(c => c.getAttribute('aria-label'))), next = all[all.findIndex(x => x.includes(REP)) + 1];
          await k.scrollIntoViewIfNeeded(); await k.focus(); const top2 = await top(); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(100); await page.keyboard.press('d'); await page.waitForTimeout(400);
          const t2 = await T(REP), top3 = await top(), on2 = await kb();
          check(P + 'Upcoming, "Done this time" with the keyboard: the keyboard goes to the next task and the list is not thrown to tomorrow', t2.due === '2026-11-11' && Math.abs(top3 - top2) < 2 && on2 === next, t2.due + ' scroll ' + top2 + ' -> ' + top3 + ' keyboard ' + on2 + ' expected ' + next);
        }
        check(P + 'no page errors (Upcoming)', errs.length === 0, errs.slice(0, 6).join('\n     '));
        await ctx.close();
      }
      // What the fourth independent check found about placing.
      // (a) A card on a circle at the lower edge reaches a few px below the window (the placing rule lets it, so that its
      //     line stays under the pointer). A resize event that changes nothing leaves it, and the second click saves "Done".
      {
        const { ctx, page, errs } = await mk(1280, 400, false), { point, T, place, look, undo } = tools(page, false);
        const c = await place(PLAIN, -9), y = 398; await point(c.x, y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); const l = await look([c.x, y]);
        await page.evaluate(() => window.dispatchEvent(new Event('resize'))); await page.waitForTimeout(150); const still = await page.locator('.cc').count();
        if (still) await point(c.x, y); await page.waitForTimeout(450); const t = await T(PLAIN);
        check('a card that reaches a few px below the window (circle at the lower edge): a resize event that changes nothing leaves it, and the second click saves "Done"', !!l && l.up && l.bottom > 400 && l.under === 'Done' && still === 1 && t.checked && t.as === 'done', JSON.stringify(l) + ' still ' + still + ' ' + JSON.stringify(t));
        await undo(); check('no page errors (card at the lower edge)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
      // (b) A scrolling card with its head below the lines (low window, circle under the top bar): every line that gets
      //     the keyboard is brought into the card and never lies under the head.
      for (const [w, hgt, touch] of [[412, 300, true], [1280, 260, false]]) {
        const { ctx, page, errs } = await mk(w, hgt, touch), { point, place } = tools(page, touch), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ';
        await page.evaluate(([a, s]) => { const k = window.__yk, id = [...k.S.tasks.values()].find(v => v.content === a).id; k.A.updateTask(id, { due: { date: null, time: null, string: s, recurring: true } }); }, [PAR, LONG]); await page.waitForTimeout(200);
        const bar = await page.evaluate(() => { const t = document.querySelector('.topbar'); return t ? Math.round(t.getBoundingClientRect().bottom) : 56; });
        const c = await place(PAR, bar + 14); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(150);
        const st = () => page.evaluate(() => { const pop = document.querySelector('.pop'), q = pop.getBoundingClientRect(), h = pop.querySelector('.cc-h').getBoundingClientRect(), a = document.activeElement, r = a.getBoundingClientRect();
          return { low: pop.classList.contains('low'), scrolls: pop.scrollHeight > pop.clientHeight + 1, inCard: !!a.closest('.cc'), on: a.textContent.trim().slice(0, 14), under: r.bottom > h.top + 1 && r.top < h.bottom - 1, out: r.top < q.top - 1 || r.bottom > q.bottom + 1 }; });
        const first = await st(), bad = [], seen = new Set(); let steps = 0;
        const walk = async (key, n) => { for (let i = 0; i < n; i++) { await page.keyboard.press(key); await page.waitForTimeout(40); const s = await st(); steps++; seen.add(s.on); if (!s.inCard || s.under || s.out) bad.push(key + ' ' + i + ' ' + JSON.stringify(s)); } };
        await walk('ArrowDown', 9); await walk('ArrowUp', 9); await walk('Tab', 10); await walk('Shift+Tab', 10);
        check(P + 'a scrolling card with its head below the lines: every line the keys reach lies inside the card and never under the head', first.low && first.scrolls && seen.size >= 8 && bad.length === 0, 'low ' + first.low + ' scrolls ' + first.scrolls + ', ' + steps + ' steps over ' + seen.size + ' lines, bad: ' + bad.slice(0, 3).join(' ; '));
        check(P + 'no page errors (walk in a low card)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
      // (c) Enter on a circle that kept the keyboard while the list was scrolled away: the circle comes back into sight and the card opens inside the window.
      {
        const { ctx, page, errs } = await mk(1280, 800, false);
        const seen = () => page.evaluate(() => { const pop = document.querySelector('.pop'); if (!pop) return null; const q = pop.getBoundingClientRect(), k = document.querySelector('.chk[data-id="' + window.__probe + '"]'), r = k.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { top: Math.round(q.top), bottom: Math.round(q.bottom), inside: q.top >= 0 && q.bottom <= innerHeight, kb: !!document.activeElement.closest('.cc'), circle: r.top >= 0 && r.bottom <= innerHeight }; });
        const off = which => page.evaluate(w => { const ks = [...document.querySelectorAll('.view .task .chk')], k = w === 'first' ? ks[0] : ks[ks.length - 1], v = document.querySelector('.view'); window.__probe = k.dataset.id;
          v.scrollTop = w === 'first' ? 0 : v.scrollHeight; k.focus({ preventScroll: true }); v.scrollTop = w === 'first' ? 700 : 0; return Math.round(k.getBoundingClientRect().top); }, which);
        const res = [];
        for (const which of ['first', 'last']) {
          const y0 = await off(which); await page.waitForTimeout(120); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(150); const s = await seen();
          res.push(which + ' circle at ' + y0 + ' -> ' + JSON.stringify(s)); if (!(s && s.inside && s.kb && s.circle && (y0 < 0 || y0 > 800))) res.push('BAD');
          await page.keyboard.press('Escape'); await page.waitForSelector('.cc', { state: 'detached' });
        }
        const before = await page.evaluate(() => window.__yk.S.tasks.get(window.__probe).checked);
        check('Enter on a circle that was scrolled out of the window (above it, below it): the circle comes back into sight and the card opens inside the window with the keyboard on it', !res.includes('BAD') && !before, res.join(' | '));
        check('no page errors (circle out of sight)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
      // (d) The task changes while its card is open (a Claude session adds a first sub-task): the card would offer something
      //     else and its lines would move, so it closes and says so. A second click on the same spot saves nothing.
      {
        const { ctx, page, errs } = await mk(1280, 500, false), { point, T, place, look } = tools(page, false);
        const c = await place(PLAIN, -90); await point(c.x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); const l = await look([c.x, c.y]);
        await page.evaluate(n => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === n); return window.__YK_DB__.doc('tasks/outside1').set({ content: 'Outside sub-task', parentId: t.id, projectId: t.projectId || 'inbox', checked: false, order: 1, priority: 4, labels: [], log: {} }); }, PLAIN);
        await page.waitForTimeout(300); const gone = await page.locator('.cc').count(), said = (await page.locator('.toast').allInnerTexts()).join(' / ');
        await point(c.x, c.y); await page.waitForTimeout(450); const t = await T(PLAIN), kid = await T('Outside sub-task');
        const again = await page.locator('.cc').count(), note = again ? (await page.locator('.cc-note > div').allInnerTexts()).join(' / ') : '';
        check('the task gets a sub-task from outside while its card is open: the card closes and says so, and a second click on the same spot saves nothing', !!l && l.under === 'Done' && gone === 0 && /changed while its card was open\. Nothing was saved/.test(said) && !t.checked && !kid.checked, JSON.stringify(l) + ' card ' + gone + ' :: ' + said + ' :: ' + JSON.stringify(t));
        check('and that click opens the card again, now with what the choice also does', again === 1 && note === 'Also closes its 1 open sub-task.', 'card ' + again + ' note ' + JSON.stringify(note));
        check('no page errors (task changed under the card)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
      // (e) Phone: a tap on the left rim of the circle's tap ring still gets "Done" under the finger.
      {
        const { ctx, page, errs } = await mk(412, 915, true), { T, place, look, undo } = tools(page, true);
        const c = await place(PLAIN, 300), x0 = await page.evaluate(n => { const row = [...document.querySelectorAll('.task')].find(r => r.querySelector('.t-content').textContent === n); return row.querySelector('.chk').getBoundingClientRect().left - 8; }, PLAIN);
        const res = [];
        for (const x of [x0, x0 + 0.6]) {
          await page.touchscreen.tap(x, c.y); await page.waitForSelector('.cc'); await page.waitForTimeout(120); const l = await look([x, c.y]);
          await page.touchscreen.tap(x, c.y); await page.waitForTimeout(450); const t = await T(PLAIN); res.push(x + ': ' + l.under + ' ' + JSON.stringify(t)); if (!(l.under === 'Done' && t.checked && t.as === 'done')) res.push('BAD');
          await undo(); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        }
        check('phone: a tap on the left rim of the circle\'s tap ring gets "Done" under the finger, and the second tap there saves it', !res.includes('BAD'), res.join(' | '));
        check('no page errors (tap on the rim)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
    }
    // ---- C. A question that is open, and the message of the task closed before: a tap on that message's Undo presses it
    //      and leaves the question open with what was typed; the question's own buttons are never covered by a message.
    for (const [w, hgt, touch] of [[412, 915, true], [1280, 800, false], [412, 420, true]]) {
      const { ctx, page, errs } = await open(browser, touch ? { viewport: { width: w, height: hgt }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: hgt } }), P = (touch ? 'touch ' : 'mouse ') + w + 'x' + hgt + ': ';
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? { checked: !!t.checked, as: t.closedAs || null, why: t.closedWhy || null } : null; }, c);
      const idOf = c => page.evaluate(x => [...window.__yk.S.tasks.values()].find(v => v.content === x).id, c);
      const point = async (x, y) => { if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
      const mid = async loc => { const r = await loc.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
      const at = xy => page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + String(e.className).split(' ')[0] : 'nothing'; }, xy);
      const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
      const W = 'Water the plants', D = 'Clean the desk';
      const closeW = () => page.evaluate(i => window.__yk.A.closeTask(i, 'done'), idW);
      const idW = await idOf(W), idD = await idOf(D);
      // the Not needed box
      await closeW(); await page.waitForSelector('.toast button[data-undo]');
      await page.evaluate(i => window.__yk.UI.notNeeded(i), idD); await page.waitForSelector('#nn-why'); await page.locator('#nn-why').fill('my own words'); await page.waitForTimeout(150);
      let u = await mid(page.locator('.toast button[data-undo]').last()), hit = await at(u), box = await page.locator('.nn-dlg').boundingBox();
      const apart = u[1] < box.y || u[1] > box.y + box.height || u[0] < box.x || u[0] > box.x + box.width;
      if (apart) {
        const m = await mid(page.locator('.toast').last().locator('span, div').first()); await point(m[0] - 2, m[1]); await page.waitForTimeout(150);
        const afterText = (await page.locator('.nn-dlg').count()) === 1 && (await T(W)).checked;
        await point(u[0], u[1]); await page.waitForTimeout(250); const t = await T(W);
        check(P + 'a tap on the Undo of an earlier message, drawn beside the open Not needed box, takes that task back and leaves the box open with the typed words (a tap on the message\'s text does nothing)',
          hit === 'DIV.scrim' && afterText && !t.checked && (await page.locator('.nn-dlg').count()) === 1 && (await page.locator('#nn-why').inputValue()) === 'my own words' && !(await T(D)).checked, 'the tap lands on ' + hit + ', after the text tap ok ' + afterText + ', closed ' + t.checked + ', box ' + (await page.locator('.nn-dlg').count()) + ', words ' + JSON.stringify(await page.locator('#nn-why').inputValue().catch(() => null)));
        // the dimmed surround still cancels the box
        await point(touch ? w / 2 : 30, 12); await page.waitForTimeout(200);
        check(P + 'a tap on the dimmed surround, away from any message, still closes the box and saves nothing', (await page.locator('.nn-dlg').count()) === 0 && !(await T(D)).checked, 'box ' + (await page.locator('.nn-dlg').count()));
      } else {
        // a low window: the message lies under the box. Every control of the box takes its own tap.
        const bad = await page.evaluate(() => [...document.querySelectorAll('.nn-dlg button, .nn-dlg input')].filter(b => { const r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(h && (b === h || b.contains(h))); }).map(b => b.textContent || b.id));
        check(P + 'in a low window the Not needed box lies above the message: each of its controls takes its own tap', bad.length === 0, 'covered: ' + bad.join(', '));
        await page.keyboard.press('Escape'); await page.waitForTimeout(150); await page.locator('.toast button[data-undo]').last().click(); await page.waitForTimeout(150);
      }
      await quiet();
      // a question (delete?) and a form (add project): the same two rules
      for (const kind of ['question', 'form']) {
        await closeW(); await page.waitForSelector('.toast button[data-undo]');
        for (let i = 0; i < 2; i++) await page.evaluate(i => window.__yk.UI.toast('A long message that takes room on the screen, number ' + i, () => {}), i);
        if (kind === 'question') await page.evaluate(() => window.__yk.UI.confirm({ title: 'Delete this task?', text: 'It cannot be brought back afterwards.', ok: 'Delete', alt: { label: 'Not needed…', fn: () => {} }, onOk: () => { window.__okd = (window.__okd || 0) + 1; } }));
        else await page.evaluate(() => window.__yk.UI.form({ title: 'Add project', fields: [{ key: 'name', label: 'Name', required: true }], initial: { name: '' }, ok: 'Add', onOk: () => { window.__okd = (window.__okd || 0) + 1; } }));
        await page.waitForSelector('.dlg'); await page.waitForTimeout(200);
        const sel = kind === 'question' ? '.dlg[role=alertdialog]' : 'form.dlg';
        if (kind === 'form') await page.locator(sel + ' input').first().fill('typed name');
        const bad = await page.evaluate(q => [...document.querySelectorAll(q + ' button, ' + q + ' input')].filter(b => { const r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(h && (b === h || b.contains(h))); }).map(b => b.textContent || b.id || b.tagName), sel);
        const lap = await page.evaluate(q => { const d = document.querySelector(q).getBoundingClientRect(); return [...document.querySelectorAll('.toast')].some(t => { const r = t.getBoundingClientRect(); return r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top; }); }, sel);
        u = await mid(page.locator('.toast button[data-undo]').first()); box = await page.locator(sel).boundingBox();
        const beside = u[1] < box.y || u[1] > box.y + box.height || u[0] < box.x || u[0] > box.x + box.width;
        let kept = true, back = true;
        if (beside) { await point(u[0], u[1]); await page.waitForTimeout(250); back = !(await T(W)).checked; kept = (await page.locator(sel).count()) === 1 && (kind !== 'form' || (await page.locator(sel + ' input').first().inputValue()) === 'typed name'); }
        check(P + 'a ' + kind + ' box lies above the messages (each of its controls takes its own tap), and a tap on an earlier message\'s Undo beside it presses that Undo and leaves the box open',
          bad.length === 0 && kept && back && (hgt > 500 || lap), 'covered: ' + bad.join(', ') + ' message under the box: ' + lap + ', Undo beside the box: ' + beside + ', box kept ' + kept + ', task back ' + back);
        await page.keyboard.press('Escape'); await page.waitForTimeout(150);
        if ((await T(W)).checked) await page.evaluate(i => window.__yk.A.reopenTask(i), idW);
        await quiet();
      }
      check(P + 'no page errors (question boxes and messages)', errs.length === 0 && !(await page.evaluate(() => window.__okd)), errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // ---- D. History and what a choice saves: the closing line of a task that was closed without one, sub-tasks that got
    //      their own outcome or reason, and the rare moments in which a line would have saved more than it said.
    {
      const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
      const idOf = c => page.evaluate(x => [...window.__yk.S.tasks.values()].find(v => v.content === x).id, c);
      const hist = c => page.evaluate(x => { const k = window.__yk, t = [...k.S.tasks.values()].find(v => v.content === x); return k.timelineOf(t).map(e => (e.by || '-') + ': ' + e.text); }, c);
      const clock = v => page.evaluate(x => { window.__YK_NOW__ = x; }, v);
      const act = (fn, ...a) => page.evaluate(([fn, a]) => window.__yk.A[fn](...a), [fn, a]).then(() => page.waitForTimeout(120));
      // what a Claude session does: it writes the fields of the close, and no line into the history
      const session = async (c, as, why, at) => { await page.evaluate(([x, f]) => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return window.__YK_DB__.doc('tasks/' + t.id).update(f); }, [c, { checked: true, completedAt: at, closedAs: as, closedWhy: why, closedBy: 'claude' }]); await page.waitForTimeout(150); };
      const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
      const undo = async () => { await page.locator('.toast button[data-undo]').last().click(); await page.waitForTimeout(150); };
      const brief = t => t && [t.checked ? (t.closedAs || 'closed') : 'open', t.closedWhy || ''].join('/');
      const LAB = 'Submit the lab report', W = 'Water the plants', D = 'Clean the desk', ST = 'Stretch for ten minutes', BL = 'Read the Bloomberg market wrap', PAR = 'Move to the new apartment', K1 = 'Book the moving van', K2 = 'Pack the kitchen boxes', K3 = 'Change the address at the bank';
      let h, t, v;
      // 1. an old task, closed before the app wrote closing lines: a change of outcome does not rewrite what the close was
      const lab0 = await T(LAB);
      await act('closeTask', await idOf(LAB), 'notneeded', 'the course was dropped'); h = await hist(LAB);
      check('a task closed without a line in its history, then changed to not needed: the history still says it was completed, then the change', !lab0.log && h.slice(-2).join(' | ') === 'you: Completed | you: Changed to not needed: the course was dropped' && !h.some(x => /^\w+: Not needed/.test(x)), h.join(' | '));
      await undo(); h = await hist(LAB);
      check('and Undo of that change leaves the closing line in place', h.filter(x => x === 'you: Completed').length === 1 && (await T(LAB)).closedAs === 'done', h.join(' | '));
      await quiet();
      // 2. closed by a Claude session (fields only), then changed here: the session's line stays the session's
      await session(W, 'done', 'Sent it', '2026-11-10T09:00:00.000Z'); const s0 = await hist(W);
      await act('closeTask', await idOf(W), 'notneeded', 'Plan changed'); h = await hist(W); t = await T(W);
      check('a close by a Claude session, then changed here: the history keeps "Completed: Sent it" by Claude and adds the change by you', s0[s0.length - 1] === 'claude: Completed: Sent it' && h.slice(-2).join(' | ') === 'claude: Completed: Sent it | you: Changed to not needed: Plan changed' && t.closedBy === 'you', h.join(' | '));
      await act('reopenTask', await idOf(W)); await quiet();
      // 3. a session's close shortly after a step made here still gets its own closing line
      await clock('2026-11-10T18:30:00+09:00'); await act('closeTask', await idOf(D), 'done'); await clock('2026-11-10T18:30:05+09:00'); await undo();
      await session(D, 'notneeded', 'Plan changed: no trip', '2026-11-10T09:30:55.000Z'); h = await hist(D);
      check('closed here, undone, and closed by a session 50 seconds later: the session\'s close has its own line', h.slice(-3).join(' | ') === 'you: Completed | you: Reopened | claude: Not needed: Plan changed: no trip', h.join(' | '));
      await clock('2026-11-10T18:40:00+09:00'); await act('nextRound', await idOf(ST), 'done'); await session(ST, 'notneeded', 'Plan changed: habit stopped', '2026-11-10T09:41:30.000Z'); h = await hist(ST);
      const afterRound = h.slice(-2).join(' | ');
      await act('nextRound', await idOf(BL), 'skip', 'Too late'); await session(BL, 'done', 'Finished the course', '2026-11-10T09:41:30.000Z'); h = await hist(BL);
      check('"Done this time" or "Skip this time", and a session closes the task for good 90 seconds later: that close has its own line', /^you: Completed this round\. Next: .* \| claude: Not needed: Plan changed: habit stopped$/.test(afterRound) && /^you: Not needed this time: Too late\. Next: .* \| claude: Completed: Finished the course$/.test(h.slice(-2).join(' | ')), afterRound + ' || ' + h.slice(-2).join(' | '));
      await quiet();
      // 3b. One closing line per close, whatever happened around it
      const raw = async (c, f) => { await page.evaluate(([x, f]) => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return window.__YK_DB__.doc('tasks/' + t.id).update(f); }, [c, f]); await page.waitForTimeout(150); };
      const stored = async c => Object.values((await T(c)).log || {}).filter(e => /^(Completed|Not needed)/.test(e.text) && !/this (round|time)/.test(e.text)).map(e => e.by + ': ' + e.text + ' @' + e.at);
      const TOP = 'Top up the transit card', CARD = 'Buy a birthday card', PHONE = 'Pay the phone bill', DENT = 'Call the dentist to move the appointment', BANK = 'Ask the bank about the wire limit', BOOKS = 'Return the library books';
      await clock('2026-11-10T18:50:00+09:00'); await act('closeTask', await idOf(TOP), 'done'); await quiet(); await clock('2026-11-10T18:50:20+09:00'); await act('reopenTask', await idOf(TOP), true); await clock('2026-11-10T18:50:25+09:00'); await undo(); h = await hist(TOP);
      check('closed, reopened, and the reopening undone: the history has one closing line, not a second one', (await T(TOP)).checked && h.slice(-3).join(' | ') === 'you: Completed | you: Reopened | you: Reopening undone' && h.filter(x => /: Completed/.test(x)).length === 1, h.join(' | '));
      await quiet();
      // closed by a session without a line, then only the reason is changed here: the first reason stays in the history
      await session(CARD, 'notneeded', 'Plan changed', '2026-11-10T09:51:00.000Z'); await clock('2026-11-10T18:53:00+09:00'); await act('closeTask', await idOf(CARD), 'notneeded', 'Too late'); h = await hist(CARD);
      check('a close by a session, then "Change the reason…" here: the history keeps the first reason in the closing line by Claude', h.slice(-2).join(' | ') === 'claude: Not needed: Plan changed | you: Reason: Too late' && (await stored(CARD)).join() === 'claude: Not needed: Plan changed @2026-11-10T09:51:00.000Z', h.join(' | ') + ' :: ' + (await stored(CARD)).join());
      await quiet();
      // A task whose outcome (or reason) was changed by an earlier version of the app, which stored no closing line:
      // today's fields are no longer what the close was. The line written now says only what is still known of it.
      await raw(PHONE, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'notneeded', closedWhy: 'Duplicate', closedBy: 'you', log: { old1: { at: '2026-11-10T09:20:00.000Z', by: 'you', text: 'Changed to not needed: Duplicate' } } });
      const before1 = (await hist(PHONE)).slice(-2).join(' | '); await clock('2026-11-10T18:55:00+09:00'); await act('closeTask', await idOf(PHONE), 'done'); h = await hist(PHONE);
      check('a task whose outcome was changed before, with no closing line stored: a second change stores "Completed" by nobody known, not today\'s outcome and reason', before1 === 'app: Completed | you: Changed to not needed: Duplicate' && (await stored(PHONE)).join() === 'app: Completed @2026-11-10T09:00:00.000Z' && h.slice(-3).join(' | ') === 'app: Completed | you: Changed to not needed: Duplicate | you: Changed to done', before1 + ' :: ' + (await stored(PHONE)).join() + ' :: ' + h.slice(-3).join(' | '));
      await quiet();
      await raw(DENT, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'notneeded', closedWhy: 'Too late', closedBy: 'claude', log: { old1: { at: '2026-11-10T09:20:00.000Z', by: 'you', text: 'Reason: Too late' } } });
      await act('closeTask', await idOf(DENT), 'notneeded', 'Solved itself'); h = await hist(DENT);
      check('a task whose reason was changed before, with no closing line stored: the line stored now is Claude\'s close without a reason, not the later reason', (await stored(DENT)).join() === 'claude: Not needed @2026-11-10T09:00:00.000Z' && h.slice(-3).join(' | ') === 'claude: Not needed | you: Reason: Too late | you: Reason: Solved itself', (await stored(DENT)).join() + ' :: ' + h.slice(-3).join(' | '));
      await quiet();
      // a session that words its own closing line freely, or writes it some minutes later: that line is the close's line
      await raw(BANK, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'done', closedWhy: 'Sent it', closedBy: 'claude', log: { s1: { at: '2026-11-10T09:00:00.000Z', by: 'claude', text: 'Finished: sent it' } } });
      await raw(BOOKS, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'done', closedWhy: 'Sent it', closedBy: 'claude', log: { s1: { at: '2026-11-10T09:05:00.000Z', by: 'claude', text: 'done: sent it' } } });
      const own0 = [(await hist(BANK)).slice(-1)[0], (await hist(BOOKS)).slice(-1)[0]].join(' | ');
      await act('closeTask', await idOf(BANK), 'notneeded', 'Plan changed'); await quiet(); await act('closeTask', await idOf(BOOKS), 'notneeded', 'Plan changed'); h = [(await hist(BANK)).slice(-2).join(' > '), (await hist(BOOKS)).slice(-2).join(' > ')].join(' | ');
      check('a session\'s own closing line in other words, or written five minutes later, is the line of that close: no second one is shown or stored', own0 === 'claude: Finished: sent it | claude: done: sent it' && h === 'claude: Finished: sent it > you: Changed to not needed: Plan changed | claude: done: sent it > you: Changed to not needed: Plan changed' && (await stored(BANK)).length === 0 && (await stored(BOOKS)).length === 0, own0 + ' :: ' + h);
      await quiet(); await clock('2026-11-10T18:30:00+09:00');
      // 4. a closed parent whose sub-task got its own reason afterwards: a change of outcome leaves that sub-task alone,
      //    and the card, the box and the message count only the ones that change
      //    (every step at its own minute, as in real use: a sub-task's own change is told from one made with its parent by its time)
      await clock('2026-11-10T19:00:00+09:00'); await act('closeTask', await idOf(PAR), 'notneeded', 'Plan changed: trip cancelled'); await quiet();
      await clock('2026-11-10T19:01:00+09:00'); await act('closeTask', await idOf(K1), 'notneeded', 'Duplicate: same as the van task'); await quiet();
      await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.closed-f'); await page.waitForTimeout(200);
      const pc = page.locator('.task', { hasText: PAR }).first().locator('.chk'); await pc.scrollIntoViewIfNeeded(); await pc.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(100);
      const notes = await page.locator('.cc-note > div').allInnerTexts(), lines = await page.locator('.cc .mi .tx').allInnerTexts();
      check('the card of a closed parent says how many sub-tasks reopen with it and how many a change of outcome takes along', lines.join('|') === 'Reopen|Change to done|Change the reason…' && notes.join(' / ') === 'Also reopens the 2 sub-tasks closed with it. / A change of outcome also changes 1 of them.', lines.join('|') + ' :: ' + notes.join(' / '));
      // "Change the reason…" changes only this task: its box promises nothing about the sub-tasks
      await page.locator('.cc .mi', { hasText: 'Change the reason' }).click(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
      check('the box behind "Change the reason…" shows no note about sub-tasks', (await page.locator('.nn-dlg .nn-also').count()) === 0 && (await page.locator('.nn-dlg button[type=submit]').innerText()) === 'Save', 'notes ' + (await page.locator('.nn-dlg .nn-also').count()));
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      await clock('2026-11-10T19:02:00+09:00'); await pc.click(); await page.waitForSelector('.cc'); await page.locator('.cc .mi', { hasText: 'Change to done' }).click(); await page.waitForTimeout(250);
      const msg = (await page.locator('.toast').last().innerText()).replace(/\s*Undo\s*$/, '').trim(); v = [await T(PAR), await T(K1), await T(K2), await T(K3)].map(brief);
      check('"Change to done" on that parent changes it and the sub-task that still had its outcome; the one with its own reason keeps it, and the message counts two',
        v.join(' | ') === 'done/ | notneeded/Duplicate: same as the van task | done/ | done/' && msg === '2 tasks changed to done', v.join(' | ') + ' :: ' + msg);
      await clock('2026-11-10T19:03:00+09:00'); await undo(); v = [await T(PAR), await T(K1), await T(K2)].map(brief);
      check('and its Undo gives both their outcome and reason back', v.join(' | ') === 'notneeded/Plan changed: trip cancelled | notneeded/Duplicate: same as the van task | notneeded/Plan changed: trip cancelled', v.join(' | '));
      await quiet();
      // the other way round: a parent closed as done, one sub-task changed to not needed since. The box counts the one that still follows.
      await clock('2026-11-10T19:04:00+09:00'); await act('reopenTask', await idOf(PAR)); await quiet(); await clock('2026-11-10T19:05:00+09:00'); await act('closeTask', await idOf(PAR), 'done'); await quiet();
      await clock('2026-11-10T19:06:00+09:00'); await act('closeTask', await idOf(K1), 'notneeded', 'Someone else did it: Ken'); await quiet();
      await clock('2026-11-10T19:07:00+09:00'); await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(PAR)); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
      const also = await page.locator('.nn-dlg .nn-also').allInnerTexts(); await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(250); v = [await T(PAR), await T(K1), await T(K2)].map(brief);
      check('the box of a change to not needed counts only the sub-tasks that change, and saving leaves the other one\'s own reason alone', also.join('') === 'Also changes the 1 sub-task closed with it.' && v.join(' | ') === 'notneeded/ | notneeded/Someone else did it: Ken | notneeded/', also.join('') + ' :: ' + v.join(' | '));
      await quiet();
      // A sub-task that was given its own outcome by hand stays its own matter, also when the parent's outcome later
      // happens to match it again: the next change of the parent does not take it along.
      await clock('2026-11-10T19:10:00+09:00'); await act('closeTask', await idOf(K2), 'done'); await quiet();
      await clock('2026-11-10T19:11:00+09:00'); await act('closeTask', await idOf(PAR), 'done'); await quiet();
      const same = [await T(PAR), await T(K2)].map(brief).join(' | ');
      await clock('2026-11-10T19:12:00+09:00'); await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(PAR)); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
      const also2 = (await page.locator('.nn-dlg .nn-also').allInnerTexts()).join(''); await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(250);
      const msg2 = (await page.locator('.toast').last().innerText()).replace(/\s*Undo\s*$/, '').trim(); v = [await T(PAR), await T(K1), await T(K2)].map(brief);
      check('a sub-task set to done by hand, the parent then changed to done and back to not needed: the sub-task keeps its own outcome, and the box and the message count none', same === 'done/ | done/' && also2 === '' && msg2 === 'Changed to not needed' && v.join(' | ') === 'notneeded/ | notneeded/Someone else did it: Ken | done/', same + ' :: note ' + JSON.stringify(also2) + ' :: ' + msg2 + ' :: ' + v.join(' | '));
      await quiet();
      // A parent whose own reason (or result) was reworded afterwards: "Change the reason…" changes only the parent, and
      // its sub-tasks still follow a change of its outcome. The card and the box say so.
      await clock('2026-11-10T19:20:00+09:00');
      const P2 = 'Plan the class trip', Q1 = 'Ask for the bus prices', Q2 = 'Collect the forms';
      await page.evaluate(([p, a, b]) => { const k = window.__yk, id = k.A.addTask({ content: p }); k.A.addTask({ content: a, parentId: id }); k.A.addTask({ content: b, parentId: id }); }, [P2, Q1, Q2]); await page.waitForTimeout(150);
      await clock('2026-11-10T19:21:00+09:00'); await act('closeTask', await idOf(P2), 'notneeded', 'Plan changed: trip canceled'); await quiet();
      await clock('2026-11-10T19:22:00+09:00'); await act('closeTask', await idOf(P2), 'notneeded', 'Plan changed: the trip was cancelled'); await quiet();
      await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.closed-f'); await page.waitForTimeout(200);
      const pc2 = page.locator('.task', { hasText: P2 }).first().locator('.chk'); await pc2.scrollIntoViewIfNeeded(); await pc2.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(100);
      const notes2 = (await page.locator('.cc-note > div').allInnerTexts()).join(' / ');
      await clock('2026-11-10T19:23:00+09:00'); await page.locator('.cc .mi', { hasText: 'Change to done' }).click(); await page.waitForTimeout(250);
      const msg3 = (await page.locator('.toast').last().innerText()).replace(/\s*Undo\s*$/, '').trim(); v = [await T(P2), await T(Q1), await T(Q2)].map(brief);
      check('a parent whose reason was reworded since: the card still says that a change of outcome changes its sub-tasks, and "Change to done" takes both along', notes2 === 'Also reopens the 2 sub-tasks closed with it. / A change of outcome also changes them.' && msg3 === '3 tasks changed to done' && v.join(' | ') === 'done/ | done/ | done/', notes2 + ' :: ' + msg3 + ' :: ' + v.join(' | '));
      await quiet();
      await clock('2026-11-10T19:24:00+09:00'); await act('closeTask', await idOf(P2), 'done', 'The class went by train'); await quiet();
      await clock('2026-11-10T19:25:00+09:00'); await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(P2)); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
      const also3 = (await page.locator('.nn-dlg .nn-also').allInnerTexts()).join(''); await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(250); v = [await T(P2), await T(Q1), await T(Q2)].map(brief);
      check('a done parent that got a result line since: the box of a change to not needed counts its sub-tasks, and they change with it', also3 === 'Also changes the 2 sub-tasks closed with it.' && v.join(' | ') === 'notneeded/ | notneeded/ | notneeded/', JSON.stringify(also3) + ' :: ' + v.join(' | '));
      await quiet(); await clock('2026-11-10T18:30:00+09:00'); await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
      // A card that was open while the task's last date came: "Done this time" saves nothing and says why
      await clock('2026-11-10T23:57:00+09:00');
      const lc = await page.evaluate(() => window.__yk.A.addTask({ content: 'Last card probe', due: { date: '2026-11-10', time: null, string: 'every day until 2026-11-11', recurring: true } })); await page.waitForTimeout(200);
      const lk = page.locator('.task', { hasText: 'Last card probe' }).first().locator('.chk'); await lk.scrollIntoViewIfNeeded(); await lk.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(100);
      const lines0 = (await page.locator('.cc > .mi .tx').allInnerTexts()).join('|');
      await clock('2026-11-11T00:01:00+09:00'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(450);
      t = await T('Last card probe'); const said = (await page.locator('.toast').allInnerTexts()).join(' / ');
      check('a card open while the task\'s last date comes: "Done this time" saves nothing and the message says that it no longer repeats', lines0 === 'Done this time|Skip this time|Say why, or stop for good…' && !t.checked && t.due.date === '2026-11-10' && !t.lastCompletedAt && /does not repeat after this time any more\. Nothing was saved/.test(said), lines0 + ' :: ' + brief(t) + ' ' + t.due.date + ' :: ' + said);
      await quiet(); await clock('2026-11-10T18:30:00+09:00');
      // Undo of "Done this time" after another round was done elsewhere since (the time of the last round changed, the date is the same): it does nothing
      const RU = 'Round twice probe', HB = 'Habit probe';
      await page.evaluate(([a, b]) => { const k = window.__yk; for (const c of [a, b]) k.A.addTask({ content: c, due: { date: '2026-11-10', time: null, string: 'every day', recurring: true } }); }, [RU, HB]); await page.waitForTimeout(150);
      const st0 = await T(RU); await act('nextRound', await idOf(RU), 'done'); const st1 = await T(RU);
      await page.evaluate(([i]) => window.__YK_DB__.doc('tasks/' + i).update({ lastCompletedAt: '2026-11-10T09:45:00.000Z' }), [await idOf(RU)]); await page.waitForTimeout(150);
      await undo(); t = await T(RU);
      check('Undo of "Done this time" after the round was done again elsewhere (same date, another time): nothing is taken back', st1.due.date !== st0.due.date && !!st1.lastCompletedAt && t.due.date === st1.due.date && t.lastCompletedAt === '2026-11-10T09:45:00.000Z', st0.due.date + ' -> ' + st1.due.date + ' -> ' + t.due.date + ' ' + t.lastCompletedAt);
      await quiet();
      // A session's line for one round ("Done this round: ..."), then the task closed for good by a session without a line: the round's line is not taken for the closing line
      await page.evaluate(([i]) => window.__YK_DB__.doc('tasks/' + i).update({ checked: true, completedAt: '2026-11-10T09:31:00.000Z', closedAs: 'notneeded', closedWhy: 'The habit stopped', closedBy: 'claude', log: { r1: { at: '2026-11-10T09:30:40.000Z', by: 'claude', text: 'Done this round: ten minutes' } } }), [await idOf(HB)]); await page.waitForTimeout(150);
      h = await hist(HB);
      check('a session\'s "Done this round" line right before it closes the task for good: the close still gets its own line', h.slice(-2).join(' | ') === 'claude: Done this round: ten minutes | claude: Not needed: The habit stopped', h.slice(-3).join(' | '));
      // 5. "Skip this time" in the box, and the task's last date comes while the box is open: nothing is saved, the box says what saving means now
      await clock('2026-11-10T23:58:00+09:00');
      const last = await page.evaluate(() => { const k = window.__yk; const id = k.A.addTask({ content: 'Last round probe', due: { date: '2026-11-10', time: null, string: 'every day until 2026-11-11', recurring: true } }); k.A.addTask({ content: 'Last round kid', parentId: id }); return id; }); await page.waitForTimeout(150);
      await page.evaluate(i => window.__yk.UI.notNeeded(i), last); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150); const b0 = await page.locator('.nn-dlg button[type=submit]').innerText();
      await clock('2026-11-11T00:01:00+09:00'); await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(250);
      t = await T('Last round probe'); const kid = await T('Last round kid'), b1 = (await page.locator('.nn-dlg').count()) ? await page.locator('.nn-dlg button[type=submit]').innerText() : 'box closed', also1 = await page.locator('.nn-dlg .nn-also').allInnerTexts();
      check('"Skip this time" pressed after the task\'s last date has come saves nothing: the box stays and now says that it closes the task for good, with its sub-task', b0 === 'Skip this time' && !t.checked && !kid.checked && t.due.date === '2026-11-10' && b1 === 'Mark not needed' && also1.join('') === 'Also closes its 1 open sub-task.', b0 + ' -> ' + b1 + ' ' + brief(t) + ' ' + also1.join(''));
      await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(250); t = await T('Last round probe');
      check('a second press, now that the box says so, closes it as not needed', t.checked && t.closedAs === 'notneeded' && (await T('Last round kid')).checked, brief(t));
      await quiet(); await clock('2026-11-10T18:30:00+09:00');
      // 6. Undo of "Done this time" after the repeat wording was changed elsewhere: it puts no older wording back
      await page.evaluate(() => { const k = window.__yk; k.A.addTask({ content: 'Round undo probe', due: { date: '2026-11-10', time: null, string: 'every day', recurring: true } }); }); await page.waitForTimeout(150);
      await act('nextRound', await idOf('Round undo probe'), 'done'); const d1 = (await T('Round undo probe')).due;
      await act('updateTask', await idOf('Round undo probe'), { due: { ...d1, string: 'every 3 days' } }); await undo(); t = await T('Round undo probe');
      check('Undo of "Done this time" after the repeat was changed since does nothing: no older wording comes back', d1.date === '2026-11-11' && t.due.date === '2026-11-11' && t.due.string === 'every 3 days', JSON.stringify(t.due));
      await quiet();
      await act('nextRound', await idOf('Round undo probe'), 'done'); const d2 = (await T('Round undo probe')).due; await undo(); t = await T('Round undo probe');
      check('with nothing changed since, that Undo puts the date back', d2.date === '2026-11-14' && t.due.date === '2026-11-11' && t.due.string === 'every 3 days', JSON.stringify(d2) + ' -> ' + JSON.stringify(t.due));
      await quiet();
      // 7. "Done" on a plain task that is made a repeating one while its row fades: it is not closed for good
      const F = 'Fix the broken bike light', fk = page.locator('.task', { hasText: F }).first().locator('.chk'); await fk.scrollIntoViewIfNeeded(); await fk.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click();
      await page.evaluate(i => window.__yk.A.updateTask(i, { due: { date: '2026-11-10', time: null, string: 'every day', recurring: true } }), await idOf(F)); await page.waitForTimeout(500); t = await T(F);
      check('"Done" on a task that became a repeating one while its row faded saves nothing', !t.checked && t.due.recurring && (await page.locator('.toast button[data-undo]').count()) === 0, brief(t));
      await act('updateTask', await idOf(F), { due: null });
      // 8. a repeat with an end typed in words that depend on the day: the end is kept as its date, and the last time comes
      await page.keyboard.press('q'); await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'qa-name'); await page.keyboard.type('Take the medicine every day for 3 days'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      t = await T('Take the medicine'); const med = t && t.id, str = t && t.due && t.due.string;
      for (const day of ['11', '12']) { await page.evaluate(i => window.__yk.A.nextRound(i, 'done'), med); await page.waitForTimeout(80); await clock('2026-11-' + day + 'T09:00:00+09:00'); }
      t = await T('Take the medicine'); await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
      await page.evaluate(() => { location.hash = '#today'; }); await page.waitForTimeout(400); await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(300);
      const mk = page.locator('.task', { hasText: 'Take the medicine' }).first().locator('.chk'); await mk.scrollIntoViewIfNeeded(); await mk.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(100);
      const lastLines = (await page.locator('.cc > .mi .tx').allInnerTexts()).join('|'), lastNote = (await page.locator('.cc-note').innerText()).trim();
      check('"every day for 3 days" is three times: it is kept with its end as a date, and on the third day the card offers the last time, not "Done this time" for ever', str === 'every day until 2026-11-12' && t.due.date === '2026-11-12' && lastLines === 'Done|Not needed' && lastNote === 'Its last time: it does not repeat after this.', str + ' due ' + t.due.date + ' :: ' + lastLines + ' :: ' + lastNote);
      await page.keyboard.press('Escape'); await page.waitForTimeout(120);
      check('no page errors (history and data, third round)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // ---- E. Where the keyboard is on a phone: a box opened with a finger takes none (the on-screen keyboard stays down,
    //      and the circle behind the box gets none either); a box opened with keys (a keyboard is attached) takes it.
    {
      const { ctx, page, errs } = await open(browser, { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
      const on = () => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'nothing' : a.id ? '#' + a.id : a.classList.contains('chk') ? 'circle' : a.tagName; });
      const c = page.locator('.task', { hasText: 'Return the library books' }).first().locator('.chk');
      await c.tap(); await page.waitForSelector('.cc'); await page.locator('.cc .chip', { hasText: 'Other' }).tap(); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(450);
      const byFinger = await on();
      await page.locator('.nn-dlg button', { hasText: 'Cancel' }).tap(); await page.waitForTimeout(350);
      const back = await on();
      check('phone, with a finger: while the Not needed box is open the keyboard is on nothing; after Cancel it is back on the circle', byFinger === 'nothing' && back === 'circle', byFinger + ' -> ' + back);
      await c.focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(150);
      for (let i = 0; i < 12 && !(await page.evaluate(() => { const a = document.activeElement; return !!a && a.classList.contains('chip') && /Other/.test(a.textContent); })); i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(40); }
      await page.keyboard.press('Enter'); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(450);
      const byKeys = await on(); await page.keyboard.type('by keys'); const typed = await page.locator('#nn-why').inputValue();
      await page.keyboard.press('Escape'); await page.waitForTimeout(350); const after = await on();
      check('phone, with keys (a keyboard is attached): the box takes the keyboard, what is typed lands in it, and Esc gives the keyboard back to the circle', byKeys === '#nn-why' && typed === 'by keys' && after === 'circle', byKeys + ' "' + typed + '" -> ' + after);
      check('no page errors (phone, where the keyboard is)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // ---- F. What the fourth independent check found about keys: an Esc that belongs to Japanese text being composed
    //      closes nothing; Ctrl+Z after typing that fell into the fade of a close is the text's own undo; outside a
    //      text field Ctrl+Z never empties a field; Esc puts a suggestion list away before it closes quick add.
    {
      const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
      const idOf = c => page.evaluate(x => [...window.__yk.S.tasks.values()].find(v => v.content === x).id, c);
      const val = sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.value : null; }, sel);
      const n = sel => page.locator(sel).count();
      const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
      const hasKb = id => page.waitForFunction(i => document.activeElement && document.activeElement.id === i, id);
      const home = async () => { for (let i = 0; i < 6 && (await n('.popwrap, .dlg, .find, .qa, .detail')) > 0; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120); } await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }); };
      const hold = async (key, k) => { await page.keyboard.down(key); await page.waitForTimeout(500); for (let i = 0; i < (k || 4); i++) { await page.keyboard.down(key); await page.waitForTimeout(33); } await page.keyboard.up(key); await page.waitForTimeout(300); };
      // the Esc of an input method, as a browser sends it while text is being composed: on the field that has the keyboard
      const imeEsc = how => page.evaluate(h => { const a = document.activeElement, e = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true, isComposing: h !== 'code' });
        if (h !== 'flag') Object.defineProperty(e, 'keyCode', { get: () => 229 }); a.dispatchEvent(e); return e.defaultPrevented; }, how);
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
      const F = 'Fix the broken bike light', D = 'Clean the desk', W = 'Water the plants', L = 'Return the library books';
      // 1. quick add
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('nihongo no bun');
      let stopped = []; for (const h of ['both', 'code', 'flag']) { stopped.push(await imeEsc(h)); await page.waitForTimeout(120); }
      check('quick add: the Esc that cancels text being composed (Japanese) closes nothing and keeps the text', (await n('.qa')) === 1 && (await val('#qa-name')) === 'nihongo no bun' && stopped.every(x => !x), 'quick add ' + (await n('.qa')) + ' text ' + JSON.stringify(await val('#qa-name')) + ' prevented ' + stopped.join());
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      check('and a plain Esc after it closes quick add as before', (await n('.qa')) === 0, 'quick add ' + (await n('.qa')));
      // 2. search
      await page.keyboard.press('/'); await hasKb('search-in'); await page.keyboard.type('light'); await page.waitForTimeout(150);
      for (const h of ['both', 'code', 'flag']) { await imeEsc(h); await page.waitForTimeout(100); }
      check('search: such an Esc leaves search open with its words', (await n('.find')) === 1 && (await val('#search-in')) === 'light', 'search ' + (await n('.find')) + ' words ' + JSON.stringify(await val('#search-in')));
      await home();
      // 3. the Not needed box, with a reason half typed
      await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(L)); await page.waitForSelector('#nn-why'); await page.click('#nn-why'); await page.keyboard.type('riyuu');
      for (const h of ['both', 'code', 'flag']) { await imeEsc(h); await page.waitForTimeout(100); }
      check('the Not needed box: such an Esc leaves the box open with the reason typed so far', (await n('.nn-dlg')) === 1 && (await val('#nn-why')) === 'riyuu', 'box ' + (await n('.nn-dlg')) + ' reason ' + JSON.stringify(await val('#nn-why')));
      await home();
      // 4. the task screen: a comment half written, and the name being edited
      await page.evaluate(i => window.__yk.UI.openTask(i), await idOf(F)); await page.waitForSelector('#dt-comment'); await page.click('#dt-comment'); await page.keyboard.type('komento');
      for (const h of ['both', 'code', 'flag']) { await imeEsc(h); await page.waitForTimeout(100); }
      const c4 = (await n('.detail')) + ' ' + JSON.stringify(await val('#dt-comment'));
      await page.click('.detail .dt-title'); await hasKb('dt-title'); await page.keyboard.type(' X');
      for (const h of ['both', 'code', 'flag']) { await imeEsc(h); await page.waitForTimeout(100); }
      check('the task screen: such an Esc in the comment or in the name closes nothing; the comment and the edit stay', c4 === '1 "komento"' && (await n('#dt-title')) === 1 && (await val('#dt-title')) === F + ' X' && (await val('#dt-comment')) === 'komento', c4 + ' :: name field ' + (await n('#dt-title')) + ' ' + JSON.stringify(await val('#dt-title')));
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      check('and a plain Esc in the name leaves the edit only: the task screen stays', (await n('#dt-title')) === 0 && (await n('.detail')) === 1, 'name field ' + (await n('#dt-title')) + ' task screen ' + (await n('.detail')));
      // 5. Ctrl+Z outside a text field never empties a field: the first press takes the close back, the second does nothing
      await page.click('.detail .dt-top .chk'); await page.waitForSelector('.pop .cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(500);
      const shut5 = (await T(F)).checked; await page.keyboard.press('Control+z'); await page.waitForTimeout(250); const open5 = !(await T(F)).checked;
      await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
      check('task screen, a comment half written, the task closed with its circle: Ctrl+Z takes the close back, and a second Ctrl+Z leaves the comment alone', shut5 && open5 && (await val('#dt-comment')) === 'komento' && !(await T(F)).checked, 'closed ' + shut5 + ' reopened ' + open5 + ' comment ' + JSON.stringify(await val('#dt-comment')));
      // 6. Ctrl+Z held down with the cursor in a field that holds text typed before the close: one step back, the text stays
      await page.click('.detail .dt-top .chk'); await page.waitForSelector('.pop .cc'); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(500);
      await page.click('#dt-comment'); await page.keyboard.down('Control'); await hold('z'); await page.keyboard.up('Control'); await page.waitForTimeout(200);
      check('Ctrl+Z held down with the cursor in the comment: the close is taken back once and the comment is still there', !(await T(F)).checked && (await val('#dt-comment')) === 'komento', 'closed ' + (await T(F)).checked + ' comment ' + JSON.stringify(await val('#dt-comment')));
      await home(); await quiet();
      // 7. typing that fell into the fade of a close: the step made last is the typing
      const k = page.locator('.task', { hasText: D }).first().locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click();
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('abc'); const early = await n('.toast');
      await page.waitForSelector('.toast button[data-undo]'); await page.waitForTimeout(350);
      await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
      check('a close with the pointer, then quick add opened and typed in before the row had faded: Ctrl+Z is the text\'s own undo, the task stays closed', early === 0 && (await T(D)).checked && (await n('.toast button[data-undo]')) === 1 && (await val('#qa-name')) !== 'abc', 'messages while typing ' + early + ', closed ' + (await T(D)).checked + ', field ' + JSON.stringify(await val('#qa-name')));
      await page.locator('.toast button[data-undo]').click(); await page.waitForTimeout(250);
      check('and the message\'s Undo button is still the way back', !(await T(D)).checked, 'closed ' + (await T(D)).checked);
      await home(); await quiet();
      // 8. without typing in between, Ctrl+Z right after the fade takes the close back (as before)
      const k2 = page.locator('.task', { hasText: W }).first().locator('.chk'); await k2.scrollIntoViewIfNeeded(); await k2.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click();
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.waitForSelector('.toast button[data-undo]'); await page.waitForTimeout(200); await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
      check('quick add opened during the fade and nothing typed: Ctrl+Z takes the close back', !(await T(W)).checked, 'closed ' + (await T(W)).checked);
      await home(); await quiet();
      // 9. Esc with suggestions open in quick add
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('some long text #Inb'); await page.waitForTimeout(150); const sug0 = await n('.qa .menu .mi');
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      const mid = (await n('.qa')) + '/' + (await n('.qa .menu .mi')) + '/' + (await val('#qa-name'));
      await page.keyboard.type('o'); await page.waitForTimeout(150); const again = await n('.qa .menu .mi');
      await page.keyboard.press('Escape'); await page.waitForTimeout(150); const mid2 = (await n('.qa')) + '/' + (await n('.qa .menu .mi'));
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      check('quick add with a suggestion list open: Esc puts the list away and keeps the text; typing on brings it back; the next Esc closes quick add', sug0 >= 1 && mid === '1/0/some long text #Inb' && again >= 1 && mid2 === '1/0' && (await n('.qa')) === 0, 'suggestions ' + sug0 + ' :: after Esc ' + mid + ' :: after typing ' + again + ' :: after Esc ' + mid2 + ' :: after Esc ' + (await n('.qa')));
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('held esc probe #Inb'); await page.waitForTimeout(150); const sug1 = await n('.qa .menu .mi');
      await hold('Escape', 3);
      check('Esc held down on a suggestion list puts the list away only: quick add and its text stay', sug1 >= 1 && (await n('.qa')) === 1 && (await n('.qa .menu .mi')) === 0 && (await val('#qa-name')) === 'held esc probe #Inb', 'suggestions ' + sug1 + ' -> ' + (await n('.qa .menu .mi')) + ', quick add ' + (await n('.qa')) + ', text ' + JSON.stringify(await val('#qa-name')));
      await home();
      // a select that changes is no typing: Ctrl+Z still takes back the close made before it
      const k3 = page.locator('.task', { hasText: L }).first().locator('.chk'); await k3.scrollIntoViewIfNeeded(); await k3.click(); await page.waitForSelector('.cc'); await page.locator('.cc > .mi').first().click(); await page.waitForSelector('.toast button[data-undo]');
      await page.evaluate(() => window.__yk.UI.settings()); await page.waitForSelector('#set-df'); await page.selectOption('#set-df', 'MDY'); await page.waitForTimeout(100); await page.selectOption('#set-df', 'DMY'); await page.waitForTimeout(100);
      await page.keyboard.press('Escape'); await page.waitForSelector('#set-df', { state: 'detached' }); await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
      const shut22 = (await T(L)).checked, undo22 = await n('.toast button[data-undo]'); await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
      check('a setting changed with a select after a close: that is no typing, Ctrl+Z still takes the close back', shut22 && undo22 === 1 && !(await T(L)).checked, 'closed ' + shut22 + ', Undo shown ' + undo22 + ', after Ctrl+Z closed ' + (await T(L)).checked);
      await home(); await quiet();
      // 10. Shift+Enter held down in quick add adds lines and no task
      await page.keyboard.press('q'); await hasKb('qa-name'); const n10 = await page.evaluate(() => window.__yk.S.tasks.size); await page.keyboard.type('one');
      await page.keyboard.down('Shift'); await hold('Enter'); await page.keyboard.up('Shift'); await page.waitForTimeout(150);
      const v10 = await val('#qa-name');
      check('Shift+Enter held down in quick add adds lines to the name and no task', /^one\n{2,}$/.test(v10) && (await page.evaluate(() => window.__yk.S.tasks.size)) === n10 && (await n('.qa')) === 1, JSON.stringify(v10));
      await home();
      check('no page errors (keys, fourth round)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // ---- G. What the fifth independent check found. History: a sub-task's own change that was undone, a later note that
    //      begins like a closing line, and words that were written without any line. Keys: suggestions put away with Esc
    //      come back when the text changes, Ctrl+Z on a select or a checkbox, and keys typed right behind the key that
    //      opens a box. The card: nothing can be tapped beside its head, a message over the circle does not move the list,
    //      and a task closed, reopened or deleted elsewhere says so.
    {
      const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
      const idOf = c => page.evaluate(x => [...window.__yk.S.tasks.values()].find(v => v.content === x).id, c);
      const hist = c => page.evaluate(x => { const k = window.__yk, t = [...k.S.tasks.values()].find(v => v.content === x); return k.timelineOf(t).map(e => (e.by || '-') + ': ' + e.text); }, c);
      const clock = v => page.evaluate(x => { window.__YK_NOW__ = x; }, v);
      const act = (fn, ...a) => page.evaluate(([fn, a]) => window.__yk.A[fn](...a), [fn, a]).then(() => page.waitForTimeout(120));
      // what a Claude session does from outside: it writes fields, and only the lines it names
      const raw = async (c, f) => { await page.evaluate(([x, f]) => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return window.__YK_DB__.doc('tasks/' + t.id).update(f); }, [c, f]); await page.waitForTimeout(150); };
      const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
      const undo = async () => { await page.locator('.toast button[data-undo]').last().click(); await page.waitForTimeout(150); };
      const brief = t => t && [t.checked ? (t.closedAs || 'closed') : 'open', t.closedWhy || ''].join('/');
      const texts = async c => Object.values((await T(c)).log || {}).map(e => e.by + ': ' + e.text);
      // what the card of a closed task says about its sub-tasks (read in the Closed view, then put away), and one of its lines taken
      const circle = async c => { const k = page.locator('.task', { hasText: c }).first().locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(100); };
      const cardNotes = async c => { await circle(c); const n = (await page.locator('.cc-note > div').allInnerTexts()).join(' / '); await page.keyboard.press('Escape'); await page.waitForSelector('.cc', { state: 'detached' }); await page.waitForTimeout(100); return n; };
      const change = async (c, line) => { await circle(c); await page.locator('.cc .mi', { hasText: line }).click(); await page.waitForTimeout(250); return (await page.locator('.toast').last().innerText()).replace(/\s*Undo\s*$/, '').trim(); };
      const PAR = 'Plan the garden party', K1 = 'Order the tent', K2 = 'Send the invitations', K3 = 'Borrow the tables';
      await page.evaluate(([p, ...ks]) => { const k = window.__yk, id = k.A.addTask({ content: p }); for (const c of ks) k.A.addTask({ content: c, parentId: id }); }, [PAR, K1, K2, K3]); await page.waitForTimeout(150);
      const ALL = 'Also reopens the 3 sub-tasks closed with it. / A change of outcome also changes them.', TWO = 'Also reopens the 3 sub-tasks closed with it. / A change of outcome also changes 2 of them.', WHY = 'Plan changed: trip cancelled';
      let h, v, n;
      await clock('2026-11-10T19:00:00+09:00'); await act('closeTask', await idOf(PAR), 'notneeded', WHY); await quiet();
      await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.closed-f'); await page.waitForTimeout(200);
      // 1. A sub-task changed on its own is its own matter. When that change is undone it follows its parent again.
      await clock('2026-11-10T19:01:00+09:00'); await act('closeTask', await idOf(K1), 'done'); const own1 = await cardNotes(PAR);
      await clock('2026-11-10T19:01:20+09:00'); await undo(); await quiet(); h = await hist(K1); n = await cardNotes(PAR);
      check('a sub-task changed on its own and that change undone: the history says so, and the parent\'s card counts the sub-task in again',
        own1 === TWO && n === ALL && h.slice(-3).join(' | ') === 'you: Not needed: ' + WHY + ' | you: Changed to done | you: Change undone' && brief(await T(K1)) === 'notneeded/' + WHY, own1 + ' :: ' + n + ' :: ' + h.slice(-4).join(' | '));
      await clock('2026-11-10T19:02:00+09:00'); const m1 = await change(PAR, 'Change to done'); v = [await T(PAR), await T(K1), await T(K2), await T(K3)].map(brief);
      check('"Change to done" on the parent then takes that sub-task along with the others', m1 === '4 tasks changed to done' && v.join(' | ') === 'done/ | done/ | done/ | done/', m1 + ' :: ' + v.join(' | '));
      await clock('2026-11-10T19:02:20+09:00'); await undo(); await quiet(); v = [await T(PAR), await T(K1), await T(K2), await T(K3)].map(brief); n = await cardNotes(PAR); h = await hist(K2);
      check('Undo of the parent\'s change puts all four back, and they still follow the parent', v.every(x => x === 'notneeded/' + WHY) && n === ALL && h.slice(-2).join(' | ') === 'you: Changed to done | you: Change undone', v.join(' | ') + ' :: ' + n + ' :: ' + h.slice(-3).join(' | '));
      await clock('2026-11-10T19:04:00+09:00'); await act('closeTask', await idOf(K2), 'notneeded', 'Someone else did it: Ken'); const own2 = await cardNotes(PAR);
      await clock('2026-11-10T19:04:20+09:00'); await undo(); await quiet(); n = await cardNotes(PAR); h = await hist(K2);
      check('the same for a sub-task whose reason alone was changed and put back', own2 === TWO && n === ALL && h.slice(-2).join(' | ') === 'you: Reason: Someone else did it: Ken | you: Change undone' && brief(await T(K2)) === 'notneeded/' + WHY, own2 + ' :: ' + n + ' :: ' + h.slice(-3).join(' | '));
      await clock('2026-11-10T19:05:00+09:00'); await act('closeTask', await idOf(K3), 'notneeded', 'Too late'); await quiet();
      await clock('2026-11-10T19:06:00+09:00'); await act('closeTask', await idOf(K3), 'notneeded', 'Solved itself'); await clock('2026-11-10T19:06:20+09:00'); await undo(); await quiet(); n = await cardNotes(PAR);
      check('a sub-task changed twice on its own, with only the second change undone, stays its own matter', n === TWO && brief(await T(K3)) === 'notneeded/Too late', n + ' :: ' + brief(await T(K3)));
      // 2. What happened before the close that the family shares now does not count: reopened and closed again together, all follow.
      await clock('2026-11-10T19:08:00+09:00'); await act('reopenTask', await idOf(PAR), true); await quiet();
      await clock('2026-11-10T19:09:00+09:00'); await act('closeTask', await idOf(PAR), 'notneeded', 'Plan changed: no move this year'); await quiet(); n = await cardNotes(PAR);
      check('a sub-task that was its own matter, reopened and closed again together with its parent, follows the parent again', n === ALL && (await T(K3)).closedWhy === 'Plan changed: no move this year', n + ' :: ' + brief(await T(K3)));
      // 3. A session rewrites one sub-task's reason through the fields alone (no line). Another reason is no sign of an own
      //    change (a session closes each sub-task in its own words): the sub-task follows its parent, and its words, which
      //    no line holds, are written down before the change replaces them.
      await raw(K1, { closedWhy: 'Ken already booked it', closedBy: 'claude' }); n = await cardNotes(PAR);
      await clock('2026-11-10T19:10:00+09:00'); const m2 = await change(PAR, 'Change to done'); v = [await T(PAR), await T(K1), await T(K2), await T(K3)].map(brief); h = await hist(K1);
      check('a sub-task whose reason a Claude session rewrote without a line in the history follows its parent, and its words are written down before the change replaces them',
        n === ALL && m2 === '4 tasks changed to done' && v.join(' | ') === 'done/ | done/ | done/ | done/' && h.slice(-2).join(' | ') === 'app: Before this change: Not needed: Ken already booked it | you: Changed to done' && (await texts(K2)).every(x => !/Before this change/.test(x)), n + ' :: ' + m2 + ' :: ' + v.join(' | ') + ' :: ' + h.slice(-3).join(' | '));
      await clock('2026-11-10T19:10:20+09:00'); await undo(); await quiet(); n = await cardNotes(PAR); v = [await T(PAR), await T(K1), await T(K2), await T(K3)].map(brief);
      check('Undo gives that sub-task its own words back, and it still follows its parent', n === ALL && v.join(' | ') === 'notneeded/Plan changed: no move this year | notneeded/Ken already booked it | notneeded/Plan changed: no move this year | notneeded/Plan changed: no move this year', n + ' :: ' + v.join(' | '));
      await clock('2026-11-10T19:11:00+09:00'); const m2b = await change(PAR, 'Change to done'); const twice = (await texts(K1)).filter(x => /Before this change/.test(x));
      await clock('2026-11-10T19:11:20+09:00'); await undo(); await quiet();
      check('words that the history holds already are not written down a second time', m2b === '4 tasks changed to done' && twice.join() === 'app: Before this change: Not needed: Ken already booked it' && brief(await T(K1)) === 'notneeded/Ken already booked it', m2b + ' :: ' + twice.join(' | ') + ' :: ' + brief(await T(K1)));
      // 4. A family that a session closed together, each with the same result and a line in other words: the sub-tasks follow,
      //    and the result that no line holds is written down before the change replaces it.
      const P2 = 'Plan the class trip', Q1 = 'Ask for the bus prices', Q2 = 'Collect the forms', C2 = '2026-11-10T10:15:00.000Z';
      await page.evaluate(([p, a, b]) => { const k = window.__yk, id = k.A.addTask({ content: p }); k.A.addTask({ content: a, parentId: id }); k.A.addTask({ content: b, parentId: id }); }, [P2, Q1, Q2]); await page.waitForTimeout(150);
      for (const c of [P2, Q1, Q2]) await raw(c, { checked: true, completedAt: C2, closedAs: 'done', closedWhy: 'Sent it by post', closedBy: 'claude', log: { s1: { at: C2, by: 'claude', text: 'Done: mailed everything on Monday' } } });
      n = await cardNotes(P2); await clock('2026-11-10T19:20:00+09:00');
      await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(P2)); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
      const also = (await page.locator('.nn-dlg .nn-also').allInnerTexts()).join(''); await page.locator('.nn-dlg button[type=submit]').click(); await page.waitForTimeout(250);
      v = [await T(P2), await T(Q1), await T(Q2)].map(brief); const kept = []; for (const c of [P2, Q1, Q2]) kept.push((await texts(c)).filter(x => /Before this change/.test(x)).join());
      check('sub-tasks that a session closed with their parent, with the same result and a line in other words, follow the parent; the result that no line held is written down first',
        n === 'Also reopens the 2 sub-tasks closed with it. / A change of outcome also changes them.' && also === 'Also changes the 2 sub-tasks closed with it.' && v.join(' | ') === 'notneeded/ | notneeded/ | notneeded/' && kept.every(x => x === 'app: Before this change: Completed: Sent it by post'), n + ' :: ' + also + ' :: ' + v.join(' | ') + ' :: ' + kept.join(' | '));
      await quiet();
      // 4b. A family that a session closed together, each sub-task with its own reason and a closing line in other words
      //     (what the data notes tell a session to do): the sub-tasks follow their parent, also after the parent's own
      //     reason was reworded, and each keeps its own words in its history.
      const P3 = 'Plan the school fair', R1 = 'Book the hall', R2 = 'Print the posters', R3 = 'Find two helpers', C3 = '2026-11-10T10:30:00.000Z';
      await page.evaluate(([p, ...ks]) => { const k = window.__yk, id = k.A.addTask({ content: p }); for (const c of ks) k.A.addTask({ content: c, parentId: id }); }, [P3, R1, R2, R3]); await page.waitForTimeout(150);
      await raw(P3, { checked: true, completedAt: C3, closedAs: 'notneeded', closedWhy: 'The fair is cancelled', closedBy: 'claude', log: { s1: { at: C3, by: 'claude', text: 'Closed: the school called it off' } } });
      for (const [c, w] of [[R1, 'No hall needed'], [R2, 'Nothing to announce'], [R3, 'Added to the January list instead']]) await raw(c, { checked: true, completedAt: C3, closedAs: 'notneeded', closedWhy: w, closedBy: 'claude', log: { s1: { at: C3, by: 'claude', text: 'Not needed any more, see the chat of 10 Nov' } } });
      const fam0 = await cardNotes(P3);
      await clock('2026-11-10T19:21:00+09:00'); await act('closeTask', await idOf(P3), 'notneeded', 'Moved to spring'); await quiet(); const fam1 = await cardNotes(P3);
      await clock('2026-11-10T19:22:00+09:00'); const m3 = await change(P3, 'Change to done'); v = [await T(P3), await T(R1), await T(R2), await T(R3)].map(brief);
      const own3 = []; for (const c of [R1, R2, R3]) own3.push((await texts(c)).filter(x => /Before this change/.test(x)).join());
      check('sub-tasks that a session closed with their parent, each in its own words, follow the parent, also after the parent\'s reason was reworded; each keeps its own words in its history',
        fam0 === ALL && fam1 === ALL && m3 === '4 tasks changed to done' && v.join(' | ') === 'done/ | done/ | done/ | done/' && own3.join(' | ') === 'app: Before this change: Not needed: No hall needed | app: Before this change: Not needed: Nothing to announce | app: Before this change: Not needed: Added to the January list instead',
        fam0 + ' :: ' + fam1 + ' :: ' + m3 + ' :: ' + v.join(' | ') + ' :: ' + own3.join(' | '));
      await quiet();
      const W = 'Water the plants', D = 'Clean the desk', TOP = 'Top up the transit card', CARD = 'Buy a birthday card', PHONE = 'Pay the phone bill', DENT = 'Call the dentist to move the appointment', BANK = 'Ask the bank about the wire limit';
      await raw(W, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'notneeded', closedWhy: 'The neighbour does it now', closedBy: 'claude', log: { s1: { at: '2026-11-10T09:00:00.000Z', by: 'claude', text: 'Not needed: handed over' } } });
      await clock('2026-11-10T19:25:00+09:00'); await act('closeTask', await idOf(W), 'notneeded', 'Too late'); h = await hist(W);
      check('a reason that no line of the history holds is written down before "Change the reason…" replaces it', h.slice(-3).join(' | ') === 'claude: Not needed: handed over | app: Before this change: Not needed: The neighbour does it now | you: Reason: Too late', h.slice(-4).join(' | '));
      await quiet();
      // 4c. The words are kept also when the closing line that is stored in the same step cannot hold them (the result was
      //     edited since the close, so only the outcome of the close is known), and a short reason that some other line
      //     happens to contain ("Added" is in every history) is not taken for known.
      const SHOE = 'Take the shoes to the repair shop', LAMP = 'Replace the hallway lamp', MILK = 'Buy oat milk', KEYS = 'Copy the spare key';
      await page.evaluate(cs => { for (const c of cs) window.__yk.A.addTask({ content: c }); }, [SHOE, LAMP, MILK, KEYS]); await page.waitForTimeout(150);
      await raw(SHOE, { checked: true, completedAt: '2026-11-10T10:25:10.000Z', closedAs: 'done', closedWhy: 'Sent by courier, tracking no. 4471', closedBy: 'claude', log: { e1: { at: '2026-11-10T10:25:30.000Z', by: 'claude', text: 'Result: Sent by courier' } } });
      await clock('2026-11-10T19:26:00+09:00'); await act('closeTask', await idOf(SHOE), 'notneeded', 'Mistake'); h = await hist(SHOE);
      check('a result written without a line is kept also when the closing line stored with it cannot hold it', h.slice(-4).join(' | ') === 'claude: Completed | claude: Result: Sent by courier | app: Before this change: Completed: Sent by courier, tracking no. 4471 | you: Changed to not needed: Mistake', h.slice(-5).join(' | '));
      await quiet();
      await clock('2026-11-10T19:27:00+09:00'); await act('closeTask', await idOf(LAMP), 'notneeded', 'Too late'); await quiet(); await raw(LAMP, { closedWhy: 'Added', closedBy: 'claude' });
      await clock('2026-11-10T19:28:00+09:00'); await act('closeTask', await idOf(LAMP), 'done'); h = await hist(LAMP);
      check('a short reason that an unrelated line happens to contain is not taken for known: it is written down', h.slice(-3).join(' | ') === 'you: Not needed: Too late | app: Before this change: Not needed: Added | you: Changed to done', h.slice(-4).join(' | '));
      await quiet();
      // 4d. A reopening empties the fields that said what the close was: the history keeps it, also for a close that a
      //     session made without a line, or with a line in other words. Its Undo brings the fields back and adds no second line.
      await raw(MILK, { checked: true, completedAt: '2026-11-10T10:28:10.000Z', closedAs: 'notneeded', closedWhy: 'Ken took it over', closedBy: 'claude' });
      await raw(KEYS, { checked: true, completedAt: '2026-11-10T10:28:10.000Z', closedAs: 'notneeded', closedWhy: 'Ken took it over', closedBy: 'claude', log: { s1: { at: '2026-11-10T10:28:10.000Z', by: 'claude', text: 'Not needed - handed over' } } });
      await clock('2026-11-10T19:29:00+09:00'); await act('reopenTask', await idOf(MILK), true); await quiet(); await act('reopenTask', await idOf(KEYS), true); h = [(await hist(MILK)).slice(-2).join(' > '), (await hist(KEYS)).slice(-3).join(' > ')];
      check('a reopening keeps what the close was: the closing line of a close that had none, and the reason that no line held',
        brief(await T(MILK)) === 'open/' && h[0] === 'claude: Not needed: Ken took it over > you: Reopened' && h[1] === 'claude: Not needed - handed over > app: Before this change: Not needed: Ken took it over > you: Reopened', h.join(' | '));
      await clock('2026-11-10T19:29:20+09:00'); await undo(); await quiet(); h = await hist(KEYS);
      check('Undo of the reopening brings outcome and reason back and adds no second closing line', brief(await T(KEYS)) === 'notneeded/Ken took it over' && h.filter(x => /Not needed/.test(x)).length === 2 && h.slice(-1)[0] === 'you: Reopening undone', brief(await T(KEYS)) + ' :: ' + h.slice(-4).join(' | '));
      await clock('2026-11-10T19:30:00+09:00'); await act('reopenTask', await idOf(K2), true); h = await hist(K2);
      check('a task that the app closed has its closing line already: its reopening adds only "Reopened"', h.slice(-1)[0] === 'you: Reopened' && h.filter(x => /Before this change/.test(x)).length === 0 && h.filter(x => /^you: Not needed: Plan changed: no move this year$/.test(x)).length === 1, h.slice(-4).join(' | '));
      await undo(); await quiet();
      // 4e. A close whose time lies before an older "Reopened" line (a session closed the task again and gave the close an
      //     earlier time): its closing line is stored once and shown once, however often the task is reopened or changed.
      const GYM = 'Pay the gym fee', BOOK = 'Lend the book to Mika', PHOTO = 'Send the photos to grandma';
      await page.evaluate(cs => { for (const c of cs) window.__yk.A.addTask({ content: c }); }, [GYM, BOOK, PHOTO]); await page.waitForTimeout(150);
      await clock('2026-11-10T19:31:00+09:00'); await act('closeTask', await idOf(GYM), 'done', 'Paid'); await quiet();
      await clock('2026-11-10T19:32:00+09:00'); await act('reopenTask', await idOf(GYM));
      await raw(GYM, { checked: true, completedAt: '2026-11-10T03:00:00.000Z', closedAs: 'done', closedWhy: 'Did it at lunch', closedBy: 'claude' });
      const lunch = x => x.filter(l => /Completed: Did it at lunch$/.test(l)).length, g0 = lunch(await hist(GYM));
      await clock('2026-11-10T19:33:00+09:00'); await act('reopenTask', await idOf(GYM), true); await clock('2026-11-10T19:33:20+09:00'); await undo(); await quiet(); const g1 = [lunch(await hist(GYM)), lunch(await texts(GYM))];
      await clock('2026-11-10T19:34:00+09:00'); await act('reopenTask', await idOf(GYM), true); await clock('2026-11-10T19:34:20+09:00'); await undo(); await quiet();
      await clock('2026-11-10T19:35:00+09:00'); await act('closeTask', await idOf(GYM), 'notneeded', 'No'); await quiet(); const g2 = [lunch(await hist(GYM)), lunch(await texts(GYM))], gb = (await texts(GYM)).filter(x => /Before this change/.test(x)).length;
      // after the change the line built for that close is a bare "Completed": the stored line of the same moment says the same and more, so no second one is shown or stored
      const bare = x => x.filter(l => /: Completed$/.test(l)).length, g3 = [bare(await hist(GYM)), bare(await texts(GYM))];
      await clock('2026-11-10T19:36:00+09:00'); await act('reopenTask', await idOf(GYM), true); await clock('2026-11-10T19:36:20+09:00'); await undo(); await quiet();
      const g4 = [bare(await hist(GYM)), bare(await texts(GYM)), lunch(await hist(GYM)), lunch(await texts(GYM))];
      check('a close with a time before an older "Reopened" line: its closing line is stored once and shown once, however often the task is reopened or changed',
        g0 === 1 && g1.join() === '1,1' && g2.join() === '1,1' && gb === 0 && g3.join() === '0,0' && g4.join() === '0,0,1,1' && brief(await T(GYM)) === 'notneeded/No', [g0, g1, g2, gb, g3, g4, brief(await T(GYM))].join(' :: '));
      // 4e2. Two closes of one task in the same words at different times are two closes: each keeps its own line.
      const FORM = 'Send the tax form'; await page.evaluate(c => window.__yk.A.addTask({ content: c }), FORM); await page.waitForTimeout(150);
      await raw(FORM, { checked: true, completedAt: '2026-11-10T10:42:00.000Z', closedAs: 'done', closedWhy: 'Sent', closedBy: 'claude' });
      await clock('2026-11-10T19:43:00+09:00'); await act('reopenTask', await idOf(FORM)); await quiet();
      await raw(FORM, { checked: true, completedAt: '2026-11-10T10:50:00.000Z', closedAs: 'done', closedWhy: 'Sent', closedBy: 'claude' });
      const sent = x => x.filter(l => /Completed: Sent$/.test(l)).length, f0 = sent(await hist(FORM));
      await clock('2026-11-10T19:52:00+09:00'); await act('reopenTask', await idOf(FORM), true); await clock('2026-11-10T19:52:20+09:00'); await undo(); await quiet();
      const f1 = [sent(await hist(FORM)), sent(await texts(FORM))];
      check('two closes of one task in the same words at different times each keep their own line', f0 === 2 && f1.join() === '2,2', [f0, f1].join(' :: '));
      // 4e3. A stored line of the closing time that only begins with the same letters says something else: a close that a
      //      session put back in other words keeps its own line.
      const RENT = 'Pay the rent'; await page.evaluate(c => window.__yk.A.addTask({ content: c }), RENT); await page.waitForTimeout(150);
      await raw(RENT, { checked: true, completedAt: '2026-11-10T10:55:00.000Z', closedAs: 'done', closedWhy: 'Paid in cash', closedBy: 'claude' });
      await clock('2026-11-10T19:57:00+09:00'); await act('reopenTask', await idOf(RENT)); await quiet();
      await raw(RENT, { checked: true, completedAt: '2026-11-10T10:55:00.000Z', closedAs: 'done', closedWhy: 'Paid', closedBy: 'claude' });
      const r0 = (await hist(RENT)).filter(l => /Completed: Paid( in cash)?$/.test(l)).map(l => l.replace(/^.*Completed: /, '')).sort().join('|');
      check('a stored line of the closing time that only begins with the same letters is another statement: the close keeps its own line', r0 === 'Paid|Paid in cash', r0);
      // 4f. A reason counts as known only when a line states exactly it: not when its letters stand inside another word, and
      //     not when its words stand in a sentence that says something else.
      await raw(BOOK, { checked: true, completedAt: '2026-11-10T10:36:00.000Z', closedAs: 'notneeded', closedWhy: 'ok', closedBy: 'claude', log: { s1: { at: '2026-11-10T10:36:00.000Z', by: 'claude', text: 'Closed: the book was taken' } } });
      await raw(PHOTO, { checked: true, completedAt: '2026-11-10T10:36:00.000Z', closedAs: 'done', closedWhy: 'Sent', closedBy: 'claude', log: { s1: { at: '2026-11-10T10:36:00.000Z', by: 'claude', text: 'Done: he never sent it, Ken did' } } });
      await clock('2026-11-10T19:37:00+09:00'); await act('reopenTask', await idOf(BOOK)); await act('closeTask', await idOf(PHOTO), 'notneeded', 'Mistake'); await quiet();
      h = [(await hist(BOOK)).slice(-3).join(' > '), (await hist(PHOTO)).slice(-3).join(' > ')];
      check('a reason whose letters only stand inside another word or sentence of a line is not taken for known: it is written down',
        h[0] === 'claude: Closed: the book was taken > app: Before this change: Not needed: ok > you: Reopened' && h[1] === 'claude: Done: he never sent it, Ken did > app: Before this change: Completed: Sent > you: Changed to not needed: Mistake', h.join(' | '));
      // 4g. Words that were written down once are known from then on, also a reason of two lines: a second change or
      //     reopening writes them down no second time.
      const PLUMB = 'Call the plumber'; await page.evaluate(c => window.__yk.A.addTask({ content: c }), PLUMB); await page.waitForTimeout(150);
      await raw(PLUMB, { checked: true, completedAt: '2026-11-10T10:38:00.000Z', closedAs: 'notneeded', closedWhy: 'He came by himself.\nNo call needed', closedBy: 'claude', log: { s1: { at: '2026-11-10T10:38:00.000Z', by: 'claude', text: 'Closed after the visit' } } });
      const nKept = x => x.filter(l => /Before this change/.test(l)).length;
      await clock('2026-11-10T19:39:00+09:00'); await act('reopenTask', await idOf(PLUMB), true); await clock('2026-11-10T19:39:20+09:00'); await undo(); await quiet(); const k1 = nKept(await hist(PLUMB));
      await clock('2026-11-10T19:40:00+09:00'); await act('reopenTask', await idOf(PLUMB), true); await clock('2026-11-10T19:40:20+09:00'); await undo(); await quiet(); const k2 = nKept(await hist(PLUMB));
      await clock('2026-11-10T19:41:00+09:00'); await act('closeTask', await idOf(PLUMB), 'done', ''); await quiet(); const k3 = nKept(await hist(PLUMB));
      check('words that were written down once are known from then on, also a reason of two lines: no second copy at the next reopening or change', k1 === 1 && k2 === 1 && k3 === 1 && brief(await T(PLUMB)) === 'done/', [k1, k2, k3, brief(await T(PLUMB))].join(' :: '));
      // 5. Which line is the closing line of a close: one written around the closing time. A note written later is a note.
      await raw(D, { checked: true, completedAt: '2026-11-08T09:00:00.000Z', closedAs: 'notneeded', closedWhy: 'Duplicate of the other desk task', closedBy: 'claude', log: { n1: { at: '2026-11-10T08:00:00.000Z', by: 'claude', text: 'Done: also removed the calendar entry for it' } } });
      const late0 = (await hist(D)).slice(-2).join(' | ');
      await clock('2026-11-10T19:30:00+09:00'); await act('closeTask', await idOf(D), 'done'); h = await hist(D);
      check('a session\'s note two days after its close that begins with "Done" is a note: the close keeps its own line with its reason, also after a change of outcome',
        late0 === 'claude: Not needed: Duplicate of the other desk task | claude: Done: also removed the calendar entry for it' && h.slice(-3).join(' | ') === late0 + ' | you: Changed to done' && (await texts(D)).includes('claude: Not needed: Duplicate of the other desk task'), h.slice(-4).join(' | '));
      await quiet();
      await raw(TOP, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'done', closedWhy: 'Topped up at the station', closedBy: 'claude', log: { n1: { at: '2026-11-10T09:10:00.000Z', by: 'claude', text: 'Closed the browser tab' } } });
      await raw(CARD, { checked: true, completedAt: '2026-11-10T09:00:00.000Z', closedAs: 'done', closedWhy: 'Sent it', closedBy: 'claude', log: { s1: { at: '2026-11-10T08:59:00.000Z', by: 'claude', text: 'Done: sent it' } } });
      h = (await hist(TOP)).slice(-2).join(' > ') + ' | ' + (await hist(CARD)).filter(x => /: (Completed|Done)/.test(x)).join(' > ');
      check('a note ten minutes after the close does not stand in for its closing line; a session\'s closing line one minute before the closing time is that line',
        h === 'claude: Completed: Topped up at the station > claude: Closed the browser tab | claude: Done: sent it', h);
      await raw(PHONE, { checked: true, completedAt: '2026-11-09T09:00:00.000Z', closedAs: 'notneeded', closedWhy: 'No longer needed: paid by the office', closedBy: 'claude', log: { o1: { at: '2026-11-03T09:00:00.000Z', by: 'you', text: 'Completed' } } });
      h = await hist(PHONE);
      check('an older closing line, a reopening that left no line and a new close days later: the new close has its own line', h.slice(-2).join(' | ') === 'you: Completed | claude: Not needed: No longer needed: paid by the office', h.slice(-3).join(' | '));
      await raw(DENT, { checked: true, completedAt: '2026-11-09T09:00:00.000Z', closedAs: 'done', closedWhy: 'Moved to Friday', closedBy: 'claude', log: { o1: { at: '2026-11-03T09:00:00.000Z', by: 'you', text: 'Completed' }, o2: { at: '2026-11-03T09:10:00.000Z', by: 'you', text: 'Changed to not needed: Duplicate' } } });
      h = await hist(DENT);
      check('closed, changed, reopened without a line and closed again by a session: the line of the new close is that close, with its own result', h.slice(-3).join(' | ') === 'you: Completed | you: Changed to not needed: Duplicate | claude: Completed: Moved to Friday', h.slice(-4).join(' | '));
      await raw(BANK, { checked: true, completedAt: '2026-11-10T09:31:00.000Z', closedAs: 'notneeded', closedWhy: 'The habit stopped', closedBy: 'claude', log: { r1: { at: '2026-11-10T09:30:40.000Z', by: 'claude', text: 'done this round: ten minutes' } } });
      h = await hist(BANK);
      check('a line about one round written in small letters ("done this round") right before the close is not taken for the closing line', h.slice(-2).join(' | ') === 'claude: done this round: ten minutes | claude: Not needed: The habit stopped', h.slice(-3).join(' | '));
      check('no page errors (history, fifth round)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // Keys (still part G): suggestions put away with Esc come back when the text changes; Ctrl+Z with the keyboard on a
    // select or a checkbox empties no field; keys sent right behind the key or click that opens a box land in its field.
    {
      const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
      await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
      const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
      const val = sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.value : null; }, sel);
      const n = sel => page.locator(sel).count(), w = ms => page.waitForTimeout(ms || 150);
      const hasKb = id => page.waitForFunction(i => document.activeElement && document.activeElement.id === i, id);
      const on = () => page.evaluate(() => { const a = document.activeElement; return a ? a.id || a.tagName : null; });
      const home = async () => { for (let i = 0; i < 6 && (await n('.popwrap, .dlg, .find, .qa, .detail, .ed')) > 0; i++) { await page.keyboard.press('Escape'); await w(120); } await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }); };
      // 1. quick add: Esc puts the suggestions away for the text as it is; any change of the text brings them back
      await page.keyboard.press('q'); await hasKb('qa-name'); await page.keyboard.type('#'); await w(); const s0 = await n('.qa .menu .mi');
      await page.keyboard.press('Escape'); await w(); const s1 = await n('.qa .menu .mi'), open1 = await n('.qa');
      await page.keyboard.press('Backspace'); await w(); await page.keyboard.type('#'); await w(); const s2 = await n('.qa .menu .mi');
      check('quick add: suggestions put away with Esc come back when the "#" is deleted and typed again', s0 > 0 && s1 === 0 && open1 === 1 && s2 === s0, [s0, s1, open1, s2].join());
      await page.keyboard.press('Escape'); await w(); const s3 = await n('.qa .menu .mi'); await page.keyboard.type('c'); await w(); const s4 = await n('.qa .menu .mi');
      await page.keyboard.press('Backspace'); await w(); const s5 = await n('.qa .menu .mi');
      check('and when a letter typed behind it is deleted again', s3 === 0 && s4 > 0 && s5 === s0 && (await val('#qa-name')) === '#', [s3, s4, s5, await val('#qa-name')].join());
      // 1b. A cursor that only moves changes no text: the suggestions stay away, also when it moves into the word.
      await page.keyboard.type('o'); await w(); const c0 = await n('.qa .menu .mi'); await page.keyboard.press('Escape'); await w(); const c1 = await n('.qa .menu .mi');
      await page.keyboard.press('ArrowLeft'); await w(); const c2 = await n('.qa .menu .mi'), at2 = await page.evaluate(() => document.activeElement.selectionStart);
      await page.keyboard.press('Home'); await w(); await page.keyboard.press('End'); await w(); await page.keyboard.press('ArrowLeft'); await w(); const c3 = await n('.qa .menu .mi'), open2 = await n('.qa');
      await page.keyboard.press('End'); await w(); await page.keyboard.press('Backspace'); await w(); const c4 = await n('.qa .menu .mi');
      check('suggestions put away with Esc stay away while only the cursor moves, also into the word, and come back when the text changes',
        c0 > 0 && c1 === 0 && c2 === 0 && at2 === 1 && c3 === 0 && open2 === 1 && c4 === s0 && (await val('#qa-name')) === '#', [c0, c1, c2, at2, c3, open2, c4, await val('#qa-name')].join());
      // 1c. Esc with the cursor in the middle of the text (the suggestions belong to the word before it): away as well, and they stay away.
      await page.keyboard.type('o abc'); await w(); await page.keyboard.press('Home'); await w(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await w();
      const e0 = await n('.qa .menu .mi'), at3 = await page.evaluate(() => document.activeElement.selectionStart); await page.keyboard.press('Escape'); await w(); const e1 = await n('.qa .menu .mi'), open3 = await n('.qa');
      await page.keyboard.press('ArrowLeft'); await w(); await page.keyboard.press('ArrowRight'); await w(); const e2 = await n('.qa .menu .mi');
      check('Esc with the cursor in the middle of the text puts the suggestions away too, and they stay away while the cursor moves', e0 > 0 && at3 === 2 && e1 === 0 && open3 === 1 && e2 === 0 && (await val('#qa-name')) === '#o abc', [e0, at3, e1, open3, e2, await val('#qa-name')].join());
      await home();
      // 2. the add line under the list stays open for the next task: its suggestions are there again
      await page.locator('button', { hasText: 'Add task' }).last().click(); await page.waitForSelector('.ed textarea'); await w(200);
      const ed = () => page.evaluate(() => { const a = document.activeElement; return { val: a ? a.value : null, list: document.querySelectorAll('.ed .menu .mi').length }; });
      await page.keyboard.type('#'); await w(); const a0 = await ed(); await page.keyboard.press('Escape'); await w(); const a1 = await ed();
      await page.keyboard.press('Enter'); await w(300); const a2 = await ed(); await page.keyboard.type('#'); await w(); const a3 = await ed();
      check('the add line: Esc on its suggestions, Enter adds the task with the sign in its name, and "#" in the next task shows the suggestions again',
        a0.list > 0 && a1.list === 0 && a1.val === '#' && a2.val === '' && a3.list === a0.list && !!(await T('#')), JSON.stringify([a0, a1, a2, a3]));
      await home();
      // 3. Ctrl+Z with the keyboard on a select or a checkbox: nothing typed elsewhere in the box is taken out
      await page.click('button[aria-label="Add project"]'); await page.waitForSelector('.dlg #f-name'); await hasKb('f-name');
      await page.keyboard.type('Garden'); await page.keyboard.press('Tab'); await w(); const on1 = await on(); await page.keyboard.press('ArrowDown'); await w();
      await page.keyboard.press('Control+z'); await w(300); const n1 = await val('#f-name');
      await page.click('#f-isFavorite'); await w(); const on2 = await on(); await page.keyboard.press('Control+z'); await w(300); const n2 = await val('#f-name');
      check('a form box: Ctrl+Z with the keyboard on its select or on its checkbox does not empty the name typed in it', on1 === 'f-color' && on2 === 'f-isFavorite' && n1 === 'Garden' && n2 === 'Garden' && (await n('.dlg')) === 1, [on1, on2, n1, n2].join());
      await page.click('#f-name'); await page.keyboard.press('Control+z'); await w(300); const n3 = await val('#f-name');
      check('in the name field itself Ctrl+Z is still the text\'s own undo', n3 !== 'Garden', JSON.stringify(n3));
      await home();
      // 4. Keys in one burst, sent without waiting for the box: the field has the keyboard before the next key arrives
      const cdp = await ctx.newCDPSession(page);
      const vk = k => (k === '/' ? 191 : k.toUpperCase().charCodeAt(0)), code = k => (k === '/' ? 'Slash' : 'Key' + k.toUpperCase());
      const keyEv = k => [cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: code(k), text: k, windowsVirtualKeyCode: vk(k) }), cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code(k), windowsVirtualKeyCode: vk(k) })];
      const burst = keys => Promise.all(keys.flatMap(keyEv));
      const clickBurst = async (sel, keys) => { const r = await page.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left + Math.min(20, b.width / 2), y: b.top + b.height / 2 }; }, sel);
        await Promise.all([cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 }), cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 }), ...keys.flatMap(keyEv)]); };
      await burst(['/', 'a', 'b', 'c']); await page.waitForSelector('#search-in'); await w(300); const b1 = await val('#search-in'); await home();
      await burst(['q', 'a', 'b', 'c']); await page.waitForSelector('#qa-name'); await w(300); const b2 = await val('#qa-name'); await home();
      await clickBurst('button[aria-label="Add project"]', ['a', 'b', 'c']); await page.waitForSelector('#f-name'); await w(300); const b3 = await val('#f-name'); await home();
      const tid = await page.evaluate(() => [...window.__yk.S.tasks.values()].find(v => v.content === 'Fix the broken bike light').id);
      await page.evaluate(i => window.__yk.UI.openTask(i), tid); await page.waitForSelector('.dt-title'); await w(250);
      await clickBurst('.dt-title', ['x', 'y', 'z']); await w(300); const b4 = await val('#dt-title'); await home();
      check('keys typed right behind the key or click that opens a box land in its field: search, quick add, a form box, the task screen\'s name',
        b1 === 'abc' && b2 === 'abc' && b3 === 'abc' && b4 === 'Fix the broken bike lightxyz', JSON.stringify([b1, b2, b3, b4]));
      check('no page errors (keys, fifth round)', errs.length === 0, errs.slice(0, 6).join('\n     '));
      await ctx.close();
    }
    // The card (still part G).
    {
      // (a) A card that scrolls inside (a very low window): a line that has scrolled under the head takes no tap beside the head.
      for (const [w, h, touch] of [[1280, 260, false], [915, 240, true]]) {
        const { ctx, page, errs } = await open(browser, touch ? { viewport: { width: w, height: h }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } });
        await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
        const id = await page.evaluate(() => { const { A, S } = window.__yk, b = new Set(S.tasks.keys()); for (let i = 0; i < 30; i++) A.addTask({ content: 'Strip probe ' + String(i).padStart(2, '0'), projectId: 'inbox' }); return [...S.tasks.keys()].filter(k => !b.has(k))[6]; });
        await page.waitForFunction(i => !!document.querySelector('.view .chk[data-id="' + i + '"]'), id); await page.waitForTimeout(200);
        const p = await page.evaluate(id => { const k = document.querySelector('.view .chk[data-id="' + id + '"]'), v = document.querySelector('.view'), tb = document.querySelector('.topbar'), T = tb ? tb.getBoundingClientRect().bottom : 0; let r = k.getBoundingClientRect(); v.scrollTop += (r.top + r.bottom) / 2 - (T + 18); r = k.getBoundingClientRect(); return { cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2 }; }, id);
        await page.waitForTimeout(100); if (touch) await page.touchscreen.tap(p.cx, p.cy); else await page.mouse.click(p.cx, p.cy);
        await page.waitForSelector('.cc'); await page.waitForTimeout(200);
        const m0 = await page.evaluate(() => { const pop = document.querySelector('.pop'), q = pop.getBoundingClientRect(); return { up: pop.classList.contains('up'), max: pop.scrollHeight - pop.clientHeight, left: q.left, top: q.top, bottom: q.bottom }; });
        const want = Math.min(m0.max, 24);
        if (!touch) { await page.mouse.move(m0.left + 120, (m0.top + Math.min(m0.bottom, h)) / 2); await page.mouse.wheel(0, m0.up ? -want : want); }
        else await page.evaluate(([d, up]) => { const pop = document.querySelector('.pop'); pop.scrollTop += up ? -d : d; }, [want, m0.up]);   // a finger drag inside the card
        await page.waitForTimeout(250);
        const f = await page.evaluate(() => {
          const pop = document.querySelector('.pop'), cc = pop.querySelector('.cc'), q = pop.getBoundingClientRect(), hd = cc.querySelector('.cc-h').getBoundingClientRect(), mis = [...cc.querySelectorAll(':scope > .mi')];
          const what = (x, y) => { const e = document.elementFromPoint(x, y); if (!e) return 'none'; const b = e.closest('button'); return b && b.closest('.cc') ? 'line' : e.closest('.cc-h') ? 'head' : e.closest('.cc') ? 'card' : 'outside'; };
          for (const b of mis) { const r = b.getBoundingClientRect(), a = Math.max(r.top, hd.top, q.top) + 1, z = Math.min(r.bottom, hd.bottom, q.bottom) - 1; if (z - a >= 4) { const y = (a + z) / 2; return { y, at: [1, 2, 3, 7, 40].map(dx => what(q.left + dx, y)).join() }; } }
          return null; });
        if (f) for (const dx of touch ? [2, 7] : [2]) { if (touch) await page.touchscreen.tap(m0.left + dx, f.y); else await page.mouse.click(m0.left + dx, f.y); await page.waitForTimeout(350); }
        const t = await page.evaluate(i => { const t = window.__yk.S.tasks.get(i); return !!t && !t.checked; }, id);
        check((touch ? 'phone held sideways' : 'computer') + ', a window so low that the card scrolls inside: a line that has scrolled under the head cannot be tapped beside the head', m0.max > 4 && !!f && !/line/.test(f.at) && t && (await page.locator('.cc').count()) === 1 && (await page.locator('.toast').count()) === 0,
          'scrolls ' + m0.max + ' ' + JSON.stringify(f) + ' open ' + t + ' card ' + (await page.locator('.cc').count()) + ' ' + (await page.locator('.toast').allInnerTexts()).join('/'));
        check('no page errors (low window, ' + w + 'x' + h + ')', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
      // (b) A narrow window with keys: the circle that has the keyboard is in sight but lies under a message. Enter opens
      //     its card and the list stays where it is.
      {
        const { ctx, page, errs } = await open(browser, { viewport: { width: 700, height: 600 } });
        await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
        const ids = await page.evaluate(() => { const { A, S } = window.__yk, b = new Set(S.tasks.keys()); for (let i = 0; i < 40; i++) A.addTask({ content: 'Jump probe ' + String(i).padStart(2, '0'), projectId: 'inbox' }); return [...S.tasks.keys()].filter(k => !b.has(k)); });
        await page.waitForFunction(i => !!document.querySelector('.view .chk[data-id="' + i + '"]'), ids[39]); await page.waitForTimeout(200);
        await page.evaluate(() => window.__yk.UI.toast('Where a message lies')); await page.waitForSelector('.toast');
        const Y = await page.evaluate(() => { const r = document.querySelector('.toast').getBoundingClientRect(); return (r.top + r.bottom) / 2; });
        await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        await page.evaluate(([id, Y]) => { const k = document.querySelector('.view .chk[data-id="' + id + '"]'), v = document.querySelector('.view'), r = k.getBoundingClientRect(); v.scrollTop += (r.top + r.bottom) / 2 - Y; k.focus({ preventScroll: true }); }, [ids[13], Y]);
        await page.waitForTimeout(100); await page.keyboard.press('Enter'); await page.waitForSelector('.cc'); await page.waitForTimeout(100); await page.keyboard.press('Enter'); await page.waitForSelector('.toast'); await page.waitForTimeout(600);
        const b = await page.evaluate(() => { const a = document.activeElement, v = document.querySelector('.view'), r = a.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return { circle: a.classList.contains('chk'), under: !!(hit && hit.closest('.toast')), st: Math.round(v.scrollTop) }; });
        await page.keyboard.press('Enter'); await page.waitForSelector('.cc', { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(250);
        const a = await page.evaluate(() => ({ st: Math.round(document.querySelector('.view').scrollTop), card: document.querySelectorAll('.cc').length }));
        check('a narrow window, keys only: Enter on a circle that is in sight but lies under a message opens its card and does not move the list', b.circle && b.under && a.card === 1 && a.st === b.st, JSON.stringify(b) + ' -> ' + JSON.stringify(a));
        check('no page errors (circle under a message)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
      // (c) The task is closed, reopened or deleted elsewhere while its card is open: the card closes and says that nothing
      //     was saved. After his own choice it says nothing of the kind.
      {
        const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } });
        await page.goto(PAGE + '#inbox'); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
        const T = c => page.evaluate(x => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x); return t ? JSON.parse(JSON.stringify(t)) : null; }, c);
        const idOf = c => page.evaluate(x => [...window.__yk.S.tasks.values()].find(v => v.content === x).id, c);
        const quiet = () => page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 9000 });
        const said = async () => (await page.locator('.toast').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).join(' / ');
        const circle = async c => { const k = page.locator('.task', { hasText: c }).first().locator('.chk'); await k.scrollIntoViewIfNeeded(); await k.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(120); };
        const outside = (c, f) => page.evaluate(([x, f]) => { const t = [...window.__yk.S.tasks.values()].find(v => v.content === x), d = window.__YK_DB__.doc('tasks/' + t.id); return f ? d.update(f) : d.delete(); }, [c, f || null]);
        const F = 'Fix the broken bike light', D = 'Clean the desk', W = 'Water the plants', BANK = 'Ask the bank about the wire limit';
        await circle(F); await outside(F, { checked: true, completedAt: '2026-11-10T09:31:00.000Z', closedAs: 'done', closedBy: 'claude' }); await page.waitForTimeout(350);
        let c1 = await page.locator('.cc').count(), s1 = await said(), t = await T(F);
        const left1 = await page.locator('.chk[data-id="' + t.id + '"]').count();
        check('the task is closed elsewhere while its card is open: the card closes and says what happened and that nothing was saved; its row has left the list, so it does not say to tap the circle again',
          c1 === 0 && s1 === 'This task was closed elsewhere while its card was open. Nothing was saved.' && left1 === 0 && t.checked && t.closedBy === 'claude', c1 + ' :: ' + s1 + ' :: ' + left1);
        await quiet(); await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.closed-f'); await page.waitForTimeout(200);
        await circle(F); const lines = (await page.locator('.cc > .mi .tx').allInnerTexts()).join('|'); await outside(F, { checked: false, completedAt: null }); await page.waitForTimeout(350);
        c1 = await page.locator('.cc').count(); s1 = await said(); t = await T(F);
        check('a closed task is reopened elsewhere while its card is open: the same', lines === 'Reopen|Change to not needed…' && c1 === 0 && s1 === 'This task was reopened elsewhere while its card was open. Nothing was saved.' && !t.checked, lines + ' :: ' + c1 + ' :: ' + s1);
        await quiet(); await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
        await circle(D); await outside(D); await page.waitForTimeout(350); c1 = await page.locator('.cc').count(); s1 = await said();
        check('the task is deleted elsewhere while its card is open: the card closes and says so', c1 === 0 && s1 === 'This task was deleted elsewhere while its card was open. Nothing was saved.' && !(await T(D)), c1 + ' :: ' + s1);
        await quiet();
        // The Not needed box says the same when its task is deleted elsewhere: the words typed in it are gone with it.
        const LIB = 'Return the library books'; await page.evaluate(i => window.__yk.UI.notNeeded(i), await idOf(LIB)); await page.waitForSelector('.nn-dlg'); await page.waitForTimeout(150);
        await page.locator('#nn-why').fill('my own words'); await outside(LIB); await page.waitForTimeout(350); c1 = await page.locator('.nn-dlg').count(); s1 = await said();
        check('the task is deleted elsewhere while the Not needed box is open: the box closes and says so', c1 === 0 && s1 === 'This task was deleted elsewhere while this box was open. Nothing was saved.' && !(await T(LIB)), c1 + ' :: ' + s1);
        await quiet();
        // A task that changes so that its card would offer something else AND leaves the list (Today: it now repeats from
        // tomorrow): the message does not send him to a circle that is no longer there.
        const PARCEL = 'Pick up the parcel', LETTER = 'Post the letter';
        await page.evaluate(cs => { for (const c of cs) window.__yk.A.addTask({ content: c, due: { date: '2026-11-10', time: null, string: '', recurring: false } }); }, [PARCEL, LETTER]);
        await page.evaluate(() => { location.hash = '#today'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(250);
        const circleOf = async c => { const k = page.locator('.chk[data-id="' + (await idOf(c)) + '"]').first(); await k.scrollIntoViewIfNeeded(); await k.click(); await page.waitForSelector('.cc'); await page.waitForTimeout(120); };   // the Today view has cards, not rows
        await circleOf(PARCEL); await outside(PARCEL, { due: { date: '2026-11-11', time: null, string: 'every day', recurring: true } }); await page.waitForTimeout(350);
        c1 = await page.locator('.cc').count(); s1 = await said(); const left2 = await page.locator('.chk[data-id="' + (await idOf(PARCEL)) + '"]').count();
        check('a task that changes under its card and leaves the list: the message says so without "tap its circle again"', c1 === 0 && left2 === 0 && s1 === 'This task changed while its card was open. Nothing was saved.' && !(await T(PARCEL)).checked, c1 + ' :: ' + left2 + ' :: ' + s1);
        await quiet();
        await circleOf(LETTER); await outside(LETTER, { due: { date: '2026-11-10', time: null, string: 'every day', recurring: true } }); await page.waitForTimeout(350);
        c1 = await page.locator('.cc').count(); s1 = await said(); const left3 = await page.locator('.chk[data-id="' + (await idOf(LETTER)) + '"]').count();
        check('a task that changes under its card and stays in the list: the message says to tap its circle again', c1 === 0 && left3 === 1 && s1 === 'This task changed while its card was open. Nothing was saved: tap its circle again.', c1 + ' :: ' + left3 + ' :: ' + s1);
        await quiet(); await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
        // His own "Done" is saved after the row has faded (240 ms). In that moment no card opens on a task that this close
        // is about to change: its sub-tasks (they close with it) and the task above it (its card would be out of date).
        // So no card closes under his finger with "changed elsewhere" after his own choice. Another task's card opens as ever.
        const PIC = 'Plan the picnic', BREAD = 'Buy the bread', CUPS = 'Bring the cups';
        await page.evaluate(([p, a, b]) => { const k = window.__yk, id = k.A.addTask({ content: p }); k.A.addTask({ content: a, parentId: id }); k.A.addTask({ content: b, parentId: id }); }, [PIC, BREAD, CUPS]); await page.waitForTimeout(200);
        // taps "Done" on the open card and, 60 ms later (the row is fading), the circle of another task; says whether a card opened for it
        const during = other => page.evaluate(o => new Promise(res => { document.querySelector('.cc > .mi').click();
          setTimeout(() => { const c = document.querySelector('.task .chk[data-id="' + o + '"]'); if (c) c.click(); setTimeout(() => res({ circle: !!c, card: document.querySelectorAll('.cc').length }), 90); }, 60); }), other);
        await circle(BREAD); const d1 = await during(await idOf(PIC)); await page.waitForTimeout(600); const m1 = await said(); await quiet();
        await circle(PIC); const n1 = (await page.locator('.cc-note > div').allInnerTexts()).join(' / '); const d2 = await during(await idOf(CUPS)); await page.waitForTimeout(600); const m2 = await said(), fam = [await T(PIC), await T(BREAD), await T(CUPS)].map(x => x.checked && x.closedAs + '/' + x.closedBy).join(' | ');
        check('while his own "Done" is on its way, no card opens on the task above it or on a sub-task it takes along, and no "changed elsewhere" message follows',
          d1.circle && d1.card === 0 && m1 === '1 task completed Undo' && n1 === 'Also closes its 1 open sub-task.' && d2.circle && d2.card === 0 && m2 === '2 tasks completed Undo' && fam === 'done/you | done/you | done/you', JSON.stringify([d1, m1, n1, d2, m2, fam]));
        await quiet();
        await circle(W); const d3 = await during(await idOf(BANK)); const head3 = d3.card ? await page.locator('.cc .cc-t').innerText() : ''; await page.keyboard.press('Escape'); await page.waitForTimeout(600); const m3 = await said();
        check('another task\'s card opens as ever while a row fades', d3.circle && d3.card === 1 && head3 === BANK && m3 === '1 task completed Undo' && (await T(W)).checked && !(await T(BANK)).checked, JSON.stringify([d3, head3, m3]));
        await page.evaluate(i => window.__yk.A.reopenTask(i), await idOf(W)); await page.waitForTimeout(150); await quiet();
        await page.locator('.task', { hasText: W }).first().locator('.chk').click(); await page.waitForTimeout(250); const again = await page.locator('.cc').count(); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
        check('when the fade is over, the same task takes a card again', again === 1, String(again));
        await circle(W); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(700); s1 = await said(); t = await T(W);
        await quiet(); await page.evaluate(() => { location.hash = '#completed'; }); await page.waitForSelector('.closed-f'); await page.waitForTimeout(200);
        await circle(W); await page.locator('.cc > .mi', { hasText: 'Reopen' }).click(); await page.waitForTimeout(500); const s2 = await said(), t2 = await T(W);
        check('his own choice on the card ("Done", then "Reopen" in Closed) brings no such message', t.checked && s1 === '1 task completed Undo' && !t2.checked && !/while its card was open/.test(s2) && s2 !== '', s1 + ' :: ' + s2);
        await quiet(); await page.evaluate(() => { location.hash = '#inbox'; }); await page.waitForSelector('.vh h1'); await page.waitForTimeout(200);
        // (d) A click on the first line in the very moment in which the card has drawn the changed task (before it closes)
        await circle(BANK); const bid = await idOf(BANK);
        const clicked = await page.evaluate(id => new Promise(res => {
          const mo = new MutationObserver(() => { const note = document.querySelector('.cc-note'), b = document.querySelector('.cc > .mi'); if (note && b) { mo.disconnect(); b.click(); res(true); } });
          mo.observe(document.body, { childList: true, subtree: true }); setTimeout(() => { mo.disconnect(); res(false); }, 2500);
          window.__YK_DB__.doc('tasks/outside5').set({ content: 'Outside sub-task five', parentId: id, projectId: 'inbox', checked: false, order: 1, priority: 4, labels: [], log: {} }); }), bid);
        await page.waitForTimeout(700); t = await T(BANK); const kid = await T('Outside sub-task five'); s1 = await said();
        check('a click on the card\'s first line in the very moment it has drawn the changed task saves nothing and says so', clicked && !t.checked && !!kid && !kid.checked && s1 === 'This task changed while its card was open. Nothing was saved: tap its circle again.', clicked + ' :: ' + JSON.stringify([t.checked, kid && kid.checked]) + ' :: ' + s1);
        // (e) The same in the search results. There the page gives the first result's circle to the next result when the
        // first one leaves: the circle that opened the card is still in the page, but it is another task's circle now.
        await quiet();
        const JAM = ['Order the quince jam', 'Taste the quince jam', 'Label the quince jam'];
        await page.evaluate(cs => { for (const c of cs) window.__yk.A.addTask({ content: c }); }, JAM); await page.waitForTimeout(150);
        await page.evaluate(() => window.__yk.UI.search()); await page.waitForSelector('#search-in'); await page.locator('#search-in').fill('quince'); await page.waitForTimeout(250);
        const found = async i => { await page.locator('.find .chk[data-id="' + i + '"]').click(); await page.waitForSelector('.cc'); await page.waitForTimeout(120); };
        const j0 = await idOf(JAM[0]), j1 = await idOf(JAM[1]);
        await found(j0); await outside(JAM[0], { content: 'Order the plum jam', due: { date: '2026-11-11', time: null, string: 'every day', recurring: true } }); await page.waitForTimeout(350);
        c1 = await page.locator('.cc').count(); s1 = await said(); const left4 = await page.locator('.find .chk[data-id="' + j0 + '"]').count(), rest4 = await page.locator('.find .chk').count();
        check('search: a task that changes under its card and leaves the results: the message does not send him to the circle (the spot holds the next result\'s circle now)',
          c1 === 0 && left4 === 0 && rest4 === 2 && s1 === 'This task changed while its card was open. Nothing was saved.', [c1, left4, rest4, s1].join(' :: '));
        await quiet();
        await found(j1); await outside(JAM[1], { due: { date: '2026-11-11', time: null, string: 'every day', recurring: true } }); await page.waitForTimeout(350);
        c1 = await page.locator('.cc').count(); s1 = await said(); const left5 = await page.locator('.find .chk[data-id="' + j1 + '"]').count();
        check('search: a task that changes under its card and stays in the results: the message says to tap its circle again', c1 === 0 && left5 === 1 && s1 === 'This task changed while its card was open. Nothing was saved: tap its circle again.', [c1, left5, s1].join(' :: '));
        await page.locator('.find button[aria-label="Close search"]').click(); await page.waitForSelector('.find', { state: 'detached' }); await quiet();
        // (f) A save that throws after the fade (none ever has, but a row must not stay dead if one does): the row is not
        // left faded, and its circle takes a card again.
        const SWEEP = 'Sweep the balcony'; await page.evaluate(c => window.__yk.A.addTask({ content: c }), SWEEP); await page.waitForTimeout(150);
        await page.evaluate(() => { const A = window.__yk.A, real = A.closeTask; A.closeTask = function () { A.closeTask = real; throw new Error('made-up failure of the save'); }; });
        await circle(SWEEP); await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(700);
        const threw = errs.some(x => /made-up failure of the save/.test(x)); for (let i = errs.length - 1; i >= 0; i--) if (/made-up failure of the save/.test(errs[i])) errs.splice(i, 1);
        const row5 = page.locator('.task', { hasText: SWEEP }).first(), faded = await row5.evaluate(n => n.classList.contains('going')), open5 = !(await T(SWEEP)).checked;
        await row5.locator('.chk').click(); await page.waitForTimeout(250); const card5 = await page.locator('.cc').count();
        if (card5) { await page.locator('.cc > .mi').first().click(); await page.waitForTimeout(700); }
        check('a save that throws after the fade does not leave the row dead: it is not faded, and its circle takes a card again', threw && !faded && open5 && card5 === 1 && (await T(SWEEP)).checked, JSON.stringify([threw, faded, open5, card5]));
        await quiet();
        check('no page errors (card and a change from elsewhere)', errs.length === 0, errs.slice(0, 6).join('\n     ')); await ctx.close();
      }
    }
  }
  await browser.close();
  console.log(state.failed ? state.failed + ' check(s) FAILED' : 'all checks passed');
  process.exit(state.failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });

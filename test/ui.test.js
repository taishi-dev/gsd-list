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
    check('the card of a closed parent says that its sub-tasks reopen with it', !!cd && cd.rows === 'Reopen|Change to done|Change the reason…' && cd.note === 'Also reopens the 2 sub-tasks closed with it.' && cd.under, JSON.stringify(cd));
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
  await browser.close();
  console.log(state.failed ? state.failed + ' check(s) FAILED' : 'all checks passed');
  process.exit(state.failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });

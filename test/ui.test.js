// Runs the built page against an in-memory database seeded with the real import data.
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
    await first.locator('.chk').click(); await page.waitForTimeout(450);
    check('complete marks checked', await page.evaluate(t => [...window.__col('tasks').values()].some(v => v.content === t && v.checked), ft));
    await page.locator('.toast button', { hasText: 'Undo' }).click(); await page.waitForTimeout(150);
    check('undo restores', await page.evaluate(t => [...window.__col('tasks').values()].some(v => v.content === t && !v.checked), ft));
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
  await browser.close();
  console.log(state.failed ? state.failed + ' check(s) FAILED' : 'all checks passed');
  process.exit(state.failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(2); });

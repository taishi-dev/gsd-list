// Matrix view: the 4-block picture (phone and desktop) and the list that sits beside it.
const { chromium, open, shot, nav, check, state, PAGE } = require('./harness');
const box = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }, sel);

(async () => {
  const browser = await chromium.launch();
  for (const dev of [
    { name: 'phone', opts: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'phone-dark', opts: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: 'dark' } },
    { name: 'small-phone', opts: { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', opts: { viewport: { width: 1440, height: 900 } } },
    { name: 'desktop-dark', opts: { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' } },
  ]) {
    const { ctx, page, errs } = await open(browser, dev.opts), phone = dev.name.includes('phone');
    await page.goto(PAGE + '#matrix'); await page.waitForSelector('.mx-bar h1'); await page.waitForTimeout(250);
    await shot(page, 'mx-' + dev.name + '-blocks');
    check(dev.name + ': opens in 4 blocks', (await page.locator('.bx .mq').count()) === 4 && (await page.locator('.seg button.on').innerText()).includes('4 blocks'));
    // Layout of the picture: Decide top-left, Do top-right, Later bottom-left, Delegate bottom-right
    const q1 = await box(page, '.bx .mq.q1'), q2 = await box(page, '.bx .mq.q2'), q3 = await box(page, '.bx .mq.q3'), q4 = await box(page, '.bx .mq.q4');
    check(dev.name + ': picture layout', q2.x < q1.x && q2.y === q1.y && q4.x < q3.x && q4.y === q3.y && q2.y < q4.y && q2.x === q4.x && q1.x === q3.x, JSON.stringify({ q1, q2, q3, q4 }));
    check(dev.name + ': blocks are equal', Math.abs(q1.w - q2.w) <= 1 && Math.abs(q1.h - q3.h) <= 1 && q1.w > 150 && q1.h > 150, q1.w + 'x' + q1.h);
    const caps = await page.evaluate(() => [...document.querySelectorAll('.bx .mq')].map(q => q.querySelector('.cap .nm').textContent + ' / ' + q.querySelector('.cap .ds').textContent + ' / ' + q.querySelector('.n').textContent));
    check(dev.name + ': captions', caps[0].startsWith('Decide when you will do it / important, but not urgent') && caps[1].startsWith('Do it immediately / urgent and important') && caps[2].startsWith('Do it later / not important, not urgent') && caps[3].startsWith('Delegate to somebody else / urgent, but not important'), caps.join(' | '));
    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vs: document.querySelector('.view').scrollHeight, vc: document.querySelector('.view').clientHeight, vw: document.querySelector('.view').scrollWidth, vcw: document.querySelector('.view').clientWidth }));
    check(dev.name + ': no sideways scroll', ov.sw <= ov.cw && ov.vw <= ov.vcw, JSON.stringify(ov));
    if (dev.name !== 'small-phone') check(dev.name + ': fits the screen without page scroll', ov.vs <= ov.vc + 1, JSON.stringify(ov));
    const axes = await page.evaluate(() => [...document.querySelectorAll('.bx-y span, .bx-x span')].map(e => e.textContent).join(','));
    check(dev.name + ': axes', axes === 'Important,Urgent', axes);
    if (phone) {
      const vis = await page.evaluate(() => ({ chk: [...document.querySelectorAll('.bx .mt .chk')].filter(e => e.offsetParent).length, rows: document.querySelectorAll('.bx .mt').length, tabs: document.querySelector('.tabs').getBoundingClientRect().top, grid: document.querySelector('.bx').getBoundingClientRect().bottom }));
      check(dev.name + ': compact rows, grid ends above the tab bar', vis.chk === 0 && vis.rows > 20 && vis.grid <= vis.tabs + 1, JSON.stringify(vis));
      // tap a block header: it enlarges; tap again: back to four
      await page.locator('.bx .mq.q1 .mq-h').tap(); await page.waitForSelector('.mx.one .mq.q1'); await page.waitForTimeout(150);
      await shot(page, 'mx-' + dev.name + '-enlarged');
      check(dev.name + ': enlarged block has full rows', (await page.locator('.mx.one .mt .chk').first().isVisible()) && (await page.locator('.bx').count()) === 0);
      await page.locator('.mx.one .mq-h').tap(); await page.waitForSelector('.bx'); await page.waitForTimeout(100);
      // tap a task in a block: opens the task
      const title = await page.locator('.bx .mq.q1 .mt .t-content').first().innerText();
      await page.locator('.bx .mq.q1 .mt').first().tap(); await page.waitForSelector('.detail'); await page.waitForTimeout(150);
      check(dev.name + ': tapping a task opens it', (await page.locator('.dt-title').innerText()).trim() === title.trim(), title.slice(0, 40));
      await page.locator('.detail [aria-label="Close"]').tap(); await page.waitForTimeout(150);
    } else {
      // drag from "Do it later" to "Do it immediately"
      const src = page.locator('.bx .mq.q4 .mt').first(), title = await src.locator('.t-content').innerText();
      await src.dragTo(page.locator('.bx .mq.q1 .mq-h')); await page.waitForTimeout(200);
      const moved = await page.evaluate(t => { const x = [...window.__col('tasks').values()].find(v => v.content === t); return x && x.eis; }, title);
      check(dev.name + ': drag between blocks', !!moved && moved.by === 'user' && moved.important === true && moved.urgent !== 'no', JSON.stringify(moved));
      await page.locator('.bx .mq.q2 .ibtn.zm').click(); await page.waitForSelector('.mx.one .mq.q2'); await page.waitForTimeout(100);
      await shot(page, 'mx-' + dev.name + '-enlarged');
      await page.locator('.mx.one .ibtn.zm').click(); await page.waitForSelector('.bx');
    }
    // the list stays available, and the choice is remembered
    await page.locator('.seg button', { hasText: 'List' }).click(); await page.waitForSelector('.mx.list'); await page.waitForTimeout(150);
    await shot(page, 'mx-' + dev.name + '-list');
    const names = await page.evaluate(() => [...document.querySelectorAll('.mx.list .mq')].map(q => q.querySelector('.nm').textContent + ':' + q.querySelector('.n').textContent));
    check(dev.name + ': list keeps Do it, Schedule it, Delegate it, Delete it', names.length === 4 && names[0].startsWith('Do it:') && names[1].startsWith('Schedule it:') && names[2].startsWith('Delegate it:') && names[3].startsWith('Delete it:'), names.join(', '));
    await page.locator('.mx.list .mq.q4 .mq-h').click(); await page.waitForTimeout(100);
    check(dev.name + ': list sections fold', (await page.locator('.mx.list .mq.q4.shut').count()) === 1);
    await page.locator('.mx.list .mq.q4 .mq-h').click();
    await page.reload(); await page.waitForSelector('.mx-bar h1'); await page.waitForTimeout(200);
    check(dev.name + ': layout choice is remembered', (await page.locator('.mx.list').count()) === 1);
    await page.locator('.seg button', { hasText: '4 blocks' }).click(); await page.waitForSelector('.bx');
    check(dev.name + ': no page errors', errs.length === 0, errs.slice(0, 5).join('\n     '));
    await ctx.close();
  }
  // The urgency rule he chose (Nov 22): overdue, today and tomorrow are urgent; later dates wait; a start date set by Claude pulls a big task in early
  {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1360, height: 860 } });
    await page.goto(PAGE + '#matrix'); await page.waitForSelector('.bx .mq');
    const r = await page.evaluate(() => {
      const y = window.__yk, today = '2026-11-10', add = n => { const d = new Date(2026, 10, 10 + n, 12); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      y.S.settings = { ...y.S.settings, urgentDays: 1 };
      const imp = { important: true, urgent: 'auto', cat: 'career', by: 'claude' }, due = n => ({ date: add(n), time: null, string: '', recurring: false });
      const q = t => { const e = y.eisOf(t, today); return e.q + '/' + e.tier + (e.start ? '/start' : ''); };
      return {
        overdue: q({ eis: imp, due: due(-3) }), today: q({ eis: imp, due: due(0) }), tomorrow: q({ eis: imp, due: due(1) }),
        in3: q({ eis: imp, due: due(3) }), in7: q({ eis: imp, due: due(7) }), deadlineTomorrow: q({ eis: imp, deadline: add(1) }),
        ruleYes: q({ eis: { ...imp, urgent: 'yes' }, due: due(20) }), startReached: q({ eis: imp, due: due(10), startBy: add(-1) }),
        startLater: q({ eis: imp, due: due(10), startBy: add(2) }), notImportantIn3: q({ eis: { ...imp, important: false }, due: due(3) }),
      };
    });
    check('urgency rule: overdue, today and tomorrow are "Do it immediately"', r.overdue === '1/0' && r.today === '1/0' && r.tomorrow === '1/2' && r.deadlineTomorrow === '1/2', JSON.stringify(r));
    check('urgency rule: important tasks due later wait in "Decide when"', r.in3 === '2/3' && r.in7 === '2/3' && r.notImportantIn3 === '4/3', JSON.stringify(r));
    check('urgency rule: rule-urgent tasks stay, start dates pull big tasks in', r.ruleYes === '1/1' && r.startReached === '1/2/start' && r.startLater === '2/3', JSON.stringify(r));
    const m = await page.evaluate(() => {
      const y = window.__yk, today = '2026-11-10', add = n => { const d = new Date(2026, 10, 10 + n, 12); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const imp = { important: true, urgent: 'auto', cat: 'career', by: 'claude' }, due = (n, str) => ({ date: add(n), time: null, string: str || '', recurring: !!str });
      const P = t => window.__yk_place(t, today), E = t => { const e = y.eisOf(t, today); return e.q + (e.rule ? '/' + e.rule : ''); };
      return {
        noDate: P({ content: 'Question about OPT', eis: imp }), noDateUrgent: P({ content: 'Ask my father', eis: { ...imp, urgent: 'yes' } }),
        in10: P({ content: 'x', eis: imp, due: due(10) }), in20: P({ content: 'x', eis: imp, due: due(20) }), overdue: P({ content: 'x', eis: imp, due: due(-40) }),
        buyFar: P({ content: 'Buy a new charger', due: due(200) }), buyFarQ: E({ content: 'Buy a new charger', due: due(200) }), bookFar: P({ content: 'Book flight to Boston', due: due(90) }),
        bday6: P({ content: 'ママの誕生日', due: due(6, '毎年4月10日') }), bday8: P({ content: 'ママの誕生日', due: due(8, '毎年4月10日') }),
        habit: P({ content: 'Shadowing drill', due: due(0, 'every day') }), habitQ: E({ content: 'Shadowing drill', eis: imp, due: due(0, 'every day') }),
        habitFuture: P({ content: 'Shadowing drill', due: due(170, 'every day') }), startBy: P({ content: 'x', eis: imp, due: due(40), startBy: add(-1) }),
        userPlaced: E({ content: 'Buy a new charger', eis: { important: false, urgent: 'no', cat: 'other', by: 'user' }, due: due(3) }),
      };
    });
    check('matrix membership: undated tasks stay out, even rule-urgent ones', m.noDate === 'nodate' && m.noDateUrgent === 'nodate', JSON.stringify(m));
    check('matrix membership: 14-day window, overdue always in', m.in10 === 'in' && m.in20 === 'later' && m.overdue === 'in', JSON.stringify(m));
    check('matrix membership: purchases always in, urgent and important', m.buyFar === 'in' && m.buyFarQ === '1/buy' && m.bookFar === 'in', JSON.stringify(m));
    check('matrix membership: yearly reminders from 7 days before', m.bday6 === 'in' && m.bday8 === 'later', JSON.stringify(m));
    check('matrix membership: habits in "Do it later", not before they start', m.habit === 'in' && m.habitQ === '4/habit' && m.habitFuture === 'later', JSON.stringify(m));
    check('matrix membership: start date pulls in, hand placement wins', m.startBy === 'in' && m.userPlaced === '4', JSON.stringify(m));
    const line = await page.locator('.mx-hidden').innerText().catch(() => '');
    check('matrix shows how many tasks are not shown, and can show them', /not shown/.test(line), line);
    const before = await page.locator('.bx .mt').count();
    await page.locator('.mx-hidden button').click(); await page.waitForTimeout(200);
    const after = await page.locator('.bx .mt').count();
    await page.locator('.mx-hidden button').click(); await page.waitForTimeout(200);
    check('"Show them" brings the hidden tasks in, "Hide them" takes them out again', after > before && (await page.locator('.bx .mt').count()) === before, before + ' -> ' + after);
    check('urgency rule: no page errors', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(state.failed ? state.failed + ' check(s) FAILED' : 'all checks passed');
  process.exit(state.failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e.message.split('\n').slice(0, 8).join('\n')); process.exit(2); });

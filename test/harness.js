// Shared test harness: opens the built page against an in-memory database filled with the made-up list from seed.js.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { buildSeed } = require('./seed');
// Screenshots and other test output. Set GSD_TEST_OUT to put them somewhere else.
const SP = process.env.GSD_TEST_OUT || path.join(__dirname, '..', '.test-out');
const SHOTS = path.join(SP, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const seed = JSON.stringify(buildSeed({ today: '2026-11-10', ownerOnly: true }));
const lib = fs.readFileSync(path.join(__dirname, '../web/lib/preact-htm.js'), 'utf8');
const PAGE = 'file://' + path.join(__dirname, '../dist/preview.html');

const mock = `(() => {
  window.__YK_NOW__ = '2026-11-10T18:30:00+09:00';
  const seed = ${seed}, cols = {}, ls = {};
  const col = n => cols[n] || (cols[n] = new Map(Object.entries(seed[n] || {})));
  const fire = n => (ls[n] || []).forEach(f => f());
  const snap = (id, d) => ({ id, exists: d !== undefined, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } });
  const merge = (a, b) => { const o = { ...a }; for (const k in b) { const v = b[k]; o[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? merge(a[k], v) : v; } return o; };
  const clone = d => JSON.parse(JSON.stringify(d));
  window.__writes = [];
  const doc = (c, id) => ({ id, path: c + '/' + id,
    get: async () => snap(id, col(c).get(id)),
    set: async d => { window.__writes.push(['set', c, id]); col(c).set(id, clone(d)); fire(c); },
    update: async d => { window.__writes.push(['update', c, id, Object.keys(d)]); if (!col(c).has(id)) throw { code: 'invalid_argument', message: 'missing ' + c + '/' + id }; col(c).set(id, merge(col(c).get(id), clone(d))); fire(c); },
    delete: async () => { window.__writes.push(['delete', c, id]); col(c).delete(id); fire(c); },
    onSnapshot: next => { const f = () => next(snap(id, col(c).get(id))); (ls[c] = ls[c] || []).push(f); setTimeout(f, 20); return () => {}; } });
  window.__YK_DB__ = { doc: p => { const [c, i] = p.split('/'); return doc(c, i); },
    collection: c => ({ path: c, doc: id => doc(c, id || 'n' + Math.random().toString(36).slice(2, 12)),
      onSnapshot: next => { const f = () => next({ docs: [...col(c)].map(([id, d]) => snap(id, d)), metadata: { fromCache: false } }); (ls[c] = ls[c] || []).push(f); setTimeout(f, 20); return () => {}; } }) };
  window.__col = col;
  const sample = async () => ({ text: 'ok', truncated: false });
  sample.json = async prompt => { window.__sampled = (window.__sampled || 0) + 1; const rows = JSON.parse(prompt.slice(prompt.lastIndexOf('TASKS') + 6)); return rows.map(r => ({ id: r.id, important: true, urgent: 'auto', cat: 'career', reason: 'Mock answer' })); };
  window.__YK_CAPS__ = { sample };
})();`;

async function open(browser, opts) {
  const ctx = await browser.newContext({ timezoneId: 'Asia/Tokyo', locale: 'en-US', deviceScaleFactor: 1, ...opts });
  await ctx.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'application/javascript', body: lib }));
  await ctx.addInitScript(mock);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  return { ctx, page, errs };
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const nav = async (page, hash, sel) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForSelector(sel || '.vh h1, .mx-bar h1'); await page.waitForTimeout(120); };
const state = { failed: 0 };
// Prints one line per check. The detail is shown when the check fails, or when it is short enough to read at a glance.
const check = (label, ok, extra) => { if (!ok) state.failed++; extra = extra == null ? '' : String(extra); console.log((ok ? 'ok   ' : 'FAIL ') + label + (extra && (!ok || extra.length <= 140) ? '  ' + extra : '')); };


module.exports = { chromium, open, shot, nav, check, state, PAGE, SHOTS, SP, mock, lib };

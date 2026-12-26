/* ===== Natural-language dates and recurrence (self-contained; also loaded by the Node tests) ===== */
const DateNL = (() => {
  const pad = n => String(n).padStart(2, '0');
  const mk = (y, m, d) => new Date(y, m - 1, d, 12);
  const fmt = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const un = s => { const a = s.split('-').map(Number); return mk(a[0], a[1], a[2]); };
  const add = (s, n) => { const d = un(s); d.setDate(d.getDate() + n); return fmt(d); };
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const valid = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);

  const WD = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
  const MO = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
  const JWD = { '日': 0, '月': 1, '火': 2, '水': 3, '木': 4, '金': 5, '土': 6 };
  const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const ORD = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, last: -1 };
  const POD = { morning: '09:00', afternoon: '12:00', evening: '19:00', night: '22:00' };
  const wdS = 'sunday|sun|monday|mon|tuesday|tues|tue|wednesday|weds|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat';
  const moS = 'january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec';
  const numS = '\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
  const ordS = 'first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last';
  const B = '(?![a-z0-9])';                       // right boundary for latin tokens
  const rx = src => new RegExp(src, 'iy');
  const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
  const num = w => /^\d+$/.test(w) ? parseInt(w, 10) : (NUMW[w.toLowerCase()] || 1);
  const isAN = c => !!c && /[a-z0-9]/i.test(c);

  /* ---- time ---- */
  const T12 = rx('(?:at\\s+|@\\s*)?(\\d{1,2})(?:[:.]([0-5]\\d))?\\s*(a\\.?m\\.?|p\\.?m\\.?)' + B);
  const T24 = rx('(?:at\\s+|@\\s*)?([01]?\\d|2[0-3]):([0-5]\\d)(?![\\d:])');
  const TAT = rx('at\\s+(\\d{1,2})(?![\\d:.]|\\s*(?:a\\.?m|p\\.?m))' + B);
  const TNOON = rx('(?:at\\s+)?(noon|midnight)' + B);
  const TJP = rx('(午前|午後)?\\s*(\\d{1,2})時(?:(半)|([0-5]?\\d)分)?');
  const TPOD = rx('(?:in the\\s+|this\\s+)?(morning|afternoon|evening|night)' + B);
  const TPOD2 = rx('(?:in the|this)\\s+(morning|afternoon|evening|night)' + B);
  function pTime(s, i, bare) {
    let m;
    if ((m = at(T12, s, i))) {
      let h = +m[1]; const mi = m[2] ? +m[2] : 0; if (h < 1 || h > 12) return null;
      const pm = /p/i.test(m[3]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
      return { end: T12.lastIndex, time: pad(h) + ':' + pad(mi) };
    }
    if ((m = at(T24, s, i))) return { end: T24.lastIndex, time: pad(+m[1]) + ':' + m[2] };
    if (bare && (m = at(TAT, s, i))) { let h = +m[1]; if (h > 23) return null; if (h >= 1 && h <= 6) h += 12; return { end: TAT.lastIndex, time: pad(h) + ':00' }; }
    if ((m = at(TNOON, s, i))) return { end: TNOON.lastIndex, time: m[1].toLowerCase() === 'noon' ? '12:00' : '00:00' };
    if ((m = at(TJP, s, i))) {
      let h = +m[2]; if (h > 24) return null; const mi = m[3] ? 30 : (m[4] ? +m[4] : 0);
      if (m[1] === '午後' && h < 12) h += 12; if (m[1] === '午前' && h === 12) h = 0; if (h === 24) h = 0;
      return { end: TJP.lastIndex, time: pad(h) + ':' + pad(mi) };
    }
    return null;
  }

  /* ---- single dates ---- */
  function nextMD(mo, d, today, o) {
    const t = un(today); let y = t.getFullYear();
    if (!valid(y, mo, Math.min(d, 28)) || d < 1 || d > 31) return null;
    for (let k = 0; k < 8; k++, y++) { if (valid(y, mo, d)) { const c = fmt(mk(y, mo, d)); if (c >= today) return c; } }
    return null;
  }
  function nextDom(d, today) {
    if (d < 1 || d > 31) return null; const t = un(today); let y = t.getFullYear(), mo = t.getMonth() + 1;
    for (let k = 0; k < 14; k++) { if (valid(y, mo, d)) { const c = fmt(mk(y, mo, d)); if (c >= today) return c; } mo++; if (mo > 12) { mo = 1; y++; } }
    return null;
  }
  function wdDate(wd, mod, today) {
    const cur = un(today).getDay();
    if (mod === 'next') { const toMon = ((8 - cur) % 7) || 7; return add(today, toMon + ((wd + 6) % 7)); }
    let delta = (wd - cur + 7) % 7; if (delta === 0) delta = 7;
    return add(today, delta);
  }
  function addMonths(s, n) { const d = un(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, dim(d.getFullYear(), d.getMonth() + 1))); return fmt(d); }
  function yr(y) { y = +y; return y < 100 ? 2000 + y : y; }

  const D = [
    [rx('(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})(?!\\d)'), m => valid(+m[1], +m[2], +m[3]) ? fmt(mk(+m[1], +m[2], +m[3])) : null],
    [rx('(\\d{4})年\\s*(\\d{1,2})月\\s*(\\d{1,2})日'), m => valid(+m[1], +m[2], +m[3]) ? fmt(mk(+m[1], +m[2], +m[3])) : null],
    [rx('(\\d{1,2})月\\s*(\\d{1,2})日'), (m, o) => nextMD(+m[1], +m[2], o.today)],
    [rx('(\\d{1,3})\\s*日後'), (m, o) => add(o.today, +m[1])],
    [rx('(\\d{1,3})\\s*週間後'), (m, o) => add(o.today, 7 * +m[1])],
    [rx('(\\d{1,2})\\s*(?:ヶ|か|カ|ケ|ヵ)月後'), (m, o) => addMonths(o.today, +m[1])],
    [rx('(\\d{1,2})日(?![間後前目本々])'), (m, o) => nextDom(+m[1], o.today)],
    [rx('明後日|あさって'), (m, o) => add(o.today, 2)],
    [rx('今日|本日|きょう'), (m, o) => o.today],
    [rx('明日|あした'), (m, o) => add(o.today, 1)],
    [rx('昨日'), (m, o) => add(o.today, -1)],
    [rx('来週末'), (m, o) => add(wdDate(6, 'this0', o.today), 7)],
    [rx('今週末|週末'), (m, o) => { const c = un(o.today).getDay(); return add(o.today, (6 - c + 7) % 7); }],
    [rx('再来週'), (m, o) => add(wdDate(1, 'next', o.today), 7)],
    [rx('来週\\s*の?([月火水木金土日])曜?日?'), (m, o) => wdDate(JWD[m[1]], 'next', o.today)],
    [rx('来週'), (m, o) => wdDate(1, 'next', o.today)],
    [rx('来月'), (m, o) => { const t = un(o.today); return fmt(mk(t.getFullYear(), t.getMonth() + 2, 1)); }],
    [rx('来年'), (m, o) => (un(o.today).getFullYear() + 1) + '-01-01'],
    [rx('(?:今週\\s*の?)?([月火水木金土日])曜日?'), (m, o) => wdDate(JWD[m[1]], '', o.today)],
    [rx('(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])'), (m, o) => {
      let a = +m[1], b = +m[2], mo, d;
      if (a > 12 && b <= 12) { d = a; mo = b; } else if (b > 12 && a <= 12) { mo = a; d = b; } else if (o.dmy) { d = a; mo = b; } else { mo = a; d = b; }
      if (m[3]) return valid(yr(m[3]), mo, d) ? fmt(mk(yr(m[3]), mo, d)) : null;
      return nextMD(mo, d, o.today);
    }],
    [rx('(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})(?!\\d)'), m => valid(+m[3], +m[2], +m[1]) ? fmt(mk(+m[3], +m[2], +m[1])) : null],
    [rx('(' + moS + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])(?:,?\\s+(\\d{4})(?![\\d:]))?' + B), (m, o) => {
      const mo = MO[m[1].toLowerCase()], d = +m[2];
      if (m[3]) return valid(+m[3], mo, d) ? fmt(mk(+m[3], mo, d)) : null;
      return nextMD(mo, d, o.today);
    }],
    [rx('(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(' + moS + ')\\.?' + B + '(?:,?\\s+(\\d{4})(?![\\d:]))?'), (m, o) => {
      const mo = MO[m[2].toLowerCase()], d = +m[1];
      if (m[3]) return valid(+m[3], mo, d) ? fmt(mk(+m[3], mo, d)) : null;
      return nextMD(mo, d, o.today);
    }],
    [rx('day after tomorrow' + B), (m, o) => add(o.today, 2)],
    [rx('(?:today|tod)' + B), (m, o) => o.today],
    [rx('(?:tomorrow|tmrw|tmr|tom)' + B), (m, o) => add(o.today, 1)],
    [rx('yesterday' + B), (m, o) => add(o.today, -1)],
    [rx('next week' + B), (m, o) => wdDate(1, 'next', o.today)],
    [rx('next month' + B), (m, o) => { const t = un(o.today); return fmt(mk(t.getFullYear(), t.getMonth() + 2, 1)); }],
    [rx('next year' + B), (m, o) => (un(o.today).getFullYear() + 1) + '-01-01'],
    [rx('next weekend' + B), (m, o) => { const c = un(o.today).getDay(); return add(o.today, ((6 - c + 7) % 7) + 7); }],
    [rx('(?:this\\s+)?weekend' + B), (m, o) => { const c = un(o.today).getDay(); return add(o.today, (6 - c + 7) % 7); }],
    [rx('(?:end of (?:the\\s+)?month|eom)' + B), (m, o) => { const t = un(o.today); return fmt(mk(t.getFullYear(), t.getMonth() + 1, dim(t.getFullYear(), t.getMonth() + 1))); }],
    [rx('in\\s+(' + numS + ')\\s+(day|week|month|year)s?' + B), (m, o) => {
      const n = num(m[1]), u = m[2].toLowerCase();
      if (u === 'day') return add(o.today, n); if (u === 'week') return add(o.today, 7 * n);
      if (u === 'month') return addMonths(o.today, n); return addMonths(o.today, 12 * n);
    }],
    [rx('\\+(\\d{1,3})\\s*(d|w|days?|weeks?)' + B), (m, o) => add(o.today, +m[1] * (/^w/i.test(m[2]) ? 7 : 1))],
    [rx('(?:(next|this|coming|on)\\s+)?(' + wdS + ')' + B), (m, o) => wdDate(WD[m[2].toLowerCase()], (m[1] || '').toLowerCase() === 'next' ? 'next' : '', o.today)],
    [rx('on\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)' + B), (m, o) => nextDom(+m[1], o.today)],
  ];
  const DORD = rx('(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)' + B);
  function pDate(s, i, o) {
    for (const [re, fn] of D) {
      const m = at(re, s, i);
      if (m) { const date = fn(m, o); if (date) return { end: re.lastIndex, date, wdOnly: re === D[D.length - 2][0] }; }
    }
    if (o.loose) { const m = at(DORD, s, i); if (m) { const date = nextDom(+m[1], o.today); if (date) return { end: DORD.lastIndex, date }; } }
    return null;
  }

  /* ---- recurrence ---- */
  const RPRE = rx('(every!|every|each|ev!|ev)\\s+');
  const RWORD = rx('(daily|weekly|monthly|yearly|annually)' + B);
  const RJP = [
    [rx('毎年\\s*(\\d{1,2})月\\s*(\\d{1,2})日'), m => ({ kind: 'yearday', n: 1, month: +m[1], day: +m[2] })],
    [rx('毎月\\s*(\\d{1,2})日'), m => ({ kind: 'monthday', n: 1, day: +m[1] })],
    [rx('毎月末'), () => ({ kind: 'monthday', n: 1, day: -1 })],
    [rx('毎週\\s*([月火水木金土日])曜?日?'), m => ({ kind: 'weekdays', n: 1, days: [JWD[m[1]]] })],
    [rx('隔週'), () => ({ kind: 'weeks', n: 2 })],
    [rx('毎日'), () => ({ kind: 'days', n: 1 })],
    [rx('毎朝'), () => ({ kind: 'days', n: 1, time: '09:00' })],
    [rx('毎晩'), () => ({ kind: 'days', n: 1, time: '19:00' })],
    [rx('毎週'), () => ({ kind: 'weeks', n: 1 })],
    [rx('毎月'), () => ({ kind: 'months', n: 1 })],
    [rx('毎年'), () => ({ kind: 'years', n: 1 })],
    [rx('平日'), () => ({ kind: 'weekdays', n: 1, days: [1, 2, 3, 4, 5] })],
  ];
  const U = [
    [rx('(other\\s+)?(day|week|month|year)' + B), m => ({ kind: m[2].toLowerCase() + 's', n: m[1] ? 2 : 1 })],
    [rx('(\\d{1,3})\\s*(day|week|month|year)s?' + B), m => ({ kind: m[2].toLowerCase() + 's', n: Math.max(1, +m[1]) })],
    [rx('(?:weekday|workday|work day)s?' + B), () => ({ kind: 'weekdays', n: 1, days: [1, 2, 3, 4, 5] })],
    [rx('weekends?' + B), () => ({ kind: 'weekdays', n: 1, days: [6] })],
    [rx('(morning|afternoon|evening|night)' + B), m => ({ kind: 'days', n: 1, time: POD[m[1].toLowerCase()] })],
    [rx('(' + ordS + ')\\s+(' + wdS + ')' + B), m => ({ kind: 'nthweekday', n: 1, nth: ORD[m[1].toLowerCase()], wd: WD[m[2].toLowerCase()] })],
    [rx('last\\s+day' + B), () => ({ kind: 'monthday', n: 1, day: -1 })],
    [rx('(' + moS + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?' + B), m => ({ kind: 'yearday', n: 1, month: MO[m[1].toLowerCase()], day: +m[2] })],
    [rx('(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(' + moS + ')' + B), m => ({ kind: 'yearday', n: 1, month: MO[m[2].toLowerCase()], day: +m[1] })],
    [rx('(other\\s+)?((?:' + wdS + ')' + B + '(?:\\s*(?:,|and|&)\\s*(?:' + wdS + ')' + B + ')*)'), m => {
      const days = [...new Set(m[2].toLowerCase().split(/\s*(?:,|and|&)\s*/).map(w => WD[w.trim()]).filter(x => x != null))].sort();
      return m[1] ? { kind: 'weeks', n: 2, wd: days[0] } : { kind: 'weekdays', n: 1, days };
    }],
    [rx('(\\d{1,2})(?:st|nd|rd|th)?' + B + '(?!\\s*(?:days?|weeks?|months?|years?|hours?|mins?))'), m => (+m[1] >= 1 && +m[1] <= 31) ? { kind: 'monthday', n: 1, day: +m[1] } : null],
  ];
  const TAILS = { start: rx('\\s+(?:starting(?:\\s+on)?|from)\\s+'), until: rx('\\s+(?:until|ending(?:\\s+on)?|till)\\s+'), forN: rx('\\s+for\\s+(\\d{1,3})\\s+(day|week|month|year)s?' + B), sp: rx('\\s+(?:at\\s+)?') };
  const INTERVAL = { days: 1, weeks: 1, months: 1, years: 1 };
  const MONTHLY = { months: 1, years: 1, monthday: 1, nthweekday: 1, yearday: 1 };   // rules whose own period is a month or a year

  function matches(sp, d) {
    const y = d.getFullYear(), mo = d.getMonth() + 1, dd = d.getDate(), L = dim(y, mo);
    switch (sp.kind) {
      case 'weekdays': return sp.days.includes(d.getDay());
      case 'monthday': return dd === (sp.day === -1 ? L : Math.min(sp.day, L));
      case 'nthweekday': return d.getDay() === sp.wd && (sp.nth === -1 ? dd + 7 > L : Math.ceil(dd / 7) === sp.nth);
      case 'yearday': return mo === sp.month && dd === Math.min(sp.day, L);
      case 'weeks': return sp.wd == null || d.getDay() === sp.wd;
      default: return true;
    }
  }
  function seek(sp, from, inclusive) {
    const d = un(from); if (!inclusive) d.setDate(d.getDate() + 1);
    for (let k = 0; k < 3700; k++) { if (matches(sp, d)) return fmt(d); d.setDate(d.getDate() + 1); }
    return null;
  }
  function step(sp, s) {
    if (sp.kind === 'days') return add(s, sp.n);
    if (sp.kind === 'weeks') return add(s, 7 * sp.n);
    if (sp.kind === 'months') return addMonths(s, sp.n);
    return addMonths(s, 12 * sp.n);
  }
  /** First due date for a new recurring task. */
  function first(sp, today) {
    const base = sp.start && sp.start > today ? sp.start : today;
    return seek(sp, base, true) || base;
  }
  /** Next due date after completing an occurrence; null when the series is over. */
  function next(sp, due, today) {
    let r;
    if (INTERVAL[sp.kind]) {
      if (sp.fromCompletion) r = step(sp, today);
      else { r = step(sp, due || today); let g = 0; while (r <= today && g++ < 6000) r = step(sp, r); }
    } else r = seek(sp, sp.fromCompletion ? today : (due && due > today ? due : today), false);
    if (!r || (sp.until && r > sp.until)) return null;
    return r;
  }

  function pRecur(s, i, o) {
    let sp = null, j = i, m;
    for (const [re, fn] of RJP) { if ((m = at(re, s, i))) { sp = fn(m); j = re.lastIndex; break; } }
    if (!sp && (m = at(RWORD, s, i))) {
      const w = m[1].toLowerCase(); sp = { kind: w === 'daily' ? 'days' : w === 'weekly' ? 'weeks' : w === 'monthly' ? 'months' : 'years', n: 1 }; j = RWORD.lastIndex;
    }
    if (!sp && (m = at(RPRE, s, i))) {
      const k = RPRE.lastIndex, bang = /!/.test(m[1]);
      for (const [re, fn] of U) { const mm = at(re, s, k); if (mm) { const r = fn(mm); if (r) { sp = r; j = re.lastIndex; break; } } }
      if (sp && bang) sp.fromCompletion = true;
    }
    if (!sp) return null;
    let time = sp.time || null; delete sp.time;
    const ends = [];                                 // where an end was typed: [from, to)
    let end = null;                                  // the end that was typed last: a date ({ k: where its text starts, date }) or a length ({ n, u })
    for (let guard = 0; guard < 4; guard++) {
      let mm, t, d; const j0 = j;
      if ((mm = at(TAILS.start, s, j)) && (d = pDate(s, TAILS.start.lastIndex, { ...o, loose: true }))) { sp.start = d.date; j = d.end; continue; }
      if ((mm = at(TAILS.until, s, j))) { const k = TAILS.until.lastIndex; if ((d = pDate(s, k, { ...o, loose: true }))) { end = { k, date: d.date }; j = d.end; ends.push([j0, j]); continue; } }
      if ((mm = at(TAILS.forN, s, j))) { end = { n: +mm[1], u: mm[2].toLowerCase(), from: sp.start || o.today }; j = TAILS.forN.lastIndex; ends.push([j0, j]); continue; }
      if ((mm = at(TAILS.sp, s, j))) {
        const k = TAILS.sp.lastIndex - (/at\s+$/i.test(mm[0]) ? mm[0].replace(/^\s+/, '').length : 0);
        if ((t = pTime(s, k, true))) { time = t.time; j = t.end; continue; }
      }
      break;
    }
    // The end is worked out last, from the first date of the series, whatever the order of the words ("for 5 days from
    // dec 1"). A length counts the days it names: "every day for 3 days" is three times, its end is the third day. An end
    // typed as a weekday or a day without a year that would lie before the first date is the one after it ("starting
    // monday until friday" is the Friday of that week): only while it is typed. A wording that was kept with such an end
    // (from before ends were written out as dates, or written by a session) is read as it stands: on a later day its
    // start may read as next year's, and the end must not follow it there. A kept length ("for 3 days") likewise reads as
    // it always did, counted from the start that stood before it or from the day of reading: the rules for a typed
    // length are for typing alone.
    if (end) {
      delete sp.until; const b = first(sp, sp.start || o.today);   // the first date of the series: from its start when one is given, also one that has passed
      if (end.u && o.stored) sp.until = end.u === 'day' ? add(end.from, end.n) : end.u === 'week' ? add(end.from, 7 * end.n) : end.u === 'month' ? addMonths(end.from, end.n) : addMonths(end.from, 12 * end.n);
      else if (end.u) {
        sp.until = add(end.u === 'day' ? add(b, end.n) : end.u === 'week' ? add(b, 7 * end.n) : end.u === 'month' ? addMonths(b, end.n) : addMonths(b, 12 * end.n), -1);
        // Months and years on a monthly or yearly rule count the months: the dates of such a rule do not keep the day of
        // the first one (the 31st becomes the 28th and stays there, the first Monday moves), so the first date that lies
        // in a month beyond the length ends the series, also when it comes before the same day that much later.
        const mo = (end.u === 'month' ? 1 : end.u === 'year' ? 12 : 0) * end.n, mi = x => { const d = un(x); return d.getFullYear() * 12 + d.getMonth(); };
        if (mo && mo <= 1200 && MONTHLY[sp.kind]) {
          for (let d = b, g = 0; d && g < 1300; g++) { d = INTERVAL[sp.kind] ? step(sp, d) : seek(sp, d, false); if (d && mi(d) - mi(b) >= mo) { if (add(d, -1) < sp.until) sp.until = add(d, -1); break; } }
        }
      } else { const d = !o.stored && end.date < b ? pDate(s, end.k, { ...o, today: b, loose: true }) : null; sp.until = d && d.date >= b ? d.date : end.date; }
    }
    // The wording is kept with the task and read again on every later day. An end typed in words that depend on the day
    // ("until friday", "for 3 days", "until nov 10" without a year) would move along with the days and never come: in
    // the kept wording it is written out as its date.
    let str = '', last = i;
    ends.forEach(([a, b], n) => { str += s.slice(last, a) + (n === ends.length - 1 ? ' until ' + sp.until : ''); last = b; });
    return { end: j, recur: sp, date: first(sp, o.today), time, string: (str + s.slice(last, j)).trim() };
  }

  const DUR = rx('\\s+for\\s+(\\d{1,3})\\s*(minutes?|mins?|m|hours?|hrs?|h)' + B);
  const SEP = rx('\\s*,?\\s+');
  const SEPJ = rx('\\s*の?\\s*');
  /** One due expression (date, time, recurrence, optional duration) starting exactly at i. */
  function pDue(s, i, o) {
    let r = pRecur(s, i, o), m;
    if (!r) {
      const d = pDate(s, i, o);
      if (d) {
        r = { end: d.end, date: d.date, time: null };
        if (d.wdOnly) {                                   // "Sat 11/14", "Fri, Nov 20"
          const k = (m = at(SEP, s, d.end)) ? SEP.lastIndex : -1, d2 = k > 0 ? pDate(s, k, o) : null;
          if (d2 && !d2.wdOnly) { r.date = d2.date; r.end = d2.end; }
        }
        let k = (m = at(SEP, s, r.end)) ? SEP.lastIndex : -1, t = k > 0 ? pTime(s, k, true) : null;
        if (!t && k > 0 && (m = at(TPOD, s, k))) t = { end: TPOD.lastIndex, time: POD[m[1].toLowerCase()] };
        if (!t) { const kj = (m = at(SEPJ, s, r.end)) ? SEPJ.lastIndex : r.end; const tj = at(TJP, s, kj) ? pTime(s, kj) : null; if (tj) t = tj; }
        if (t) { r.time = t.time; r.end = t.end; }
      } else {
        let t = pTime(s, i, !!o.loose);
        if (!t && (m = at(TPOD2, s, i))) t = { end: TPOD2.lastIndex, time: POD[m[1].toLowerCase()] };
        if (!t) return null;
        r = { end: t.end, date: o.today, time: t.time };
        const k = (m = at(SEP, s, t.end)) ? SEP.lastIndex : -1, d2 = k > 0 ? pDate(s, k, o) : null;
        if (d2) { r.date = d2.date; r.end = d2.end; }
      }
    }
    if (r.time && (m = at(DUR, s, r.end))) { r.duration = +m[1] * (/^h/i.test(m[2]) ? 60 : 1); r.end = DUR.lastIndex; }
    return r;
  }

  const opts = o => ({ today: (o && o.today) || fmt(new Date()), dmy: !!(o && o.dmy), loose: !!(o && o.loose), stored: !!(o && o.stored) });
  const startOK = (s, i) => i === 0 || !isAN(s[i]) || !/[a-z0-9@#/.\-_]/i.test(s[i - 1]);
  const endOK = (s, e) => e >= s.length || !isAN(s[e - 1]) || !isAN(s[e]);
  const clean = r => ({ date: r.date, time: r.time || null, recur: r.recur || null, string: r.recur ? r.string : '', duration: r.duration || null });

  /** Parse a string that is nothing but a date ("tomorrow 5pm", "every mon", "27th"). */
  function parse(text, o) {
    const s = String(text || '').trim(); if (!s) return null;
    if (/^(no date|no due date|none|remove date|なし)$/i.test(s)) return { none: true };
    const r = pDue(s, 0, { ...opts(o), loose: true });
    if (!r || s.slice(r.end).trim()) return null;
    return clean(r);
  }
  /** Find date expressions inside free text. Returns [{start,end,type:'due'|'deadline',value}]. */
  function scan(text, o) {
    const s = String(text || ''), oo = opts(o), out = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '{') {
        const j = s.indexOf('}', i);
        if (j > i + 1) { const v = parse(s.slice(i + 1, j), o); if (v && v.date && !v.recur) { out.push({ start: i, end: j + 1, type: 'deadline', value: v }); i = j; continue; } }
      }
      if (/\s/.test(s[i]) || !startOK(s, i)) continue;
      const r = pDue(s, i, oo);
      if (r && r.end > i && endOK(s, r.end)) { out.push({ start: i, end: r.end, type: 'due', value: clean(r) }); i = r.end - 1; }
    }
    return out;
  }
  /** Recurrence spec for a stored due string such as "every day" or "毎年4月10日". The wording is read as it stands: nothing in it is moved (see pRecur). */
  function spec(str, o) { const v = parse(str, { ...o, stored: true }); return v && v.recur ? v.recur : null; }

  return { parse, scan, spec, first, next, add, fmt, un, addMonths };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = DateNL;

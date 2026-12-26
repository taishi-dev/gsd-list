const D = require('../src/20-dates.js');
const T = '2026-11-10'; // Tuesday
let fail = 0, n = 0;
function eq(label, got, want) { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { fail++; console.log('FAIL', label, '\n   got ', g, '\n   want', w); } }
const p = (s, o) => { const r = D.parse(s, { today: T, ...o }); return r && !r.none ? [r.date, r.time, r.recur ? r.string : ''].filter((x, i) => i === 0 || x).join(' ') : r; };
// relative
eq('today', p('today'), '2026-11-10'); eq('tod', p('tod'), '2026-11-10');
eq('tomorrow', p('tomorrow'), '2026-11-11'); eq('tom', p('tom'), '2026-11-11'); eq('TOMORROW', p('Tomorrow'), '2026-11-11');
eq('yesterday', p('yesterday'), '2026-11-09');
eq('day after tomorrow', p('day after tomorrow'), '2026-11-12');
eq('next week', p('next week'), '2026-11-16'); eq('next month', p('next month'), '2026-12-01'); eq('next year', p('next year'), '2027-01-01');
eq('this weekend', p('this weekend'), '2026-11-14'); eq('weekend', p('weekend'), '2026-11-14'); eq('next weekend', p('next weekend'), '2026-11-21');
eq('end of month', p('end of month'), '2026-11-30');
eq('in 3 days', p('in 3 days'), '2026-11-13'); eq('in a week', p('in a week'), '2026-11-17'); eq('in two weeks', p('in two weeks'), '2026-11-24');
eq('in 1 month', p('in 1 month'), '2026-12-10'); eq('+5 days', p('+5 days'), '2026-11-15');
// weekdays
eq('friday', p('friday'), '2026-11-13'); eq('fri', p('fri'), '2026-11-13'); eq('tuesday (today)', p('tuesday'), '2026-11-17');
eq('mon', p('mon'), '2026-11-16'); eq('next friday', p('next friday'), '2026-11-20'); eq('next monday', p('next monday'), '2026-11-16');
eq('on sunday', p('on sunday'), '2026-11-15'); eq('this sat', p('this sat'), '2026-11-14');
eq('next tuesday doc example', D.parse('next tuesday', { today: '2025-10-20' }).date, '2025-10-28');
// absolute
eq('nov 15', p('nov 15'), '2026-11-15'); eq('15 nov', p('15 nov'), '2026-11-15'); eq('November 15th', p('November 15th'), '2026-11-15');
eq('jan 5', p('jan 5'), '2027-01-05'); eq('5th of january', p('5th of january'), '2027-01-05'); eq('nov 9 (passed)', p('nov 9'), '2027-11-09');
eq('dec 25 2027', p('dec 25 2027'), '2027-12-25'); eq('Jan 11, 2027', p('Jan 11, 2027'), '2027-01-11');
eq('11/15', p('11/15'), '2026-11-15'); eq('15/11', p('15/11'), '2026-11-15'); eq('1/3 mdy', p('1/3'), '2027-01-03'); eq('1/3 dmy', p('1/3', { dmy: true }), '2027-03-01');
eq('11/15/2027', p('11/15/2027'), '2027-11-15'); eq('2027-01-15', p('2027-01-15'), '2027-01-15'); eq('2027/1/5', p('2027/1/5'), '2027-01-05');
eq('27th', p('27th'), '2026-11-27'); eq('5th', p('5th'), '2026-12-05'); eq('the 15th', p('the 15th'), '2026-11-15');
// times
eq('tomorrow at 5pm', p('tomorrow at 5pm'), '2026-11-11 17:00'); eq('tomorrow 5pm', p('tomorrow 5pm'), '2026-11-11 17:00');
eq('tom 17:30', p('tom 17:30'), '2026-11-11 17:30'); eq('today at 9', p('today at 9'), '2026-11-10 09:00'); eq('today at 3', p('today at 3'), '2026-11-10 15:00');
eq('5 p.m. tomorrow', p('5 p.m. tomorrow'), '2026-11-11 17:00'); eq('6pm', p('6pm'), '2026-11-10 18:00'); eq('18:00', p('18:00'), '2026-11-10 18:00');
eq('fri 9:30am', p('fri 9:30am'), '2026-11-13 09:30'); eq('nov 30, 23:59', p('nov 30, 23:59'), '2026-11-30 23:59'); eq('noon tomorrow', p('noon tomorrow'), '2026-11-11 12:00');
eq('tom evening', p('tom evening'), '2026-11-11 19:00'); eq('tomorrow morning', p('tomorrow morning'), '2026-11-11 09:00'); eq('in the evening', p('in the evening'), '2026-11-10 19:00');
eq('12am', p('today 12am'), '2026-11-10 00:00'); eq('12pm', p('today 12pm'), '2026-11-10 12:00');
eq('duration', D.parse('tomorrow 3pm for 45 min', { today: T }).duration, 45); eq('duration h', D.parse('today 3pm for 2h', { today: T }).duration, 120);
// japanese
eq('今日', p('今日'), '2026-11-10'); eq('明日', p('明日'), '2026-11-11'); eq('明後日', p('明後日'), '2026-11-12'); eq('来週', p('来週'), '2026-11-16');
eq('来週金曜', p('来週金曜'), '2026-11-20'); eq('金曜日', p('金曜日'), '2026-11-13'); eq('11月20日', p('11月20日'), '2026-11-20'); eq('2027年1月5日', p('2027年1月5日'), '2027-01-05');
eq('3日後', p('3日後'), '2026-11-13'); eq('2週間後', p('2週間後'), '2026-11-24'); eq('来月', p('来月'), '2026-12-01'); eq('明日 15時', p('明日 15時'), '2026-11-11 15:00');
eq('明日の午後3時半', p('明日の午後3時半'), '2026-11-11 15:30'); eq('今週末', p('今週末'), '2026-11-14'); eq('20日', p('20日'), '2026-11-20');
// recurring
eq('every day', p('every day'), '2026-11-10 every day'); eq('daily', p('daily'), '2026-11-10 daily'); eq('every weekday', p('every weekday'), '2026-11-10 every weekday');
eq('every mon', p('every mon'), '2026-11-16 every mon'); eq('every monday, friday', p('every monday, friday'), '2026-11-13 every monday, friday');
eq('every tue', p('every tue'), '2026-11-10 every tue'); eq('every 3 days', p('every 3 days'), '2026-11-10 every 3 days');
eq('every week', p('every week'), '2026-11-10 every week'); eq('every 15th', p('every 15th'), '2026-11-15 every 15th'); eq('every last day', p('every last day'), '2026-11-30 every last day');
eq('every 3rd friday', p('every 3rd friday'), '2026-11-20 every 3rd friday'); eq('every jan 27', p('every jan 27'), '2027-01-27 every jan 27');
eq('every day at 9am', p('every day at 9am'), '2026-11-10 09:00 every day at 9am'); eq('every morning', p('every morning'), '2026-11-10 09:00 every morning');
eq('every mon at 20:00', p('every mon at 20:00'), '2026-11-16 20:00 every mon at 20:00'); eq('ev day', p('ev day'), '2026-11-10 ev day');
eq('every other week', p('every other week'), '2026-11-10 every other week'); eq('every other fri', p('every other fri'), '2026-11-13 every other fri');
eq('every day starting dec 1', p('every day starting dec 1'), '2026-12-01 every day starting dec 1');
eq('until', D.parse('every day until nov 12', { today: T }).recur.until, '2026-11-12');
eq('for 2 weeks', D.parse('every day for 2 weeks', { today: T }).recur.until, '2026-11-23');   // 14 days: the 10th to the 23rd
// An end typed in words that depend on the day is kept as its date: the wording is read again on every later day, and an
// end that moved along with the days would never come.
const end = w => { const v = D.parse(w, { today: T }); return v.string + ' | ' + D.spec(v.string, { today: '2026-11-20' }).until; };
eq('for 3 days: the end is kept as a date, the third day', end('every day for 3 days'), 'every day until 2026-11-12 | 2026-11-12');
eq('until a weekday', end('every day until friday'), 'every day until 2026-11-13 | 2026-11-13');
eq('until tomorrow', end('every day until tomorrow'), 'every day until 2026-11-11 | 2026-11-11');
eq('until a day without a year', end('every day until nov 10'), 'every day until 2026-11-10 | 2026-11-10');
eq('until a full date stays as typed', end('every mon until 2026-12-01'), 'every mon until 2026-12-01 | 2026-12-01');
eq('a time after the end stays', D.parse('every day until fri at 9', { today: T }).string, 'every day until 2026-11-13 at 9');
eq('a time before the end stays', D.parse('every day at 9 until fri', { today: T }).string, 'every day at 9 until 2026-11-13');
eq('a start and a length', D.parse('every 2 weeks starting fri for 2 months', { today: T }).string, 'every 2 weeks starting fri until 2027-01-12');
eq('two ends: the last one counts, written once', D.parse('every day for 3 days until dec 1', { today: T }).string, 'every day until 2026-12-01');
eq('no end: the wording is untouched', D.parse('every day at 9am', { today: T }).string, 'every day at 9am');
eq('the series is over after its end', D.next(D.spec('every day until 2026-11-13', { today: '2026-11-13' }), '2026-11-13', '2026-11-13'), null);
eq('and not before it', D.next(D.spec('every day until 2026-11-13', { today: '2026-11-12' }), '2026-11-12', '2026-11-12'), '2026-11-13');
eq('the end inside a task name keeps its place', D.scan('Take the medicine every day for 3 days', { today: T }).map(m => m.value.string + ' @' + m.start + '-' + m.end).join(), 'every day until 2026-11-12 @18-38');
// A length counts the times it names, from the first date of the series, whatever the order of the words. An end typed as
// a weekday that would lie before the first date is the one after it.
const rounds = w => { const v = D.parse(w, { today: T }), sp = D.spec(v.string, { today: T }); let d = v.date, out = [d]; for (let g = 0; g < 40; g++) { const nx = D.next(sp, d, d); if (!nx) break; out.push(nx); d = nx; } return v.string + ' | ' + out.map(x => x.slice(5)).join(' '); };
eq('for 3 days is three times', rounds('every day for 3 days'), 'every day until 2026-11-12 | 11-10 11-11 11-12');
eq('for 1 day is once', rounds('every day for 1 day'), 'every day until 2026-11-10 | 11-10');
eq('every week for 2 weeks is twice', rounds('every week for 2 weeks'), 'every week until 2026-11-23 | 11-10 11-17');
eq('every month for 2 months is twice', rounds('every month for 2 months'), 'every month until 2027-01-09 | 11-10 12-10');
eq('a weekday for 3 weeks is three times, from its first date', rounds('every mon for 3 weeks'), 'every mon until 2026-12-06 | 11-16 11-23 11-30');
eq('a length typed before the start counts from the start', rounds('every day for 5 days from dec 1'), 'every day until 2026-12-05 from dec 1 | 12-01 12-02 12-03 12-04 12-05');
eq('and typed after it', rounds('every day from dec 1 for 5 days'), 'every day from dec 1 until 2026-12-05 | 12-01 12-02 12-03 12-04 12-05');
eq('a start next week and an end on a weekday: the weekday after the start', rounds('every day starting monday until friday'), 'every day starting monday until 2026-11-20 | 11-16 11-17 11-18 11-19 11-20');
eq('the same with the words the other way round', rounds('every day until friday starting monday'), 'every day until 2026-11-20 starting monday | 11-16 11-17 11-18 11-19 11-20');
eq('a start this week leaves the weekday where it is', rounds('every day starting thursday until friday'), 'every day starting thursday until 2026-11-13 | 11-12 11-13');
eq('an end typed as a full date before the start stays as typed', rounds('every day until 2026-11-05 starting monday'), 'every day until 2026-11-05 starting monday | 11-16');
eq('such a wording reads the same in the middle of the series', D.spec('every day starting monday until 2026-11-20', { today: '2026-11-18' }).until, '2026-11-20');
eq('a start that has passed, typed with its year: the length counts from that start', rounds('every day starting 2026-11-08 for 5 days'), 'every day starting 2026-11-08 until 2026-11-12 | 11-10 11-11 11-12');
eq('every year for 2 years is twice', rounds('every year for 2 years'), 'every year until 2028-11-09 | 11-10 11-10');
eq('an end on the first date stays on it', rounds('every day starting friday until friday'), 'every day starting friday until 2026-11-13 | 11-13');
eq('of two ends the one typed last counts, also a length after a date', rounds('every day until dec 1 for 3 days'), 'every day until 2026-11-12 | 11-10 11-11 11-12');
eq('a start two weeks ahead and an end on a weekday: the weekday after that start', rounds('every day starting nov 23 until friday'), 'every day starting nov 23 until 2026-11-27 | 11-23 11-24 11-25 11-26 11-27');
// Months and years on a monthly or yearly rule count the months, on every day of typing: the 31st becomes the 28th and the
// first Monday moves, and neither may add a round.
const roundsOn = (w, today) => { const v = D.parse(w, { today }); let d = v.date, k = 1; for (let g = 0; g < 60; g++) { const nx = D.next(D.spec(v.string, { today: d }), d, d); if (!nx) return k; k++; d = nx; } return 99; };
for (const [rule, per] of [['every month', 1], ['every 2 months', 2], ['every 31st', 1], ['every last day', 1], ['every first monday', 1], ['every last friday', 1], ['every year', 12], ['毎月', 1]])
  for (const [len, mo] of [['for 1 month', 1], ['for 2 months', 2], ['for 1 year', 12], ['for 2 years', 24]]) {
    const off = []; for (let d = '2027-01-01'; d <= '2028-12-31'; d = D.add(d, 1)) { const k = roundsOn(rule + ' ' + len, d); if (k !== Math.ceil(mo / per)) off.push(d + ':' + k); }
    eq(rule + ' ' + len + ' is ' + Math.ceil(mo / per) + ' times on every day of typing', off.slice(0, 3), []);
  }
eq('typed on the 31st: every month for 2 months is twice', (v => v.string + ' | ' + roundsOn('every month for 2 months', '2027-01-31'))(D.parse('every month for 2 months', { today: '2027-01-31' })), 'every month until 2027-03-27 | 2');
eq('the end is never later than the same day that much later', D.parse('every last friday for 2 months', { today: T }).recur.until, '2027-01-26');
eq('a length in days on a monthly rule is a span of days as before', D.parse('every 15th for 40 days', { today: T }).recur.until, '2026-12-24');
eq('and months on a daily rule too', D.parse('every day for 1 month', { today: '2027-01-31' }).recur.until, '2027-02-27');
// A wording that was kept with an end in words (from before ends were written out as dates, or written by a session) is
// read as it stands on later days: its start may read as next year's by then, and the end must not follow it there.
const kept = (str, today, due) => { const sp = D.spec(str, { today }); return sp.until + ' ' + D.next(sp, due, today); };
eq('a kept end without a year, with a start: on its last day', kept('every day starting dec 1 until dec 31', '2026-12-31', '2026-12-31'), '2026-12-31 null');
eq('and a week before it', kept('every day starting dec 1 until dec 31', '2026-12-25', '2026-12-25'), '2026-12-31 2026-12-26');
eq('a kept weekly rule read after its last date and before its end', kept('every mon until dec 31', '2026-12-29', '2026-12-28'), '2026-12-31 null');
eq('a kept monthly rule likewise', kept('every 15th until dec 31', '2026-12-16', '2026-12-15'), '2026-12-31 null');
eq('a kept Japanese rule likewise', kept('毎週月曜 until dec 31', '2026-12-29', '2026-12-28'), '2026-12-31 null');
eq('a kept weekday end with a start is not moved a week on', kept('every day starting monday until friday', '2026-11-18', '2026-11-18'), '2026-11-20 2026-11-19');
// A kept length ("for 3 days") reads as it always did, counted from the start that stood before it or from the day of
// reading: the rules for a typed length (the days it names, the first date of the series, months counted) are for typing.
eq('a kept length counts from the day of reading, as it always did', kept('every day for 3 days', '2026-11-10', '2026-11-10'), '2026-11-13 2026-11-11');
eq('a kept length of one period does not end the series on the day it is read', kept('every day for 1 day', '2026-11-10', '2026-11-10') + ' | ' + kept('every week for 1 week', '2026-11-10', '2026-11-10') + ' | ' + kept('every month for 1 month', '2026-11-10', '2026-11-10') + ' | ' + kept('every year for 1 year', '2026-11-10', '2026-11-10'),
  '2026-11-11 2026-11-11 | 2026-11-17 2026-11-17 | 2026-12-10 2026-12-10 | 2027-11-10 2027-11-10');
eq('a kept month length on a monthly rule is not counted in times', kept('every first monday for 1 month', '2026-12-07', '2026-12-07') + ' | ' + kept('every month for 2 months', '2027-01-31', '2027-01-31') + ' | ' + kept('毎月15日 for 2 months', '2026-11-15', '2026-11-15'),
  '2027-01-07 2027-01-04 | 2027-03-31 2027-02-28 | 2027-01-15 2026-12-15');
eq('a kept length counts from the start only when the start stands before it', kept('every day starting dec 1 for 5 days', '2026-11-28', '2026-12-01') + ' | ' + kept('every day for 5 days starting dec 1', '2026-11-28', '2026-12-01'), '2026-12-06 2026-12-02 | 2026-12-03 2026-12-02');
eq('of a kept length and a kept end the one that stands last counts', kept('every day for 3 days until dec 31', '2026-11-10', '2026-11-10') + ' | ' + kept('every day until dec 31 for 3 days', '2026-11-10', '2026-11-10'), '2026-12-31 2026-11-11 | 2026-11-13 2026-11-11');
eq('the same wordings typed keep the typed rules', D.parse('every day for 3 days', { today: '2026-11-10' }).string + ' | ' + D.parse('every first monday for 1 month', { today: '2026-11-10' }).string + ' | ' + D.parse('every day for 5 days starting dec 1', { today: '2026-11-10' }).string,
  'every day until 2026-11-12 | every first monday until 2027-01-03 | every day until 2026-12-05 starting dec 1');
eq('the same wording typed today is still moved after its start', D.parse('every day starting dec 1 until nov 30', { today: T }).recur.until, '2027-11-30');
eq('every! 3 days', D.parse('every! 3 days', { today: T }).recur.fromCompletion, true);
eq('毎日', p('毎日'), '2026-11-10 毎日'); eq('毎年4月10日', p('毎年4月10日'), '2027-04-10 毎年4月10日'); eq('毎週月曜', p('毎週月曜'), '2026-11-16 毎週月曜'); eq('毎月15日', p('毎月15日'), '2026-11-15 毎月15日');
eq('not a date', p('buy milk'), null); eq('trailing text', p('tomorrow buy milk'), null); eq('no date', D.parse('no date', { today: T }), { none: true });
// next occurrence
const nx = (str, due, today) => D.next(D.spec(str, { today: today || T }), due, today || T);
eq('next every day due today', nx('every day', '2026-11-10'), '2026-11-11'); eq('next every day overdue', nx('every day', '2026-11-07'), '2026-11-11');
eq('next every day future', nx('every day', '2027-05-18'), '2027-05-19'); eq('next every week', nx('every week', '2026-11-03'), '2026-11-17');
eq('next every mon', nx('every mon', '2026-11-09'), '2026-11-16'); eq('next weekday fri', nx('every weekday', '2026-11-13', '2026-11-13'), '2026-11-16');
eq('next 毎年', nx('毎年4月10日', '2027-04-10'), '2028-04-10'); eq('next every month 31', nx('every month', '2027-01-31', '2027-01-31'), '2027-02-28');
eq('next every 15th', nx('every 15th', '2026-11-15', '2026-11-15'), '2026-12-15'); eq('next every! 3 days', nx('every! 3 days', '2026-11-01'), '2026-11-13');
eq('next until over', nx('every day until nov 10', '2026-11-10'), null); eq('next last day', nx('every last day', '2026-11-30', '2026-11-30'), '2026-12-31');
eq('next 3rd fri', nx('every 3rd friday', '2026-11-20', '2026-11-20'), '2026-12-18'); eq('next every other fri', nx('every other fri', '2026-11-13', '2026-11-13'), '2026-11-27');
// scan
const sc = s => D.scan(s, { today: T }).map(m => [s.slice(m.start, m.end), m.type, m.value.date, m.value.time].filter(Boolean).join('|'));
eq('scan end', sc('Buy milk tomorrow'), ['tomorrow|due|2026-11-11']); eq('scan start', sc('tomorrow buy milk'), ['tomorrow|due|2026-11-11']);
eq('scan time', sc('Call mom tomorrow at 5pm about dinner'), ['tomorrow at 5pm|due|2026-11-11|17:00']);
eq('scan none', sc('Look at 3 options for the 2nd interview'), []); eq('scan p1', sc('Email Linh p1 @work #Inbox'), []);
eq('scan title', sc('Book Sat 11/14 oden dinner for 3 after the Noto drive (18:00 or 20:00)'), ['Sat 11/14|due|2026-11-14', '18:00|due|2026-11-10|18:00', '20:00|due|2026-11-10|20:00']);
eq('scan deadline', sc('Submit ES {nov 30} fri'), ['{nov 30}|deadline|2026-11-30', 'fri|due|2026-11-13']);
eq('scan recur', sc('Stretch every day at 7am'), ['every day at 7am|due|2026-11-10|07:00']);
eq('scan jp', sc('明日メールを送る'), ['明日|due|2026-11-11']); eq('scan jp2', sc('レポート提出 11月20日'), ['11月20日|due|2026-11-20']);
eq('scan inword', sc('Monitor the sunset tomb'), []); eq('scan due paren', sc('TIER IV entry sheet (due Nov 30, 23:59 JST)'), ['Nov 30, 23:59|due|2026-11-30|23:59']);
eq('scan today caps', sc('Tell your father TODAY: salary'), ['TODAY|due|2026-11-10']);
console.log(fail ? `${fail} of ${n} FAILED` : `all ${n} passed`); process.exit(fail ? 1 : 0);

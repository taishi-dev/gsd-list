// Test data: a made-up to-do list, built the same way on every run.
// Real tasks are never kept in this repository, so the screen tests and the two-device test use this list instead.
//
//   buildSeed({ today: 'YYYY-MM-DD', ownerOnly: true })
//     -> { tasks, projects, sections, labels, filters, meta }, each a map of document id -> document
//
// today      the day the dates are counted from (the screen tests freeze the clock on 2026-11-10)
// ownerOnly  also add closed tasks in the two forms that only the owner's app may save: closed before closing recorded
//            "Done" or "Not needed" (no closedAs field), and closed as not needed without a reason (he may skip the reason).
//            The database refuses both from anything but the app, so the two-device test, which loads the list the way
//            a Claude session would, leaves them out.
//
// The tests rely on a few facts about this list. Keep them true when you edit it:
//   - more than 15 tasks are overdue or due today, and the oldest overdue one does not repeat
//   - more than 90 open tasks sit in the Inbox
//   - exactly 7 open tasks have priority 1
//   - the project "Trips" (6gfqFFgrfj572M2p) has exactly 8 headings
//   - one task due today starts with "Answer Claude", and one task mentions "Bloomberg"
//   - every matrix block has at least one task, and some tasks are outside the matrix (no date, or far away)
//   - titles of dated tasks are plain text and unique
const P_CAREER = '6hwqc3rjRRw8qFWR', P_TRIPS = '6gfqFFgrfj572M2p', P_SCHOOL = 'seedProjectSchool01', P_CLAUDE = 'seedProjectClaude01';
const S_APPS = 'seedSectionApps0001', S_DOING = 'seedSectionDoing001', S_WAIT = 'seedSectionWaiting1', S_BLOCK = 'seedSectionBlocked1';
const F_P1 = '2335522481';

function buildSeed(opts) {
  const o = { today: '2026-11-10', ownerOnly: true, ...(opts || {}) };
  const noon = Date.parse(o.today + 'T12:00:00Z');
  const day = n => new Date(noon + n * 86400000).toISOString().slice(0, 10);
  const at = (n, hourUtc) => new Date(Date.parse(day(n) + 'T00:00:00Z') + (hourUtc == null ? 3 : hourUtc) * 3600000).toISOString();
  const due = (n, time, repeat) => ({ date: day(n), time: time || null, string: repeat || '', recurring: !!repeat });
  const tasks = {}; let seq = 0;
  /** Adds one task and returns its id. */
  const add = (content, f) => {
    seq++; const id = (f && f.id) || 'seedTask' + String(seq).padStart(6, '0'), made = at(-40 + (seq % 30), 1 + (seq % 9));
    const { id: _drop, ...rest } = f || {};
    tasks[id] = { content, description: '', projectId: 'inbox', sectionId: null, parentId: null, order: seq, priority: 4, labels: [], due: null, deadline: null, duration: null,
      checked: false, completedAt: null, comments: [], todoistId: null, eis: null, status: null, story: null, createdAt: made, updatedAt: made, ...rest };
    return id;
  };
  /** The fields of a closed task: as = 'done' or 'notneeded' (null: closed before the outcome was recorded), why = one line, by = 'you' or 'claude'. */
  const closed = (n, as, why, by) => ({ checked: true, completedAt: at(n, 6), ...(as ? { closedAs: as, closedWhy: why || null, closedBy: by || 'you' } : {}) });
  const claude = (n, text, hourUtc) => ({ ['seedlog' + String(++seq).padStart(5, '0')]: { at: at(n, hourUtc == null ? 5 : hourUtc), by: 'claude', text } });

  // ---- overdue (6). The oldest one must not repeat: the screen test completes it and undoes that.
  add('Send the signed housing form', { due: due(-6), priority: 2, todoistId: 'seedTd0001' });
  add('Call the dentist to move the appointment', { due: due(-4), priority: 3, labels: ['Phone'] });
  add('Reply to the professor about office hours', { due: due(-3), priority: 3, labels: ['Gmail'] });
  add('Return the library books', { due: due(-2), labels: ['Errand'] });
  add('Internship application: finish the entry sheet', { due: due(-1), priority: 1, projectId: P_CAREER, sectionId: S_APPS,
    description: '**What:** the entry sheet for the summer program.\n**Steps:** 1. Fill in the three essay boxes. 2. Send it.\n**Official site:** [Careers page](https://example.com/careers)',
    eis: { important: true, urgent: 'auto', cat: 'career', reason: 'Internship application with a deadline', by: 'claude', at: at(-2, 17) } });
  add('Pay the phone bill', { due: due(-1), priority: 3 });

  // ---- due today (14)
  const answer = add('Answer Claude about the trip dates', { due: due(0), priority: 2, projectId: P_CLAUDE, sectionId: S_WAIT, status: 'waiting',
    description: '**Status:** waiting for your answer.\n**Then:** Claude compares the bus and the train for those days.',
    comments: [{ id: 'seedc1', content: 'Either weekend works for me. See [the chat](https://claude.ai/chat/example).', postedAt: at(-1, 8) }],
    log: claude(-1, 'Asked which weekend he prefers, because the prices differ by day.') });
  add('Prepare for the interview with the trading firm', { due: due(0, '09:00'), priority: 1, projectId: P_CAREER, duration: 90 });
  add('Read the Bloomberg market wrap', { due: due(0, null, 'every day'), labels: ['Reading'] });
  add('Stretch for ten minutes', { due: due(0, '07:00', 'every day') });
  add('Submit the statistics problem set', { due: due(0, '23:59'), priority: 1, projectId: P_SCHOOL });
  add('Email the career center about the resume review', { due: due(0), priority: 2, projectId: P_CAREER, labels: ['Gmail'] });
  add('Buy a birthday card', { due: due(0), labels: ['Errand'] });
  add('Water the plants', { due: due(0) });
  add('Charge the camera batteries', { due: due(0) });
  add('Check the visa document checklist', { due: due(0), priority: 2, projectId: P_SCHOOL });
  add('Clean the desk', { due: due(0) });
  add('Draft the weekly review', { due: due(0, '20:00'), priority: 3 });
  add('Back up the laptop', { due: due(0) });
  add('Top up the transit card', { due: due(0), labels: ['Errand'] });

  // ---- the next two weeks (shown in the matrix)
  add('Dinner with the lab group', { due: due(1, '19:00') });
  add('Send thank-you notes after the career forum', { due: due(1), priority: 2, projectId: P_CAREER });
  add('Do the laundry', { due: due(1) });
  add('Group project slides', { due: due(2), priority: 3, projectId: P_SCHOOL });
  add('Web test for the consulting firm', { due: due(3), priority: 1, projectId: P_CAREER, startBy: day(-1) });
  add('Pick up the dry cleaning', { due: due(3), labels: ['Errand'] });
  add('Renew the gym membership', { due: due(4) });
  add('Case interview practice with a friend', { due: due(5), priority: 2, projectId: P_CAREER });
  add('Call grandma', { due: due(5), labels: ['Phone'] });
  add('Sort the photos from the summer', { due: due(6) });
  add('Write the scholarship essay draft', { due: due(7), deadline: day(10), priority: 2, projectId: P_SCHOOL });
  add('Review lecture notes for the midterm', { due: due(8), priority: 3, projectId: P_SCHOOL });
  add('Book the night bus to Osaka', { due: due(9), priority: 2, projectId: P_TRIPS, order: 2.5 });
  add('Update the LinkedIn headline', { due: due(12), priority: 3, projectId: P_CAREER });
  add('Renew the student commuter pass', { due: due(13), priority: 3 });
  add('Lend the tripod to a classmate', { due: due(4), eis: { important: false, urgent: 'no', cat: 'people', reason: 'You placed it in Delete it', by: 'user', at: at(-3, 4) } });

  // ---- dated, but too far away for the matrix (a purchase is always shown)
  add('Apply for the summer internship at the bank', { due: due(21), priority: 1, projectId: P_CAREER });
  add('Plan the spring trip itinerary', { due: due(30), projectId: P_TRIPS, order: 3.5 });
  add('File the tax return documents', { due: due(40), priority: 2 });
  add('Dentist check-up', { due: due(45, '10:30'), duration: 60 });
  add('Buy a new suitcase', { due: due(60), projectId: P_TRIPS, order: 6.5 });
  add('Renew the passport', { due: due(200), deadline: day(230), priority: 2 });
  const y = Number(o.today.slice(0, 4)), apr = (y + (o.today.slice(5) >= '04-10' ? 1 : 0)) + '-04-10';
  add('ママの誕生日', { due: { date: apr, time: null, string: '毎年4月10日', recurring: true } });

  // ---- no date: the long tail of an Inbox
  add('Ask the bank about the wire limit', { priority: 1 });
  add('Fix the broken bike light', { priority: 1 });
  add('Read [the housing guide](https://example.com/housing) before the lease ends', { priority: 3 });
  const verbs = ['Look into', 'Read about', 'Ask a friend about', 'Make a note on', 'Compare choices for', 'Find a guide to', 'Try out', 'Tidy up', 'Think about'];
  const things = ['cheaper phone plans', 'a better note-taking setup', 'weekend hiking routes', 'a standing desk', 'meal prep ideas', 'a budget spreadsheet', 'language exchange meetups', 'a reading list for winter'];
  verbs.forEach((v, i) => things.forEach((t, k) => add(v + ' ' + t, { priority: (i + k) % 5 === 0 ? 3 : 4, labels: (i * 8 + k) % 11 === 0 ? ['Reading'] : [] })));

  // ---- a task with sub-tasks
  const move = add('Move to the new apartment', { priority: 3, description: 'Everything for moving day.' });
  add('Book the moving van', { parentId: move });
  add('Change the address at the bank', { parentId: move, ...closed(-3, 'done') });
  add('Pack the kitchen boxes', { parentId: move, due: due(6) });

  // ---- the project with headings (8 of them)
  ['Before leaving', 'Day 1', 'Day 2', 'Day 3', 'Packing', 'Money', 'Documents', 'After the trip'].forEach((h, i) => add('* ' + h, { projectId: P_TRIPS, order: i + 1 }));
  add('Print the bus confirmation', { projectId: P_TRIPS, order: 1.5 });
  add('Find a place for lunch near the castle', { projectId: P_TRIPS, order: 2.2 });
  add('Pack the rain jacket', { projectId: P_TRIPS, order: 5.5 });
  add('Copy of the student card', { projectId: P_TRIPS, order: 7.5 });

  // ---- Claude's own follow-ups
  add('[Claude] Compare bus and train prices for the trip', { projectId: P_CLAUDE, sectionId: S_DOING, status: 'doing',
    log: claude(-1, 'Collected the bus prices. The train prices come next.'),
    story: { text: '- Claude collected the bus prices.\n- The train prices are next, because he wants both before choosing.', at: at(-1, 6), by: 'claude' } });
  add('[Claude] Draft the cover letter from the resume', { projectId: P_CLAUDE, sectionId: S_BLOCK, status: 'waiting', description: '**Blocker:** the resume file is not shared yet.' });

  // ---- closed tasks: done or not needed, closed by him or by Claude, with and without a line about it.
  // The two that Claude closed carry Claude's own log entry from the same moment, as a session writes it.
  add('Submit the lab report', { projectId: P_SCHOOL, ...closed(-1, 'done') });
  add('Buy the textbook', { ...closed(-2, 'done', 'Bought the used copy at the campus store', 'claude'), log: claude(-2, 'Done: bought the used copy at the campus store.', 6) });
  add('Book the campus tour for visitors', { ...closed(-2, 'notneeded', 'Plan changed: the visit was cancelled', 'claude'), log: claude(-2, 'Not needed: the visit was cancelled, so there is no tour to book.', 6) });
  add('Reply to the survey', { ...closed(-5, 'notneeded', 'Too late') });
  add('Register for the seminar', { projectId: P_CAREER, ...closed(-8, 'done') });
  if (o.ownerOnly) {
    add('Ask about the club fee', { ...closed(-9, 'notneeded') });
    add('Old task from before the outcome was recorded', { ...closed(-12, null) });
    add('Another old finished task', { priority: 2, ...closed(-20, null) });
  }

  const projects = {
    inbox: { name: 'Inbox', color: 'charcoal', viewStyle: 'list', isFavorite: false, order: 0, isInbox: true },
    [P_CAREER]: { name: 'Career', color: 'blue', viewStyle: 'list', isFavorite: true, order: 1, description: 'Internships and applications' },
    [P_TRIPS]: { name: 'Trips', color: 'orange', viewStyle: 'list', isFavorite: false, order: 2 },
    [P_SCHOOL]: { name: 'School', color: 'green', viewStyle: 'list', isFavorite: false, order: 3 },
    [P_CLAUDE]: { name: 'Claude queue', color: 'grape', viewStyle: 'list', isFavorite: false, order: 4 },
  };
  const sections = {
    [S_APPS]: { projectId: P_CAREER, name: 'Applications', order: 1 },
    [S_DOING]: { projectId: P_CLAUDE, name: 'Doing', order: 1 },
    [S_WAIT]: { projectId: P_CLAUDE, name: 'Waiting for me', order: 2 },
    [S_BLOCK]: { projectId: P_CLAUDE, name: 'Blocked', order: 3 },
  };
  const labels = {
    seedLabelGmail001: { name: 'Gmail', color: 'red', order: 1, isFavorite: false },
    seedLabelPhone001: { name: 'Phone', color: 'teal', order: 2, isFavorite: false },
    seedLabelErrand01: { name: 'Errand', color: 'olive_green', order: 3, isFavorite: false },
    seedLabelReading1: { name: 'Reading', color: 'grape', order: 4, isFavorite: true },
  };
  const filters = {
    [F_P1]: { name: 'Priority 1', query: 'p1', color: 'red', order: 1, isFavorite: true },
    seedFilterToday01: { name: 'Today and overdue', query: '(today | overdue)', color: 'charcoal', order: 2, isFavorite: false },
    seedFilterNoDate1: { name: 'Inbox without a date', query: '#Inbox & no date', color: 'charcoal', order: 3, isFavorite: false },
  };
  const meta = {
    settings: { displayName: 'Sam', dateFormat: 'DMY', urgentDays: 1, matrixDays: 14, layouts: { today: 'board' }, sorts: {}, showDone: {}, autoClassify: true },
    review: { at: at(-1, 17), by: 'Claude', summary: 'Sorted 2 new tasks. Nothing moved between blocks.', changes: [{ id: answer, title: 'Answer Claude about the trip dates', note: 'Waiting for your answer.' }] },
  };
  return { tasks, projects, sections, labels, filters, meta };
}

module.exports = { buildSeed, P_CAREER, P_TRIPS, P_SCHOOL, P_CLAUDE, F_P1 };

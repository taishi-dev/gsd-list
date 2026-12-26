---
title: "GSD list"
date: 2026-11-13
tags: [gsd-list]
---

# GSD list

A private to-do list in the style of Todoist, with an Eisenhower matrix (a 2x2 "4 blocks" view and a list view), natural-language dates in English and Japanese, and a note in Obsidian for every task. A task never just disappears: it is closed as **done** or as **not needed**, and stays readable under Closed. One owner, two builds from one source:

- **The standalone app** (`site/`): installable on a phone and a computer, works without a connection, syncs through a Supabase database. This is the one in daily use.
- **The Claude page** (`dist/index.html`): the same app as a page inside Claude, with Claude's own storage. It was the first version and is kept as the old copy.

## Where things are

| Path | What it is |
| --- | --- |
| `src/` | the app, plain JavaScript with Preact and htm, no build step. Files are joined in name order |
| `src/05-backend.web.js` | standalone only: sign-in, local database, outbox, live sync |
| `src/05-backend.none.js` | Claude page only: no separate backend |
| `src/45-story.js` | status, history, story, and the Obsidian notes |
| `web/` | standalone shell: service worker template, manifest, icons, libraries, `config.json` (database address and public key) |
| `supabase/schema.sql` | the whole database: one `docs` table, access rules, write and setup functions, and the rule for how a task leaves the list |
| `supabase/import.sql`, `import_done.sql` | the one-time door used to move the data in (it closes by itself when its token expires), and an optional script that removes it |
| `tools/build.py` | builds `dist/` and `site/` |
| `test/` | date parser, screens, matrix, database, and an end-to-end run with two devices |
| `docs/DATA.md` | [Data guide for Claude sessions](docs/DATA.md): read it before touching tasks |
| `vercel.json` | only needed if the app is ever hosted on Vercel. Today the built `site/` folder is copied to the `gsd` folder of the GitHub Pages repository `taishi-dev.github.io` |

## Build, test, publish

```bash
python3 tools/build.py
```

```bash
npm install && npm test
```

The tests need Python 3, Node, Playwright with Chromium, and a local PostgreSQL 16 (they start a throwaway database and a small stand-in for Supabase). They run on a made-up list built by `test/seed.js`: real task data is kept out of this repository on purpose. Screenshots go to `.test-out/` (set `GSD_TEST_OUT` to choose another folder).

Publishing the standalone app: copy the rebuilt `site/` folder over the `gsd` folder of the repository `taishi-dev/taishi-dev.github.io` and push to `main`. GitHub Pages serves it at `https://taishi-dev.github.io/gsd/` a minute or two later. Devices pick the new version up on their next start and offer a "Reload" button. Settings, "Account and sync", names the version a device runs ("Version") and has a button, "Check for a new version", that fetches a newer one at once. The app never restarts by itself, because a restart would take half-typed text with it: when a newer version is on the device it says so and offers the restart ("Reload" in the message, "Restart GSD list" in the settings).

Publishing the Claude page: publish `dist/index.html` to the existing artifact.

## How a task leaves the list

Every closed task says how it left: `closedAs` is `done` or `notneeded`, `closedWhy` is one line (why it was not needed, or what came of it), `closedBy` is `you` or `claude`.

- **In the app:** the circle on a task asks, it does not close by itself. One tap opens a small card on the circle with both answers at the same time: "Done" lies under the finger (a second tap on the same spot means done), "Not needed" is the next line, and one tap on a ready reason (Plan changed, Solved itself, Someone else did it, Too late, Duplicate) closes the task as not needed with that reason. "Other…" opens a box for his own words. Nothing is saved before he picks, and the reason can always be skipped. A repeating task is done or skipped for this time; stopping it for good is in the box. On its last date it closes like any other task, and the card says so. The circle of a closed task offers "Reopen" and the change of its outcome. A parent takes its sub-tasks along: closing it closes the open ones, reopening it reopens the ones that were closed with it, and the card says how many before he picks. The card always opens with its first line under the finger, also on a low or sideways screen, where it scrolls inside while the task's name and that note stay in sight. Right under the top of the window, where the name and the notes have no room above the finger, they lie below the lines instead, so the card never reaches over the window's edge. When the window changes so that the card no longer lies on its point (a phone is turned, the window gets narrower), it closes and saves nothing; a window that only grows (the on-screen keyboard going down after a tap on a search result) leaves it under the finger. When the task itself changes under an open card (on another device, or by a Claude session) so that the card would offer something else, the card closes, says so and saves nothing. The same when the task was closed, reopened or deleted elsewhere meanwhile. With a keyboard: Enter on the circle opens the card (a circle that was scrolled out of sight comes back into sight first; one that only lies under a message stays where it is), Enter again means done, D, N and R pick directly, the arrows and Tab stay inside the card (and inside the box for his own words), Esc closes it, and the keyboard returns to where it was, or goes on to the next task when the row has left. A key that is held down never chooses anything and never runs on into what its first press opened: a held Enter takes a suggestion and adds nothing, a held Esc closes one layer, a held Ctrl+Z takes back one step. Every "Undo" only acts while the task is still as that step left it. Ctrl+Z (Cmd+Z) presses the newest one as long as nothing was typed since that step was made (also right after a close in search, where the search box only holds the keyboard); once he has typed, also while the row was still fading out, Ctrl+Z is the text's own undo again and the message's button is the way back. Outside a text field (also on a select or a checkbox) Ctrl+Z never reaches into a field and empties it. A key that belongs to text being composed with an input method (Japanese) is left to the input method: the Esc that cancels the composition closes nothing. In quick add, Esc first puts a list of suggestions away and keeps the text; the list comes back as soon as the text changes. A box that opens (search, quick add, the box for his own words) holds the keyboard before it is drawn, so keys typed right after it opened never go lost. A question that is open lies above the messages, and a tap on an earlier message's Undo beside it presses that Undo without closing the question. A change of outcome on a closed parent takes along the sub-tasks that were closed with it and still carry its outcome, also when the parent's own reason was reworded since, but not the ones whose outcome or reason was changed on their own since. A change that was undone again does not count. A reason that a session gave one sub-task without a line in its history does not count either: the sub-task follows, and its words are written into its history first. The history keeps what the close itself was: a task that was closed without a line (by a Claude session, or long ago) gets that line before the change is written, and after an earlier change that line says only what is still known of the close. A reason or result that no line of the history holds is written down before a change replaces it. The same choice is in the task menu (right-click on a computer, long press on a phone, or the three dots on the task screen) and in the Status row. Delete asks first, because deleting records nothing.
- **In the database:** a trigger on `public.docs` holds every other writer (Claude sessions, scheduled tasks) to the same format: no close without `closedAs`, no `notneeded` without a reason, no erasing. A second rule (the event trigger `gsd_guard_lock`) refuses any command that switches the first one off, changes it or removes it. The app is never refused. The database also notes who closed a task, from who wrote the close: a session counts as `claude`, the app as `you`. So when he reopens a task that a session had closed and takes that back with "Undo", it counts as closed by him from then on (its history still shows who closed it first). Details for sessions are in the [data guide](docs/DATA.md).
- **Closed** (the old "Completed" view, same address `#completed`) lists everything that left, with filters for Done and Not needed.

## Database

Project `gsd-list` in the Supabase organization `driving-school` (free plan, ref `wwzrgrxdhcjkrobkrxip`). Apply `supabase/schema.sql` as one migration: it is safe to run again, and it only creates things (no drop, no row removal), so the Supabase connector has nothing to ask a confirmation for.

- Only the owner can read or write: every rule goes through `public.gsd_is_owner()`.
- There is exactly one account. Public sign-up is closed by a trigger. The account is created once, in the app, through a one-time setup link (`<app address>#setup=<code>`): the database only stores the SHA-256 of the code.
- A task's history always ends in the map `log`, where the app reads it: the trigger `docs_b_log_fold` moves an entry that a session sent as a top-level key `log.<key>` into that map. It fires before the close rule and drops nothing.
- A free project pauses after about a week without use. Nothing is lost: open the Supabase dashboard and restore it. The app keeps working from its local copy meanwhile and sends its changes afterwards.

### Forgotten password

Claude never sees the password, so it cannot be read back. A new one-time setup link lets the same account choose a new email and password. Every task stays where it is.

1. Make a random code (at least 24 letters and digits) and its SHA-256.
2. Store the hash, in the SQL editor or through the Supabase connector:
   `insert into private.gsd_setup (code_hash) values ('<the 64 hex characters>') on conflict (one) do update set code_hash = excluded.code_hash, used_at = null, created_at = now();`
3. Open `<app address>#setup=<code>` and choose the new email and password. The code works once.

## Obsidian

On a computer (Chrome or Edge), Settings, Obsidian, "Choose the vault folder" lets the app write its notes into `<vault>/GSD list/` and keep them up to date while it is open. On a phone, "Open in Obsidian" on a task copies the note and hands it to the Obsidian app. The notes are generated, so they are overwritten: add your own thoughts as a note on the task.

Related: [Data guide for Claude sessions](docs/DATA.md)

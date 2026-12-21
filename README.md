---
title: "GSD list"
date: 2026-11-13
tags: [gsd-list]
---

# GSD list

A private to-do list in the style of Todoist, with an Eisenhower matrix (a 2x2 "4 blocks" view and a list view), natural-language dates in English and Japanese, and a note in Obsidian for every task. One owner, two builds from one source:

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
| `supabase/schema.sql` | the whole database: one `docs` table, access rules, write and setup functions |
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

The tests need Python 3, Node, Playwright with Chromium, and a local PostgreSQL 16 (they start a throwaway database and a small stand-in for Supabase). The screen tests also read a seed file of exported documents (`import/seed.json` under the folder named at the top of `test/harness.js`): real task data is kept out of this repository on purpose.

Publishing the standalone app: copy the rebuilt `site/` folder over the `gsd` folder of the repository `taishi-dev/taishi-dev.github.io` and push to `main`. GitHub Pages serves it at `https://taishi-dev.github.io/gsd/` a minute or two later. Devices pick the new version up on their next start and offer a "Reload" button.

Publishing the Claude page: publish `dist/index.html` to the existing artifact, with `dist/README.md` as `README.md`.

## Database

Project `gsd-list` in the Supabase organization `driving-school` (free plan, ref `wwzrgrxdhcjkrobkrxip`). Apply `supabase/schema.sql` as one migration: it is safe to run again, and it only creates things (no drop, no row removal), so the Supabase connector has nothing to ask a confirmation for.

- Only the owner can read or write: every rule goes through `public.gsd_is_owner()`.
- There is exactly one account. Public sign-up is closed by a trigger. The account is created once, in the app, through a one-time setup link (`<app address>#setup=<code>`): the database only stores the SHA-256 of the code.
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

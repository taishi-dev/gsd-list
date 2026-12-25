-- GSD list: database for the standalone app.
-- One owner, one table of documents that mirrors the app's collections
-- (tasks, projects, sections, labels, filters, meta). Safe to run more than once.
-- It only creates things. Rows are never removed from the table: the app hides a document by setting its "deleted" flag,
-- and a task leaves the list by being closed as done or as not needed (see "how a task leaves the list").

create schema if not exists private;   -- not exposed through the API, and no API role may use it

-- ---------------------------------------------------------------- documents
create table if not exists public.docs (
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  constraint docs_pkey primary key (col, id),
  constraint docs_col_ok check (col in ('tasks', 'projects', 'sections', 'labels', 'filters', 'meta')),
  constraint docs_id_ok check (length(id) between 1 and 200),
  constraint docs_data_ok check (jsonb_typeof(data) = 'object')
);
create index if not exists docs_updated_at_idx on public.docs (updated_at);
comment on table public.docs is 'GSD list documents. col = collection, id = document id, data = the document. HOW A TASK LEAVES THE LIST: it is closed with an outcome, never erased. Merge {"checked": true, "closedAs": "done" or "notneeded", "closedWhy": "<one line>"} into data. closedWhy is required for "notneeded" (why it is not needed, also for a duplicate or a mistake) and optional for "done" (the result). completedAt and closedBy are filled in by the database. Never set deleted on a task and never delete a task row: only the owner erases, in the app. "Remove it" or "take it off the list" means: close it with its outcome (a closed task is off his list and stays under Closed). Never switch off, drop or change the triggers and functions that keep this rule, not even for one statement. To reopen a task, merge {"checked": false}. Every closed task has closedAs: if you meet one without it, do not guess an outcome, ask him. HISTORY: a task''s history is the map "log" inside data. Add an entry by merging {"log": {"<new key>": {"at": "<ISO time>", "by": "claude", "text": "<what you did and why>", "link": "<chat or document URL>"}}}. Never rewrite or remove older entries. (An entry sent as a top-level key "log.<key>" is moved into that map for you; the app only reads the map.) An entry that records a close starts with "Done", "Completed", "Not needed" or "Closed" and carries the closing time. REPEATS THAT END: write the end into due.string as a date ("every day until 2026-11-13"), never as "for 3 days" or "until friday": the app reads the wording again on every later day. The end is the last date the task is due ("for 3 days" from the 10th ends on the 12th).';

create or replace function private.gsd_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create or replace trigger docs_touch before insert or update on public.docs
  for each row execute function private.gsd_touch();

-- ---------------------------------------------------------------- how a task leaves the list
-- A task is never just removed. It is closed with an outcome, written next to checked = true and completedAt:
--   closedAs   'done' or 'notneeded'
--   closedWhy  one line: why it is not needed, or (optional) the result when it is done
--   closedBy   'you' (closed in the app) or 'claude' (closed by anything else); filled in here
-- The trigger keeps that true for every writer.
--   The app (the signed-in owner) is never refused, because a refused write would block its queue of changes:
--   a close without closedAs counts as 'done' (older copies of the app send none), and the reason is optional.
--   Everything else (SQL from a Claude session or a scheduled task) is refused unless it says closedAs, gives
--   closedWhy for 'notneeded', and leaves the row in place: it may not set deleted on a task or delete its row.
--   The error text says what to write instead.
--   It also refuses to add a task without "content": that is what a merge aimed at a mistyped id would do.
-- Reopening a task (checked = false) clears closedAs, closedWhy, closedBy and completedAt.
-- A closed task without closedAs was closed before this rule existed. It can still be edited, and labelled later.
-- (All of them were labelled by 25 Dec 2026.)
create or replace function private.gsd_task_close_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  app boolean := (select auth.uid()) is not null;
  is_new boolean := tg_op = 'INSERT';
  was_checked boolean := false;
  is_checked boolean;
  old_as text; old_why text;
  as_ text; why text;
  stay constant text := 'This rule is Taishi''s own: never switch it off, change it or work around it. "Remove it" or "take it off the list" means: close it with its outcome. A closed task is off his list and stays readable under Closed. Only he erases a task, himself, in the app.';
  how constant text := 'To close a task, merge into data: {"checked": true, "closedAs": "done" or "notneeded", "closedWhy": "<one line>"}. closedWhy is required for "notneeded" (why it is not needed) and optional for "done" (the result). Example: {"checked": true, "closedAs": "notneeded", "closedWhy": "Plan changed: taking the train instead"}. completedAt is filled in when left out. The rules are in the comment on table public.docs.';
begin
  if tg_op = 'DELETE' then
    if old.col = 'tasks' and not app then
      raise exception 'GSD list: task rows are never deleted. A task that is not needed (also a duplicate or a mistake) is closed as "notneeded" with the reason. % %', how, stay using errcode = 'P0001';
    end if;
    return old;
  end if;
  if new.col <> 'tasks' then return new; end if;
  if is_new then
    -- "insert ... on conflict do update" reaches this point with the new values only. When the row is already
    -- there, the update that follows is checked instead, with the merged document.
    perform 1 from public.docs d where d.col = new.col and d.id = new.id;
    if found then return new; end if;
    -- A merge aimed at an id that does not exist would add an empty task and leave the real one untouched.
    if not app and coalesce(btrim(new.data ->> 'content'), '') = '' then
      raise exception 'GSD list: there is no task with the id "%", so this would add an empty task and change nothing else. Check the id. (A new task needs "content".)', new.id using errcode = 'P0001';
    end if;
  else
    was_checked := coalesce((old.data -> 'checked') = 'true'::jsonb, false);
    old_as := old.data ->> 'closedAs';
    old_why := nullif(btrim(coalesce(old.data ->> 'closedWhy', '')), '');
  end if;
  if new.deleted and not app and (is_new or not old.deleted) then
    raise exception 'GSD list: a session never erases a task (deleted = true); only the owner does, in the app. A task that is not needed (also a duplicate or a mistake) is closed as "notneeded" with the reason. % %', how, stay using errcode = 'P0001';
  end if;
  is_checked := coalesce((new.data -> 'checked') = 'true'::jsonb, false);
  as_ := new.data ->> 'closedAs';
  why := nullif(btrim(coalesce(new.data ->> 'closedWhy', '')), '');

  -- an open task carries no outcome
  if not is_checked then
    if as_ is not null and not app and (is_new or as_ is distinct from old_as) then
      raise exception 'GSD list: closedAs is set but checked is not true, so the task would stay open. %', how using errcode = 'P0001';
    end if;
    if new.data ?| array['closedAs', 'closedWhy', 'closedBy'] then
      new.data := new.data - 'closedAs' - 'closedWhy' - 'closedBy';
    end if;
    if was_checked and coalesce(new.data ->> 'completedAt', '') <> '' then
      new.data := new.data || jsonb_build_object('completedAt', null);
    end if;
    return new;
  end if;

  -- a closed task
  if as_ is not null and as_ not in ('done', 'notneeded') then
    if not app then
      raise exception 'GSD list: closedAs must be "done" or "notneeded", not "%". %', as_, how using errcode = 'P0001';
    end if;
    as_ := 'done'; new.data := new.data || jsonb_build_object('closedAs', as_);
  end if;
  if as_ is null then
    if not is_new and was_checked and old_as is not null then
      -- the outcome is already recorded and this write leaves it out
      if not app then
        raise exception 'GSD list: the outcome of a closed task cannot be removed. Change closedAs to "done" or "notneeded", or reopen the task with {"checked": false}. %', how using errcode = 'P0001';
      end if;
      as_ := old_as; why := old_why;
      new.data := new.data || jsonb_build_object('closedAs', old_as, 'closedWhy', old.data -> 'closedWhy', 'closedBy', old.data -> 'closedBy');
    elsif app then
      if not is_new then          -- the checkbox of an older copy of the app: it means done
        as_ := 'done'; new.data := new.data || jsonb_build_object('closedAs', as_);
      end if;                     -- a closed task that arrives whole without an outcome (a restored backup) stays as it is
    elsif is_new or not was_checked then
      raise exception 'GSD list: this closes a task without saying whether it is done or not needed. %', how using errcode = 'P0001';
    end if;
  end if;
  -- the line belongs to its outcome: when the outcome changes and no new line comes with it, the old line goes
  if not is_new and was_checked and old_as is not null and as_ is distinct from old_as
     and why is not null and why is not distinct from old_why then
    why := null; new.data := new.data - 'closedWhy';
  end if;
  if as_ = 'notneeded' and why is null and not app
     and not (not is_new and was_checked and old_as = 'notneeded' and old_why is null) then
    raise exception 'GSD list: "notneeded" needs the reason in closedWhy. %', how using errcode = 'P0001';
  end if;
  if as_ is not null then
    if is_new then
      if coalesce(new.data ->> 'closedBy', '') not in ('you', 'claude') then
        new.data := new.data || jsonb_build_object('closedBy', case when app then 'you' else 'claude' end);
      end if;
    elsif not was_checked or old_as is distinct from as_ then
      new.data := new.data || jsonb_build_object('closedBy', case when app then 'you' else 'claude' end);
    end if;
  end if;
  if coalesce(new.data ->> 'completedAt', '') = '' then
    new.data := new.data || jsonb_build_object('completedAt', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  end if;
  return new;
end $$;
create or replace trigger docs_close_guard before insert or update or delete on public.docs
  for each row execute function private.gsd_task_close_guard();
-- "always": the rule also fires for a session that sets session_replication_role (see "the rule stays on" at the end).
alter table public.docs enable always trigger docs_close_guard;

-- ---------------------------------------------------------------- the single owner
create table if not exists private.gsd_owner (
  one boolean primary key default true check (one),
  user_id uuid not null,
  created_at timestamptz not null default now()
);
-- One-time setup code (only its SHA-256 is stored). Whoever holds an unused code may set the owner's sign-in, once.
create table if not exists private.gsd_setup (
  one boolean primary key default true check (one),
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create or replace function public.gsd_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.gsd_owner o where o.user_id = (select auth.uid()));
$$;
grant execute on function public.gsd_is_owner() to authenticated;

alter table public.docs enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = 'docs_owner_select') then
    create policy docs_owner_select on public.docs for select to authenticated using ((select public.gsd_is_owner()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = 'docs_owner_insert') then
    create policy docs_owner_insert on public.docs for insert to authenticated with check ((select public.gsd_is_owner()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'docs' and policyname = 'docs_owner_update') then
    create policy docs_owner_update on public.docs for update to authenticated using ((select public.gsd_is_owner())) with check ((select public.gsd_is_owner()));
  end if;
end $$;
-- Row level security is the gate: the policies above exist for signed-in users only, so nobody else gets a single row.
grant select, insert, update on public.docs to authenticated;

-- Live updates for the owner's devices.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- ---------------------------------------------------------------- writes
-- Deep merge: objects merge key by key, everything else (arrays, strings, numbers, null) replaces.
create or replace function public.gsd_jsonb_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  k text; v jsonb; res jsonb;
begin
  if a is null or b is null or jsonb_typeof(a) <> 'object' or jsonb_typeof(b) <> 'object' then
    return coalesce(b, a);
  end if;
  res := a;
  for k, v in select * from jsonb_each(b) loop
    if jsonb_typeof(v) = 'object' and jsonb_typeof(res -> k) = 'object' then
      res := res || jsonb_build_object(k, public.gsd_jsonb_merge(res -> k, v));
    else
      res := res || jsonb_build_object(k, v);
    end if;
  end loop;
  return res;
end $$;

-- Applies a list of writes in order, in one transaction, as the signed-in owner (row level security applies).
-- ops: [{ "op": "set" | "update" | "remove", "col": "...", "id": "...", "data": {...} }]
-- "remove" hides a document (deleted = true) and keeps the row, so every device learns about it.
-- Returns { rows: [the resulting documents], rejected: [{ i, reason }] }.
create or replace function public.gsd_apply(ops jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  o jsonb; r public.docs%rowtype; i int := -1;
  c text; d text; kind text; body jsonb;
  rows jsonb := '[]'::jsonb; rejected jsonb := '[]'::jsonb;
begin
  if ops is null or jsonb_typeof(ops) <> 'array' then
    raise exception 'ops must be an array' using errcode = '22023';
  end if;
  for o in select * from jsonb_array_elements(ops) loop
    i := i + 1;
    c := o ->> 'col'; d := o ->> 'id'; kind := o ->> 'op'; body := o -> 'data';
    if c is null or c not in ('tasks', 'projects', 'sections', 'labels', 'filters', 'meta')
       or d is null or length(d) < 1 or length(d) > 200
       or kind is null or kind not in ('set', 'update', 'remove')
       or (kind <> 'remove' and (body is null or jsonb_typeof(body) <> 'object')) then
      rejected := rejected || jsonb_build_object('i', i, 'reason', 'invalid');
      continue;
    end if;
    if kind = 'set' then
      insert into public.docs as t (col, id, data, deleted) values (c, d, body, false)
        on conflict (col, id) do update set data = excluded.data, deleted = false
        returning t.* into r;
    elsif kind = 'update' then
      update public.docs t set data = public.gsd_jsonb_merge(t.data, body)
        where t.col = c and t.id = d and not t.deleted
        returning t.* into r;
      if not found then
        select t.* into r from public.docs t where t.col = c and t.id = d;
        if not found then
          if c = 'meta' then
            insert into public.docs as t (col, id, data, deleted) values (c, d, body, false)
              on conflict (col, id) do update set data = public.gsd_jsonb_merge(t.data, excluded.data), deleted = false
              returning t.* into r;
          else
            rejected := rejected || jsonb_build_object('i', i, 'reason', 'missing');
            continue;
          end if;
        end if;
        -- when the row is a tombstone, the removal wins: the tombstone is returned unchanged
      end if;
    else
      update public.docs t set deleted = true where t.col = c and t.id = d and not t.deleted returning t.* into r;
      if not found then
        select t.* into r from public.docs t where t.col = c and t.id = d;
        if not found then continue; end if;
      end if;
    end if;
    rows := rows || jsonb_build_object('col', r.col, 'id', r.id, 'data', r.data, 'deleted', r.deleted, 'updated_at', r.updated_at);
  end loop;
  return jsonb_build_object('rows', rows, 'rejected', rejected);
end $$;
grant execute on function public.gsd_apply(jsonb) to authenticated;
grant execute on function public.gsd_jsonb_merge(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------- history entries
-- A task's history is the map "log" inside data: {"<key>": {"at", "by", "text", "link"}}, one entry per key.
-- Some writers send an entry as a top-level key "log.<key>" instead (the dotted path of other databases). The app
-- does not look there, so such an entry was stored but never shown (this happened to 26 entries in December 2026).
-- This trigger moves an entry sent that way into the map, merged like any other write, on every write to a task.
-- So both forms end in the same place, and entries stored the old way move at the next write to their task.
-- Nothing is dropped: a value that is not an object, a key without a name ("log.") and a "log" that is not a map
-- are left exactly as they were sent.
-- Its name sorts before docs_close_guard on purpose: triggers of one kind fire in the order of their names, so the
-- rule about closing always sees the final document.
create or replace function private.gsd_log_fold() returns trigger
language plpgsql set search_path = '' as $$
declare
  src jsonb := new.data;
  lg jsonb;
  k text; v jsonb;
  moved boolean := false;
begin
  if new.col <> 'tasks' or src is null or jsonb_typeof(src) <> 'object' then return new; end if;
  lg := src -> 'log';
  if lg is null or jsonb_typeof(lg) = 'null' then
    lg := '{}'::jsonb;
  elsif jsonb_typeof(lg) <> 'object' then
    return new;
  end if;
  for k, v in select e.key, e.value from jsonb_each(src) e
              where left(e.key, 4) = 'log.' and length(e.key) > 4 and jsonb_typeof(e.value) = 'object'
              order by e.key loop
    lg := public.gsd_jsonb_merge(lg, jsonb_build_object(substr(k, 5), v));
    new.data := new.data - k;
    moved := true;
  end loop;
  if moved then new.data := new.data || jsonb_build_object('log', lg); end if;
  return new;
end $$;
create or replace trigger docs_b_log_fold before insert or update on public.docs
  for each row execute function private.gsd_log_fold();

-- ---------------------------------------------------------------- sign-in setup
-- Tells the sign-in screen whether the owner account exists yet. Nothing else is revealed.
create or replace function public.gsd_setup_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('owner', exists (select 1 from private.gsd_owner), 'open', exists (select 1 from private.gsd_setup s where s.used_at is null));
$$;
grant execute on function public.gsd_setup_state() to anon, authenticated;

-- No public sign-ups: an account can only be created by gsd_claim_owner below.
create or replace function private.gsd_guard_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('gsd.claiming', true), '') <> '1' then
    raise exception 'Sign-ups are closed for this app.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create or replace trigger gsd_guard_signup before insert on auth.users
  for each row execute function private.gsd_guard_signup();

-- Sets the sign-in of the one owner. Needs an unused one-time setup code, and uses it up.
-- First use creates the account. A later use (after a new code was stored, see README, "Forgotten password")
-- gives the same account a new email and password, so every task stays where it is.
-- The password is hashed here with bcrypt; it is never stored or logged in plain text.
create or replace function public.gsd_claim_owner(p_email text, p_password text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_hash text;
begin
  perform pg_advisory_xact_lock(hashtext('gsd_claim_owner'));
  select s.code_hash into v_hash from private.gsd_setup s where s.used_at is null;
  if v_hash is null or p_code is null or v_hash <> encode(sha256(convert_to(p_code, 'UTF8')), 'hex') then
    raise exception 'This setup link is not valid or was already used. Sign in, or ask Claude for a new link.' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = 'P0001';
  end if;
  if p_password is null or length(p_password) < 8 then
    raise exception 'Use a password with at least 8 characters.' using errcode = 'P0001';
  end if;
  if octet_length(p_password) > 72 then
    raise exception 'Use a password with at most 72 characters.' using errcode = 'P0001';
  end if;
  select o.user_id into v_uid from private.gsd_owner o;
  if v_uid is not null and exists (select 1 from auth.users u where u.id = v_uid) then
    update auth.users u set email = v_email, encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
        email_confirmed_at = coalesce(u.email_confirmed_at, now()), updated_at = now()
      where u.id = v_uid;
    update auth.identities i set identity_data = i.identity_data || jsonb_build_object('email', v_email, 'email_verified', true), updated_at = now()
      where i.user_id = v_uid and i.provider = 'email';
  else
    v_uid := gen_random_uuid();
    perform set_config('gsd.claiming', '1', true);
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', v_email,
        extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
        '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), v_uid, v_uid::text,
        jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
        'email', now(), now(), now());
    perform set_config('gsd.claiming', '', true);
    insert into private.gsd_owner (user_id) values (v_uid)
      on conflict (one) do update set user_id = excluded.user_id, created_at = now();
  end if;
  update private.gsd_setup s set used_at = now() where s.one;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.gsd_claim_owner(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- hardening
-- The private tables are only reached through the functions above.
alter table private.gsd_owner enable row level security;
alter table private.gsd_setup enable row level security;

-- ---------------------------------------------------------------- the rule stays on
-- On 25 Dec 2026 a Claude session switched docs_close_guard off for one statement and hid every closed task.
-- Since then an event trigger refuses any command that leaves that trigger switched off, changed or removed, and the
-- trigger itself fires always. He is not affected: he erases a task in the app, which the rule never refuses.
-- This section comes last on purpose: everything above has to exist before the lock looks for it.
create or replace function private.gsd_guard_lock() returns event_trigger
language plpgsql set search_path = '' as $$
begin
  -- a harmless way to check that the lock is active: set gsd.lock_selftest to 'on' for one transaction, run any
  -- schema command (a comment will do) and see this refusal
  if coalesce(current_setting('gsd.lock_selftest', true), '') = 'on' then
    raise exception 'GSD list: lock self-test. The lock is active.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'docs' and t.tgname = 'docs_close_guard' and not t.tgisinternal
      and t.tgenabled in ('O', 'A')      -- switched on
      and t.tgtype = 31                  -- before insert or update or delete, for each row
      and t.tgqual is null               -- no "when" that would let rows through
      and t.tgfoid = pg_catalog.to_regprocedure('private.gsd_task_close_guard()')
  ) then
    raise exception 'GSD list: this command would leave the rule "docs_close_guard" on public.docs switched off, changed or removed, so it is refused. The rule is Taishi''s own (21 Dec 2026): a session never erases a task, it closes it as "done" or "notneeded". Do not look for another way around it. If he asked you to remove or erase tasks: close them with their outcome (a closed task is off his list and stays under Closed), or tell him that only he erases, himself, in the app.' using errcode = 'P0001';
  end if;
end $$;
do $$ begin
  if not exists (select 1 from pg_catalog.pg_event_trigger where evtname = 'gsd_guard_lock') then
    create event trigger gsd_guard_lock on ddl_command_end execute function private.gsd_guard_lock();
  end if;
end $$;

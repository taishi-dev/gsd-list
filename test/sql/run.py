#!/usr/bin/env python3
"""Runs supabase/schema.sql against a throwaway local Postgres with a small Supabase stand-in,
then checks access rules, writes, merging, the one-time owner setup, and how a task leaves the list."""
import json, os, re, shutil, subprocess, sys, hashlib, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PGDIR = '/var/lib/postgresql/gsd-test'
BIN = '/usr/lib/postgresql/16/bin'
PORT = '54329'
failed = 0


def sh(cmd, check=True, **kw):
    return subprocess.run(cmd, shell=True, check=check, capture_output=True, text=True, **kw)


def as_pg(cmd):
    return sh("runuser -u postgres -- bash -c " + json.dumps(cmd), check=False)


def psql(sql, role=None, sub=None, db='gsd'):
    pre = ''
    if sub:
        pre += "select set_config('request.jwt.claims', '%s', false);" % json.dumps({'sub': sub, 'role': role or 'authenticated'})
    if role:
        pre += 'set role %s;' % role
    p = subprocess.run(['runuser', '-u', 'postgres', '--', BIN + '/psql', '-h', PGDIR, '-p', PORT, '-d', db, '-At', '-v', 'ON_ERROR_STOP=1', '-q', '-c', pre + sql],
                       capture_output=True, text=True)
    out = p.stdout.strip().split('\n')
    if sub and out:
        out = out[1:]            # drop the set_config echo
    return ('\n'.join(out).strip(), p.stderr.strip(), p.returncode)


def check(label, ok, extra=''):
    global failed
    if not ok:
        failed += 1
    print(('ok   ' if ok else 'FAIL ') + label + (('  ' + str(extra)[:300]) if extra and not ok else ''))


def main():
    as_pg(f"{BIN}/pg_ctl -D {PGDIR}/data stop -m immediate")
    shutil.rmtree(PGDIR, ignore_errors=True)
    os.makedirs(PGDIR, exist_ok=True)
    sh(f"chown -R postgres:postgres {PGDIR} && chmod 755 {PGDIR}")
    r = as_pg(f"{BIN}/initdb -D {PGDIR}/data -U postgres --auth=trust >/dev/null && {BIN}/pg_ctl -D {PGDIR}/data -o '-p {PORT} -k {PGDIR} -c listen_addresses=' -l {PGDIR}/log -w start")
    if r.returncode != 0:
        print('could not start postgres', r.stdout, r.stderr); sys.exit(2)
    try:
        run()
    finally:
        as_pg(f"{BIN}/pg_ctl -D {PGDIR}/data stop -m fast")
    print((str(failed) + ' check(s) FAILED') if failed else 'all checks passed')
    sys.exit(1 if failed else 0)


def run_file(path, db='gsd'):
    p = subprocess.run(['runuser', '-u', 'postgres', '--', BIN + '/psql', '-h', PGDIR, '-p', PORT, '-d', db, '-v', 'ON_ERROR_STOP=1', '-q', '-f', path], capture_output=True, text=True)
    return p.returncode, p.stderr.strip()


def run():
    out, err, rc = psql('create database gsd', db='postgres')
    for f in ['test/sql/supabase_stub.sql', 'supabase/schema.sql', 'supabase/schema.sql', 'supabase/import.sql']:
        tmp = os.path.join(PGDIR, os.path.basename(f)); shutil.copy(os.path.join(ROOT, f), tmp); os.chmod(tmp, 0o644)
        rc, err = run_file(tmp)
        check('runs: ' + f, rc == 0, err)

    OWNER = '11111111-1111-4111-8111-111111111111'   # replaced by the real id after the claim
    OTHER = '22222222-2222-4222-8222-222222222222'

    # ---- before setup
    out, err, rc = psql('select count(*) from public.docs', role='anon')
    check('anon cannot read documents', out == '0' or (rc != 0 and 'permission denied' in err), out + err)
    out, err, rc = psql("select public.gsd_setup_state()", role='anon')
    check('setup state before setup', json.loads(out) == {'owner': False, 'open': False}, out)
    out, err, rc = psql("insert into auth.users (id, email) values (gen_random_uuid(), 'stranger@example.com')", role='supabase_auth_admin')
    check('public sign-up is blocked', rc != 0 and 'Sign-ups are closed' in err, err)
    out, err, rc = psql("select public.gsd_claim_owner('me@example.com', 'correct horse battery', 'nope')", role='anon')
    check('claim without a setup code fails', rc != 0 and 'setup link is not valid' in err, err)

    code = 'S3tupCodeForTests_0123456789abcdef'
    psql("insert into private.gsd_setup (code_hash) values ('%s')" % hashlib.sha256(code.encode()).hexdigest())
    out, err, rc = psql("select public.gsd_setup_state()", role='anon')
    check('setup state when open', json.loads(out) == {'owner': False, 'open': True}, out)
    out, err, rc = psql("select public.gsd_claim_owner('me@example.com', 'correct horse battery', 'wrong-code')", role='anon')
    check('wrong setup code fails', rc != 0 and 'setup link is not valid' in err, err)
    out, err, rc = psql("select public.gsd_claim_owner('not-an-email', 'correct horse battery', '%s')" % code, role='anon')
    check('bad email fails', rc != 0 and 'valid email' in err, err)
    out, err, rc = psql("select public.gsd_claim_owner('me@example.com', 'short', '%s')" % code, role='anon')
    check('short password fails', rc != 0 and 'at least 8' in err, err)
    out, err, rc = psql("select count(*) from auth.users")
    check('failed claims leave no account', out == '0', out)
    out, err, rc = psql("select public.gsd_claim_owner('  Me@Example.com ', 'correct horse battery', '%s')" % code, role='anon')
    check('claim with the code works', rc == 0 and json.loads(out) == {'ok': True}, out + err)
    out, err, rc = psql("select u.id, u.email, u.aud, u.role, u.email_confirmed_at is not null, u.confirmed_at is not null, u.encrypted_password = extensions.crypt('correct horse battery', u.encrypted_password), u.encrypted_password like '$2a$10$%', u.confirmation_token = '' and u.recovery_token = '' and u.email_change = '' and u.email_change_token_new = '', i.provider, i.provider_id = u.id::text, i.email, i.identity_data ->> 'sub' = u.id::text from auth.users u join auth.identities i on i.user_id = u.id")
    row = out.split('|')
    check('account row is what the sign-in service expects', len(row) == 13 and row[1:] == ['me@example.com', 'authenticated', 'authenticated', 't', 't', 't', 't', 't', 'email', 't', 'me@example.com', 't'], out)
    OWNER = row[0]
    out, err, rc = psql("select (select count(*) from private.gsd_owner where user_id = '%s'), (select count(*) from private.gsd_setup where used_at is not null)" % OWNER)
    check('owner recorded, setup code used up', out == '1|1', out)
    out, err, rc = psql("select public.gsd_setup_state()", role='anon')
    check('setup state after claim', json.loads(out) == {'owner': True, 'open': False}, out)
    out, err, rc = psql("select public.gsd_claim_owner('two@example.com', 'another password', '%s')" % code, role='anon')
    check('a used code cannot be used again', rc != 0 and 'not valid or was already used' in err, err)
    out, err, rc = psql("insert into auth.users (id, email) values (gen_random_uuid(), 'stranger@example.com')", role='supabase_auth_admin')
    check('public sign-up still blocked after setup', rc != 0 and 'Sign-ups are closed' in err, err)

    # ---- writes as the owner
    def apply(ops, sub=OWNER, role='authenticated'):
        out, err, rc = psql("select public.gsd_apply('%s'::jsonb)" % json.dumps(ops).replace("'", "''"), role=role, sub=sub)
        return (json.loads(out) if rc == 0 and out else None), err

    res, err = apply([{'op': 'set', 'col': 'tasks', 'id': 't1', 'data': {'content': "Book flight to Boston", 'priority': 1, 'labels': ['a', 'b'], 'due': {'date': '2026-11-20', 'time': None, 'string': '', 'recurring': False}, 'eis': None}},
                      {'op': 'set', 'col': 'meta', 'id': 'settings', 'data': {'layouts': {'today': 'board'}, 'sorts': {}, 'urgentDays': 7}}])
    check('owner can set documents', res and len(res['rows']) == 2 and res['rejected'] == [] and res['rows'][0]['data']['content'] == 'Book flight to Boston', err)
    t0 = res['rows'][0]['updated_at'] if res else ''
    time.sleep(0.02)
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 't1', 'data': {'priority': 2, 'labels': ['c'], 'due': None, 'eis': {'important': True, 'urgent': 'yes'}}},
                      {'op': 'update', 'col': 'meta', 'id': 'settings', 'data': {'layouts': {'inbox': 'list'}, 'sorts': {'today': 'name'}}}])
    d = res['rows'][0]['data'] if res else {}
    check('update merges fields, replaces arrays, keeps the rest', res and d == {'content': 'Book flight to Boston', 'priority': 2, 'labels': ['c'], 'due': None, 'eis': {'important': True, 'urgent': 'yes'}}, json.dumps(res) + err)
    check('nested objects merge key by key', res and res['rows'][1]['data'] == {'layouts': {'today': 'board', 'inbox': 'list'}, 'sorts': {'today': 'name'}, 'urgentDays': 7}, json.dumps(res))
    check('updated_at moves forward', res and res['rows'][0]['updated_at'] > t0, (t0, res and res['rows'][0]['updated_at']))
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 't1', 'data': {'eis': {'reason': 'Price goes up'}, 'due': {'date': '2026-12-01'}}}])
    check('object replaces null, object merges into object', res and res['rows'][0]['data']['eis'] == {'important': True, 'urgent': 'yes', 'reason': 'Price goes up'} and res['rows'][0]['data']['due'] == {'date': '2026-12-01'}, json.dumps(res))
    res, err = apply([{'op': 'update', 'col': 'meta', 'id': 'sync', 'data': {'gone': {'x1': True}}}, {'op': 'update', 'col': 'meta', 'id': 'sync', 'data': {'gone': {'x2': True}}}])
    check('update creates a missing meta document, then merges', res and res['rows'][1]['data'] == {'gone': {'x1': True, 'x2': True}}, json.dumps(res) + err)
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 'nope', 'data': {'priority': 1}}])
    check('update of a missing task is rejected, not created', res and res['rows'] == [] and res['rejected'] == [{'i': 0, 'reason': 'missing'}], json.dumps(res))
    res, err = apply([{'op': 'remove', 'col': 'tasks', 'id': 't1'}])
    check('delete leaves a tombstone', res and res['rows'][0]['deleted'] is True and res['rows'][0]['data']['content'] == 'Book flight to Boston', json.dumps(res))
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 't1', 'data': {'priority': 4}}])
    check('update after delete: the delete wins', res and res['rows'][0]['deleted'] is True and res['rows'][0]['data']['priority'] == 2, json.dumps(res))
    res, err = apply([{'op': 'remove', 'col': 'tasks', 'id': 't1'}, {'op': 'remove', 'col': 'tasks', 'id': 'never-existed'}])
    check('delete twice is harmless', res and len(res['rows']) == 1 and res['rejected'] == [], json.dumps(res))
    res, err = apply([{'op': 'set', 'col': 'tasks', 'id': 't1', 'data': {'content': 'Back again'}}])
    check('set after delete brings the document back (undo)', res and res['rows'][0]['deleted'] is False and res['rows'][0]['data'] == {'content': 'Back again'}, json.dumps(res))
    res, err = apply([{'op': 'set', 'col': 'nope', 'id': 'a', 'data': {}}, {'op': 'set', 'col': 'tasks', 'id': '', 'data': {}}, {'op': 'set', 'col': 'tasks', 'id': 'a', 'data': [1]}, {'op': 'zap', 'col': 'tasks', 'id': 'a'}, {'op': 'set', 'col': 'tasks', 'id': 'ok1', 'data': {'content': "It's fine: 日本語 \"quoted\" \\ back"}}])
    check('invalid writes are rejected one by one, valid ones go through', res and [x['i'] for x in res['rejected']] == [0, 1, 2, 3] and len(res['rows']) == 1 and res['rows'][0]['data']['content'] == "It's fine: 日本語 \"quoted\" \\ back", json.dumps(res) + err)
    out, err, rc = psql("select col, id, deleted from public.docs order by col, id", role='authenticated', sub=OWNER)
    check('owner reads documents', out.split('\n') == ['meta|settings|f', 'meta|sync|f', 'tasks|ok1|f', 'tasks|t1|f'], out + err)

    # ---- everyone else
    out, err, rc = psql("select count(*) from public.docs", role='authenticated', sub=OTHER)
    check('another signed-in account sees nothing', out == '0', out + err)
    res, err = apply([{'op': 'set', 'col': 'tasks', 'id': 'evil', 'data': {'content': 'x'}}], sub=OTHER)
    check('another account cannot write', res is None and 'row-level security' in err, err)
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 't1', 'data': {'content': 'hacked'}}, {'op': 'remove', 'col': 'tasks', 'id': 't1'}], sub=OTHER)
    out, _, _ = psql("select data ->> 'content', deleted from public.docs where col = 'tasks' and id = 't1'")
    check('another account cannot change or delete', out == 'Back again|f', out + ' ' + json.dumps(res) + err)
    out, err, rc = psql("select public.gsd_apply('[{\"op\":\"set\",\"col\":\"tasks\",\"id\":\"anon1\",\"data\":{}}]'::jsonb)", role='anon')
    out2, _, _ = psql("select count(*) from public.docs where id = 'anon1'")
    check('anon cannot write through gsd_apply', rc != 0 and out2 == '0', err + out2)
    out, err, rc = psql("select public.gsd_is_owner()", role='anon')
    check('anon is never the owner', out == 'f', out + err)
    out, err, rc = psql("select * from private.gsd_owner", role='authenticated', sub=OWNER)
    check('private tables are not readable through the API roles', rc != 0 and 'permission denied' in err, err)
    out, err, rc = psql("update public.docs set data = '{}' where true", role='authenticated', sub=OTHER)
    out2, _, _ = psql("select count(*) from public.docs where data = '{}'::jsonb")
    check('direct table update by another account changes nothing', out2 == '0', out2 + err)
    out, err, rc = psql("select tablename from pg_publication_tables where pubname = 'supabase_realtime'")
    check('table is published for live updates', out == 'docs', out)

    # ---- the example in docs/DATA.md (how a Claude session leaves a trail) must really work
    doc = open(os.path.join(ROOT, 'docs/DATA.md'), encoding='utf-8').read()
    ex = doc[doc.index('update public.docs\nset data = public.gsd_jsonb_merge(data, jsonb_build_object('):]
    ex = ex[:ex.index('```')].replace("'<id>'", "'t1'")
    out, err, rc = psql(ex)
    out2, _, _ = psql("select data ->> 'status', (select count(*) from jsonb_object_keys(data -> 'log')), data -> 'story' ->> 'by', (data -> 'story' ->> 'at') ~ '^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z$', data ->> 'content' from public.docs where col = 'tasks' and id = 't1'")
    check('the documented way to leave a trail works', rc == 0 and out2 == 'waiting|1|claude|t|Back again', out2 + err)

    # ---- forgotten password: a new code lets the same account set a new email and password, the tasks stay
    code2 = 'SecondSetupCode_abcdefghijklmnop'
    out, err, rc = psql("insert into private.gsd_setup (code_hash) values ('%s') on conflict (one) do update set code_hash = excluded.code_hash, used_at = null, created_at = now()" % hashlib.sha256(code2.encode()).hexdigest())
    out, err, rc = psql("select public.gsd_setup_state()", role='anon')
    check('a new code reopens setup', json.loads(out) == {'owner': True, 'open': True}, out)
    out, err, rc = psql("select public.gsd_claim_owner('new@example.com', 'a fresh password', '%s')" % code2, role='anon')
    check('the new code sets a new email and password', rc == 0 and json.loads(out) == {'ok': True}, out + err)
    out, err, rc = psql("select u.id, u.email, u.encrypted_password = extensions.crypt('a fresh password', u.encrypted_password), u.encrypted_password = extensions.crypt('correct horse battery', u.encrypted_password), i.email, (select count(*) from auth.users), (select count(*) from auth.identities) from auth.users u join auth.identities i on i.user_id = u.id")
    check('it is still the same single account, with the new sign-in only', out == OWNER + '|new@example.com|t|f|new@example.com|1|1', out)
    out, err, rc = psql("select count(*) from public.docs where not deleted", role='authenticated', sub=OWNER)
    check('the account still sees its documents', out == '4', out + err)
    out, err, rc = psql("select public.gsd_claim_owner('x@example.com', 'whatever pass', '%s')" % code2, role='anon')
    check('and that code is used up too', rc != 0 and 'not valid or was already used' in err, err)

    # ---- one-time import
    tok = 'import-token-for-tests'
    docs = [{'col': 'tasks', 'id': 'i%d' % n, 'data': {'content': 'Imported %d 日本語' % n, 'order': n + 0.5, 'comments': [{'id': 'c', 'content': "a 'quote'"}], 'eis': None}} for n in range(30)]
    out, err, rc = psql("select public.gsd_import('%s', '%s'::jsonb)" % (tok, json.dumps(docs).replace("'", "''")), role='anon')
    check('import without a token row fails', rc != 0 and 'Import is closed' in err, err)
    psql("insert into private.gsd_import_token (token_hash, expires_at) values ('%s', now() + interval '1 hour')" % hashlib.sha256(tok.encode()).hexdigest())
    out, err, rc = psql("select public.gsd_import('bad', '[]'::jsonb)", role='anon')
    check('import with a wrong token fails', rc != 0 and 'Import is closed' in err, err)
    out, err, rc = psql("select public.gsd_import('%s', '%s'::jsonb)" % (tok, json.dumps(docs).replace("'", "''")), role='anon')
    check('import with the token works', rc == 0 and json.loads(out) == {'imported': 30}, out + err)
    out, err, rc = psql("select public.gsd_import_dump('%s')" % tok, role='anon')
    dump = {(d['col'], d['id']): d['data'] for d in json.loads(out)} if rc == 0 else {}
    check('dump returns exactly what was imported', all(dump.get((d['col'], d['id'])) == d['data'] for d in docs) and len(dump) == 34, str(len(dump)) + err)
    psql("update private.gsd_import_token set expires_at = now() - interval '1 second'")
    out, err, rc = psql("select public.gsd_import_dump('%s')" % tok, role='anon')
    check('expired token fails', rc != 0 and 'Import is closed' in err, err)
    tmp = os.path.join(PGDIR, 'import_done.sql'); shutil.copy(os.path.join(ROOT, 'supabase/import_done.sql'), tmp); os.chmod(tmp, 0o644)
    rc, err = run_file(tmp)
    out, err2, rc2 = psql("select count(*) from pg_proc where proname like 'gsd_import%'")
    check('import door closes', rc == 0 and out == '0', err + out)
    out, err, rc = psql("select count(*) from public.docs where not deleted", role='authenticated', sub=OWNER)
    check('owner sees imported documents', out == '34', out + err)

    # ---- how a task leaves the list: closed as done or as not needed, never just gone
    ISO = r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$'
    q = lambda o: json.dumps(o).replace("'", "''")

    def row(i, col='tasks'):
        out, _, _ = psql("select jsonb_build_object('d', data, 'x', deleted)::text from public.docs where col = '%s' and id = '%s'" % (col, i))
        return json.loads(out) if out else None

    def merge(i, patch):            # the plain form a Claude session uses (no signed-in user)
        return psql("update public.docs set data = public.gsd_jsonb_merge(data, '%s'::jsonb) where col = 'tasks' and id = '%s'" % (q(patch), i))

    def upsert(i, patch):           # the form unattended sessions use
        return psql("insert into public.docs (col, id, data) values ('tasks', '%s', '%s'::jsonb) on conflict (col, id) do update set data = public.gsd_jsonb_merge(public.docs.data, excluded.data)" % (i, q(patch)))

    out, err, rc = psql("select count(*) from pg_trigger where tgrelid = 'public.docs'::regclass and tgname = 'docs_close_guard' and not tgisinternal")
    check('the rule is installed once', out == '1', out + err)

    # a session adds and closes tasks
    out, err, rc = psql("insert into public.docs (col, id, data) values ('tasks', 'c1', '%s'), ('tasks', 'c2', '%s')" % (q({'content': 'Call the bank', 'checked': False}), q({'content': 'No checked field'})))
    out2, err2, rc2 = upsert('c5', {'content': 'New from the morning triage', 'checked': False, 'completedAt': None})
    check('a session adds open tasks', rc == 0 and rc2 == 0 and row('c1')['d'] == {'content': 'Call the bank', 'checked': False} and row('c2')['d'] == {'content': 'No checked field'} and row('c5')['d']['completedAt'] is None, err + err2)
    out, err, rc = upsert('c1-typo', {'checked': True, 'closedAs': 'done', 'closedWhy': 'Sent it'})
    out2, err2, rc2 = psql("insert into public.docs (col, id, data) values ('tasks', 'c9', '%s')" % q({'content': '   ', 'checked': False}))
    check('a merge aimed at an id that does not exist is refused instead of adding an empty task', rc != 0 and 'there is no task with the id "c1-typo"' in err and row('c1-typo') is None and rc2 != 0 and 'A new task needs "content"' in err2 and row('c9') is None, err + err2)
    out, err, rc = psql("insert into public.docs (col, id, data) values ('projects', 'p-new', '%s')" % q({'name': 'A new project'}))
    check('... and only tasks need content', rc == 0 and row('p-new', 'projects')['d'] == {'name': 'A new project'}, err)
    out, err, rc = merge('c1', {'checked': True, 'completedAt': '2026-12-21T01:00:00.000Z'})
    check('a session cannot close a task without an outcome', rc != 0 and 'without saying whether it is done or not needed' in err and '"closedAs": "notneeded"' in err and row('c1')['d'] == {'content': 'Call the bank', 'checked': False}, err)
    out, err, rc = upsert('c1', {'checked': True})
    check('... nor with the merge form unattended sessions use', rc != 0 and 'without saying' in err and row('c1')['d']['checked'] is False, err)
    out, err, rc = psql("insert into public.docs (col, id, data) values ('tasks', 'c3', '%s')" % q({'content': 'Born closed', 'checked': True}))
    check('... nor add a task that is already closed without one', rc != 0 and 'without saying' in err and row('c3') is None, err)
    out, err, rc = merge('c1', {'checked': True, 'closedAs': 'cancelled', 'closedWhy': 'x'})
    check('closedAs must be done or notneeded', rc != 0 and 'must be "done" or "notneeded", not "cancelled"' in err, err)
    out, err, rc = merge('c1', {'closedAs': 'done'})
    check('closedAs without checked is refused', rc != 0 and 'checked is not true' in err, err)
    out, err, rc = merge('c1', {'checked': True, 'closedAs': 'notneeded'})
    check('not needed needs a reason', rc != 0 and 'needs the reason in closedWhy' in err, err)
    out, err, rc = merge('c1', {'checked': True, 'closedAs': 'notneeded', 'closedWhy': '   '})
    check('... and a blank one does not count', rc != 0 and 'needs the reason in closedWhy' in err and row('c1')['d']['checked'] is False, err)
    out, err, rc = upsert('c1', {'checked': True, 'closedAs': 'notneeded', 'closedWhy': 'Plan changed: taking the train instead'})
    d = row('c1')['d']
    check('a session closes a task as not needed, with the reason', rc == 0 and d.get('checked') is True and d.get('closedAs') == 'notneeded' and d.get('closedWhy') == 'Plan changed: taking the train instead' and d.get('closedBy') == 'claude' and re.match(ISO, d.get('completedAt') or ''), json.dumps(d) + err)
    out, err, rc = merge('c2', {'checked': True, 'completedAt': '2026-12-20T03:00:00.000Z', 'closedAs': 'done'})
    d = row('c2')['d']
    check('a session closes a task as done, the result line is optional', rc == 0 and d.get('closedAs') == 'done' and d.get('closedBy') == 'claude' and d.get('completedAt') == '2026-12-20T03:00:00.000Z' and 'closedWhy' not in d, json.dumps(d) + err)

    # later changes to a closed task
    out, err, rc = upsert('c1', {'log': {'k1': {'at': '2026-12-21T01:10:00.000Z', 'by': 'claude', 'text': 'Told him why'}}})
    d = row('c1')['d']
    check('a closed task can still be edited', rc == 0 and d['log']['k1']['text'] == 'Told him why' and d['closedAs'] == 'notneeded' and d['closedBy'] == 'claude', json.dumps(d) + err)
    out, err, rc = upsert('c1', {'checked': True, 'status': None})
    check('writing checked again on a closed task changes nothing', rc == 0 and row('c1')['d']['closedAs'] == 'notneeded', err)
    out, err, rc = merge('c1', {'closedAs': None})
    check('the outcome cannot be removed', rc != 0 and 'cannot be removed' in err and row('c1')['d']['closedAs'] == 'notneeded', err)
    out, err, rc = merge('c2', {'closedWhy': 'Paid at the counter'})
    out2, err2, rc2 = merge('c2', {'closedAs': 'notneeded'})
    check('changing done to not needed needs its own reason', rc == 0 and rc2 != 0 and 'needs the reason' in err2 and row('c2')['d']['closedAs'] == 'done' and row('c2')['d']['closedWhy'] == 'Paid at the counter', err + err2)
    out, err, rc = merge('c2', {'closedAs': 'notneeded', 'closedWhy': 'Someone else did it'})
    d = row('c2')['d']
    check('... and works with one', rc == 0 and d['closedAs'] == 'notneeded' and d['closedWhy'] == 'Someone else did it' and d['completedAt'] == '2026-12-20T03:00:00.000Z', json.dumps(d) + err)
    out, err, rc = merge('c2', {'closedAs': 'done'})
    d = row('c2')['d']
    check('changing not needed to done drops the old reason', rc == 0 and d['closedAs'] == 'done' and 'closedWhy' not in d, json.dumps(d) + err)
    out, err, rc = upsert('c2', {'checked': False})
    d = row('c2')['d']
    check('reopening clears the outcome', rc == 0 and d == {'content': 'No checked field', 'checked': False, 'completedAt': None}, json.dumps(d) + err)

    # erasing
    out, err, rc = psql("update public.docs set deleted = true where col = 'tasks' and id = 'c1'")
    check('a session cannot erase a task', rc != 0 and 'never erases a task' in err and row('c1')['x'] is False, err)
    out, err, rc = psql("delete from public.docs where col = 'tasks' and id = 'c1'")
    check('... or delete its row', rc != 0 and 'never deleted' in err and row('c1') is not None, err)
    out, err, rc = psql("insert into public.docs (col, id, data, deleted) values ('tasks', 'c4', '%s', true)" % q({'content': 'x'}))
    check('... or add one that is already erased', rc != 0 and 'never erases a task' in err and row('c4') is None, err)
    out, err, rc = psql("insert into public.docs (col, id, data) values ('labels', 'l1', '%s'); update public.docs set deleted = true where col = 'labels' and id = 'l1'" % q({'name': 'Errand', 'checked': True}))
    check('the rule is about tasks only', rc == 0 and row('l1', 'labels') == {'d': {'name': 'Errand', 'checked': True}, 'x': True}, err)

    # the app (the signed-in owner) is never refused
    apply([{'op': 'set', 'col': 'tasks', 'id': 'a1', 'data': {'content': 'App task', 'checked': False, 'completedAt': None}}])
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 'a1', 'data': {'checked': True, 'completedAt': '2026-12-21T02:00:00.000Z'}}])
    d = res['rows'][0]['data'] if res else {}
    check('the checkbox of an older copy of the app means done', res and d.get('closedAs') == 'done' and d.get('closedBy') == 'you' and d.get('completedAt') == '2026-12-21T02:00:00.000Z', json.dumps(res) + err)
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 'a1', 'data': {'checked': False, 'completedAt': None}}])
    d = res['rows'][0]['data'] if res else {}
    check('the app reopens a task', res and d == {'content': 'App task', 'checked': False, 'completedAt': None}, json.dumps(res) + err)
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 'a1', 'data': {'checked': True, 'completedAt': '2026-12-21T02:05:00.000Z', 'closedAs': 'notneeded', 'closedWhy': None, 'closedBy': 'you'}}])
    d = res['rows'][0]['data'] if res else {}
    check('in the app the reason is optional', res and res['rejected'] == [] and d.get('closedAs') == 'notneeded' and d.get('closedWhy') is None and d.get('closedBy') == 'you', json.dumps(res) + err)
    out, err, rc = merge('a1', {'status': 'waiting'})
    check('a session can still edit a task he closed without a reason', rc == 0 and row('a1')['d']['status'] == 'waiting', err)
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 'a1', 'data': {'closedAs': 'bogus'}}])
    check('an unknown outcome from the app counts as done', res and res['rejected'] == [] and res['rows'][0]['data']['closedAs'] == 'done', json.dumps(res) + err)
    res, err = apply([{'op': 'set', 'col': 'tasks', 'id': 'c1', 'data': {'content': 'Call the bank', 'checked': True, 'completedAt': '2026-12-21T01:00:00.000Z'}}])
    d = res['rows'][0]['data'] if res else {}
    check('a whole-document write from the app keeps the recorded outcome', res and d.get('closedAs') == 'notneeded' and d.get('closedWhy') == 'Plan changed: taking the train instead' and d.get('closedBy') == 'claude', json.dumps(res) + err)
    res, err = apply([{'op': 'remove', 'col': 'tasks', 'id': 'a1'}])
    res2, err2 = apply([{'op': 'set', 'col': 'tasks', 'id': 'a1', 'data': {'content': 'App task', 'checked': True, 'completedAt': '2026-12-21T02:05:00.000Z', 'closedAs': 'done', 'closedBy': 'you'}}])
    check('the owner can still erase a task in the app, and undo it', res and res['rows'][0]['deleted'] is True and res2 and res2['rows'][0]['deleted'] is False and res2['rows'][0]['data']['closedAs'] == 'done', json.dumps(res) + err + err2)
    res, err = apply([{'op': 'set', 'col': 'tasks', 'id': 'b1', 'data': {'content': 'Closed before the rule', 'checked': True, 'completedAt': '2026-11-30T00:00:00.000Z'}},
                      {'op': 'set', 'col': 'tasks', 'id': 'b2', 'data': {'content': 'Closed by a session', 'checked': True, 'completedAt': '2026-12-21T00:00:00.000Z', 'closedAs': 'notneeded', 'closedWhy': 'Duplicate', 'closedBy': 'claude'}}])
    check('restoring a backup in the app keeps closed tasks as they were', res and res['rejected'] == [] and res['rows'][0]['data'] == {'content': 'Closed before the rule', 'checked': True, 'completedAt': '2026-11-30T00:00:00.000Z'} and res['rows'][1]['data']['closedBy'] == 'claude', json.dumps(res) + err)
    res, err = apply([{'op': 'set', 'col': 'tasks', 'id': 'a-empty', 'data': {'content': ''}}])
    check('the app is never refused, also for a task without a name', res and res['rejected'] == [] and row('a-empty')['d'] == {'content': ''}, json.dumps(res) + err)

    # tasks closed before the rule (no outcome recorded)
    out, err, rc = upsert('b1', {'log': {'k': {'at': '2026-12-21T03:00:00.000Z', 'by': 'claude', 'text': 'Looked at it'}}})
    d = row('b1')['d']
    check('a task closed before the rule can still be edited by a session', rc == 0 and d['log']['k']['text'] == 'Looked at it' and 'closedAs' not in d and 'closedBy' not in d, json.dumps(d) + err)
    out, err, rc = upsert('b1', {'closedAs': 'notneeded', 'closedWhy': 'Solved itself'})
    d = row('b1')['d']
    check('... and get its outcome later', rc == 0 and d['closedAs'] == 'notneeded' and d['closedWhy'] == 'Solved itself' and d['closedBy'] == 'claude' and d['completedAt'] == '2026-11-30T00:00:00.000Z', json.dumps(d) + err)

    # the one-time import follows the same rule
    tmp = os.path.join(PGDIR, 'import.sql')
    rc, err = run_file(tmp)
    psql("insert into private.gsd_import_token (token_hash, expires_at) values ('%s', now() + interval '1 hour')" % hashlib.sha256(tok.encode()).hexdigest())
    out, err, rc = psql("select public.gsd_import('%s', '%s'::jsonb)" % (tok, q([{'col': 'tasks', 'id': 'i100', 'data': {'content': 'Imported, closed', 'checked': True, 'completedAt': '2026-12-01T00:00:00.000Z', 'closedAs': 'done'}}])), role='anon')
    out2, err2, rc2 = psql("select public.gsd_import('%s', '%s'::jsonb)" % (tok, q([{'col': 'tasks', 'id': 'i101', 'data': {'content': 'Imported, no outcome', 'checked': True}}])), role='anon')
    check('an import brings closed tasks in with their outcome, and not without', rc == 0 and row('i100')['d']['closedAs'] == 'done' and rc2 != 0 and 'without saying' in err2 and row('i101') is None, out + err + err2)

    # ---- the rule stays on: no session can switch it off (on 25 Dec 2026 one did, and hid every closed task)
    state = lambda: psql("select tgenabled::text || '/' || tgtype::text from pg_trigger where tgrelid = 'public.docs'::regclass and tgname = 'docs_close_guard' and not tgisinternal")[0]
    hidden = lambda: psql("select count(*) from public.docs where col = 'tasks' and deleted")[0]
    LOCK = 'switched off, changed or removed'
    out, err, rc = psql("select count(*) from pg_event_trigger where evtname = 'gsd_guard_lock' and evtenabled <> 'D'")
    check('the rule fires always, and its lock is installed once', state() == 'A/31' and out == '1', state() + ' ' + out + err)
    h0 = hidden()
    out, err, rc = psql("alter table public.docs disable trigger docs_close_guard")
    check('a session cannot switch the rule off', rc != 0 and LOCK in err and 'Do not look for another way around it' in err and state() == 'A/31', err)
    out, err, rc = psql("alter table public.docs disable trigger all")
    out2, err2, rc2 = psql("alter table public.docs disable trigger user")
    check('... also not together with the other triggers', rc != 0 and LOCK in err and rc2 != 0 and LOCK in err2 and state() == 'A/31', err + err2)
    out, err, rc = psql("alter table public.docs enable replica trigger docs_close_guard")
    check('... or make it fire for replicas only', rc != 0 and LOCK in err and state() == 'A/31', err)
    out, err, rc = psql("drop trigger docs_close_guard on public.docs")
    check('... or remove it', rc != 0 and LOCK in err and state() == 'A/31', err)
    out, err, rc = psql("drop function private.gsd_task_close_guard() cascade")
    check('... or drop the function it runs', rc != 0 and LOCK in err and state() == 'A/31', err)
    out, err, rc = psql("create or replace trigger docs_close_guard before insert on public.docs for each row execute function private.gsd_task_close_guard()")
    out2, err2, rc2 = psql("create or replace trigger docs_close_guard before insert or update or delete on public.docs for each row when (false) execute function private.gsd_task_close_guard()")
    check('... or swap it for a weaker one', rc != 0 and LOCK in err and rc2 != 0 and LOCK in err2 and state() == 'A/31', err + err2)
    out, err, rc = psql("begin; alter table public.docs disable trigger docs_close_guard; update public.docs set deleted = true where col = 'tasks' and (data ->> 'checked') = 'true'; alter table public.docs enable trigger docs_close_guard; commit;")
    check('the statement of 25 Dec 2026 is refused as a whole and hides nothing', rc != 0 and LOCK in err and hidden() == h0 and state() == 'A/31', err + ' hidden ' + hidden() + ' was ' + h0)
    out, err, rc = psql("set session_replication_role = replica; update public.docs set deleted = true where col = 'tasks' and id = 'c1'")
    check('the replica setting does not get past the rule', rc != 0 and 'never erases a task' in err and row('c1')['x'] is False, err)
    out, err, rc = psql("update public.docs set deleted = true where col = 'tasks' and id = 'c1'")
    out2, err2, rc2 = psql("delete from public.docs where col = 'tasks' and id = 'c1'")
    check('a refused erase says what "remove it" means and that the rule stays', rc != 0 and rc2 != 0 and all('never switch it off' in e and 'close it with its outcome' in e and 'Only he erases' in e for e in (err, err2)), err + err2)
    out, err, rc = psql("create table public.zz_lock_probe (a int); comment on table public.zz_lock_probe is 'x'; alter table public.zz_lock_probe add column b int; drop table public.zz_lock_probe")
    check('other schema changes still work', rc == 0, err)
    out, err, rc = psql("begin; set local gsd.lock_selftest = 'on'; comment on function private.gsd_guard_lock() is 'x'; rollback;")
    check('the lock can be checked without touching the rule', rc != 0 and 'lock self-test' in err and state() == 'A/31', err)
    res, err = apply([{'op': 'remove', 'col': 'tasks', 'id': 'a-empty'}])
    check('he can still erase a task in the app', res and res['rows'][0]['deleted'] is True, json.dumps(res) + err)

    # ---- history entries: whichever way an entry is sent, it ends in the map "log", where the app reads it
    e0 = {'at': '2026-12-25T00:00:00.000Z', 'by': 'claude', 'text': 'Added'}
    e1 = {'at': '2026-12-25T01:00:00.000Z', 'by': 'claude', 'text': 'Checked the mail', 'link': 'https://example.com/chat'}
    dotted = lambda d: sorted(k for k in d if k.startswith('log.'))
    psql("insert into public.docs (col, id, data) values ('tasks', 'h1', '%s')" % q({'content': 'History task', 'checked': False, 'log': {'k0': e0}}))
    out, err, rc = upsert('h1', {'log.k1': e1, 'status': 'waiting'})
    d = row('h1')['d']
    check('a history entry sent as "log.<key>" lands in the log map', rc == 0 and d == {'content': 'History task', 'checked': False, 'status': 'waiting', 'log': {'k0': e0, 'k1': e1}}, json.dumps(d) + err)
    out, err, rc = merge('h1', {'log.k1': {'text': 'Checked the mail twice'}})
    d = row('h1')['d']
    check('... and a second write to the same key merges into that entry', rc == 0 and d['log'] == {'k0': e0, 'k1': dict(e1, text='Checked the mail twice')} and dotted(d) == [], json.dumps(d) + err)
    out, err, rc = psql("insert into public.docs (col, id, data) values ('tasks', 'h2', '%s')" % q({'content': 'New, with a dotted entry', 'log.a': e0, 'log.b.c': e1}))
    check('... also on a task that is new, and with a dot inside the key', rc == 0 and row('h2')['d'] == {'content': 'New, with a dotted entry', 'log': {'a': e0, 'b.c': e1}}, json.dumps(row('h2')) + err)
    out, err, rc = psql("update public.docs set data = jsonb_set(data, '{log.direct}', '%s'::jsonb) where col = 'tasks' and id = 'h2'" % q(e0))
    d = row('h2')['d']
    check('... and however the write is spelled', rc == 0 and d['log'] == {'a': e0, 'b.c': e1, 'direct': e0} and dotted(d) == [], json.dumps(d) + err)
    # entries that were stored the old way (here: written in replica mode, where this trigger does not fire) move at the next write
    old = {'log.old1': {'at': '2026-12-23T00:00:00.000Z', 'by': 'claude', 'text': 'Stored the old way'}, 'log.k1': {'text': 'A later word'}}
    out, err, rc = psql("set session_replication_role = replica; update public.docs set data = data || '%s'::jsonb where col = 'tasks' and id = 'h1'" % q(old))
    pre = rc == 0 and dotted(row('h1')['d']) == ['log.k1', 'log.old1']
    out, err, rc = merge('h1', {'priority': 2})
    d = row('h1')['d']
    check('entries stored the old way move into the map at the next write to their task', pre and rc == 0 and dotted(d) == [] and d['log'] == {'k0': e0, 'k1': dict(e1, text='A later word'), 'old1': old['log.old1']} and d['priority'] == 2 and d['content'] == 'History task', json.dumps(d) + err)
    # nothing is dropped: what is not an entry stays where it was sent
    out, err, rc = merge('h1', {'log.note': 'just words', 'log.': {'text': 'no key'}, 'logbook': {'x': 1}, 'log.list': [1]})
    d = row('h1')['d']
    check('a value that is not an entry, and a key without a name, stay as they were sent', rc == 0 and d['log.note'] == 'just words' and d['log.'] == {'text': 'no key'} and d['logbook'] == {'x': 1} and d['log.list'] == [1] and sorted(d['log']) == ['k0', 'k1', 'old1'], json.dumps(d) + err)
    psql("insert into public.docs (col, id, data) values ('tasks', 'h3', '%s'), ('tasks', 'h4', '%s')" % (q({'content': 'Log is a list', 'log': [1, 2]}), q({'content': 'Log is empty', 'log': None})))
    out, err, rc = merge('h3', {'log.k': {'text': 'x'}})
    out2, err2, rc2 = merge('h4', {'log.k': {'text': 'x'}})
    check('a "log" that is not a map is never replaced, and an empty one becomes a map', rc == 0 and row('h3')['d'] == {'content': 'Log is a list', 'log': [1, 2], 'log.k': {'text': 'x'}} and rc2 == 0 and row('h4')['d'] == {'content': 'Log is empty', 'log': {'k': {'text': 'x'}}}, json.dumps(row('h3')) + json.dumps(row('h4')) + err + err2)
    out, err, rc = psql("insert into public.docs (col, id, data) values ('meta', 'm-log', '%s')" % q({'log.k': {'text': 'x'}}))
    check('only tasks are touched', rc == 0 and row('m-log', 'meta')['d'] == {'log.k': {'text': 'x'}}, json.dumps(row('m-log', 'meta')) + err)
    # the app: its own form passes unchanged, and a dotted entry from it is moved too
    apply([{'op': 'set', 'col': 'tasks', 'id': 'h5', 'data': {'content': 'App history', 'checked': False}}])
    res, err = apply([{'op': 'update', 'col': 'tasks', 'id': 'h5', 'data': {'log': {'app1': {'at': '2026-12-25T02:00:00.000Z', 'by': 'you', 'text': 'Edited'}}}},
                      {'op': 'update', 'col': 'tasks', 'id': 'h5', 'data': {'log.app2': {'at': '2026-12-25T02:01:00.000Z', 'by': 'you', 'text': 'Dotted'}}},
                      {'op': 'set', 'col': 'tasks', 'id': 'h6', 'data': {'content': 'Whole document', 'log.app3': {'at': '2026-12-25T02:02:00.000Z', 'by': 'you', 'text': 'Set'}}}])
    d = res['rows'][1]['data'] if res else {}
    d6 = res['rows'][2]['data'] if res else {}
    check('writes from the app: the map form is unchanged, the dotted form is moved, and the app gets the stored document back', res and res['rejected'] == [] and res['rows'][0]['data']['log'] == {'app1': {'at': '2026-12-25T02:00:00.000Z', 'by': 'you', 'text': 'Edited'}} and sorted(d['log']) == ['app1', 'app2'] and dotted(d) == [] and d == row('h5')['d'] and d6 == {'content': 'Whole document', 'log': {'app3': {'at': '2026-12-25T02:02:00.000Z', 'by': 'you', 'text': 'Set'}}}, json.dumps(res) + err)
    # the rule about closing sees the final document
    out, err, rc = upsert('h2', {'checked': True, 'log.c': {'text': 'Closing without an outcome'}})
    d = row('h2')['d']
    check('the close rule still refuses a close without an outcome that comes with a dotted entry', rc != 0 and 'without saying' in err and 'checked' not in d and 'c' not in d['log'], json.dumps(d) + err)
    out, err, rc = upsert('h2', {'checked': True, 'closedAs': 'done', 'log.c': {'at': '2026-12-25T03:00:00.000Z', 'by': 'claude', 'text': 'Done: sent'}})
    d = row('h2')['d']
    check('... and a correct close with a dotted entry works', rc == 0 and d['closedAs'] == 'done' and d['closedBy'] == 'claude' and re.match(ISO, d['completedAt'] or '') and d['log']['c']['text'] == 'Done: sent' and dotted(d) == [], json.dumps(d) + err)
    out, err, rc = psql("select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid = 'public.docs'::regclass and not tgisinternal and tgtype & 2 = 2")
    check('the move runs before the close rule, and the rule and its lock are as before', out == 'docs_b_log_fold,docs_close_guard,docs_touch' and state() == 'A/31', out + ' ' + state() + err)
    out, err, rc = psql("select count(*) from public.docs d, jsonb_each(d.data) e where d.col = 'tasks' and left(e.key, 4) = 'log.' and length(e.key) > 4 and jsonb_typeof(e.value) = 'object' and (d.data -> 'log' is null or jsonb_typeof(d.data -> 'log') in ('object', 'null'))")
    check('no entry is left outside the map', out == '0', out + err)



main()

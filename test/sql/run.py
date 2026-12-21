#!/usr/bin/env python3
"""Runs supabase/schema.sql against a throwaway local Postgres with a small Supabase stand-in,
then checks access rules, writes, merging, and the one-time owner setup."""
import json, os, shutil, subprocess, sys, hashlib, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SP = '/tmp/claude-0/-home-user/f55a9c8d-1055-54e4-8284-70738cbef853/scratchpad'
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


main()

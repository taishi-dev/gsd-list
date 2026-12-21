#!/usr/bin/env python3
"""Checks a freshly set up GSD list database from the outside, the way the app uses it.

  python3 tools/selftest.py <api url> <public key> <file with an unused setup code>

It uses the setup code up (store a new one afterwards), creates or resets the owner sign-in with a throwaway
email and a random password that is never stored, and leaves one hidden test document (meta/selftest).
"""
import json, secrets, sys, urllib.request, urllib.error

url, key, code = sys.argv[1].rstrip('/'), sys.argv[2], open(sys.argv[3]).read().strip()
failed = 0


def call(method, path, body=None, token=None, extra=None):
    h = {'Content-Type': 'application/json', 'apikey': key, 'Authorization': 'Bearer ' + (token or key)}
    h.update(extra or {})
    req = urllib.request.Request(url + path, data=None if body is None else json.dumps(body).encode(), method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            t = r.read().decode()
            return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode('utf-8', 'replace')
        try:
            return e.code, json.loads(t)
        except Exception:
            return e.code, t[:300]


def check(label, ok, extra=''):
    global failed
    if not ok:
        failed += 1
    print(('ok   ' if ok else 'FAIL ') + label + (('  ' + str(extra)[:400]) if not ok else ''))


st, out = call('POST', '/rest/v1/rpc/gsd_setup_state', {})
check('setup state is readable without signing in', st == 200 and out.get('open') is True, (st, out))
st, out = call('GET', '/rest/v1/docs?select=col,id&limit=5')
check('documents are not readable without signing in', (st == 200 and out == []) or st in (401, 403), (st, out))
st, out = call('POST', '/rest/v1/rpc/gsd_apply', {'ops': [{'op': 'set', 'col': 'meta', 'id': 'selftest', 'data': {'by': 'anon'}}]})
check('writing without signing in is refused', st in (401, 403) or (st >= 400), (st, out))
st, out = call('POST', '/rest/v1/rpc/gsd_claim_owner', {'p_email': 'x@example.com', 'p_password': 'long enough pass', 'p_code': 'wrong-code'})
check('a wrong setup code is refused', st == 400 and 'not valid' in json.dumps(out), (st, out))

email, pw = 'gsd-selftest@example.com', secrets.token_urlsafe(24)
st, out = call('POST', '/rest/v1/rpc/gsd_claim_owner', {'p_email': email, 'p_password': pw, 'p_code': code})
check('the setup code sets the owner sign-in', st == 200 and out == {'ok': True}, (st, out))
st, out = call('POST', '/rest/v1/rpc/gsd_claim_owner', {'p_email': email, 'p_password': pw, 'p_code': code})
check('the setup code works only once', st == 400 and 'already used' in json.dumps(out), (st, out))
st, out = call('POST', '/auth/v1/token?grant_type=password', {'email': email, 'password': 'not the password'})
check('a wrong password is refused by the sign-in service', st == 400, (st, out))
st, out = call('POST', '/auth/v1/token?grant_type=password', {'email': email, 'password': pw})
tok = out.get('access_token') if isinstance(out, dict) else None
check('the sign-in service accepts the account and issues a session', st == 200 and bool(tok) and bool(out.get('refresh_token')), (st, str(out)[:300]))
if tok:
    st, out = call('POST', '/rest/v1/rpc/gsd_is_owner', {}, token=tok)
    check('the session is recognized as the owner', st == 200 and out is True, (st, out))
    st, out = call('POST', '/rest/v1/rpc/gsd_apply', {'ops': [
        {'op': 'set', 'col': 'meta', 'id': 'selftest', 'data': {'n': 1, 'nested': {'a': 1}, 'text': 'テスト "quoted"'}},
        {'op': 'update', 'col': 'meta', 'id': 'selftest', 'data': {'nested': {'b': 2}, 'list': [1, 2]}}]}, token=tok)
    rows = out.get('rows') if isinstance(out, dict) else None
    check('the owner can write, and updates merge', st == 200 and rows and rows[-1]['data'] == {'n': 1, 'nested': {'a': 1, 'b': 2}, 'text': 'テスト "quoted"', 'list': [1, 2]}, (st, out))
    st, out = call('GET', '/rest/v1/docs?select=col,id,data,deleted,updated_at&order=updated_at.asc&deleted=eq.false&offset=0&limit=500', token=tok, extra={'Prefer': 'count=exact'})
    check('the owner reads its documents', st in (200, 206) and any(r['id'] == 'selftest' for r in out), (st, str(out)[:300]))
    stamp = [r for r in out if r['id'] == 'selftest'][0]['updated_at'] if st in (200, 206) and out else ''
    print('     timestamp format from the API:', stamp)
    st, out = call('POST', '/rest/v1/rpc/gsd_apply', {'ops': [{'op': 'remove', 'col': 'meta', 'id': 'selftest'}]}, token=tok)
    check('remove hides the document and keeps a tombstone', st == 200 and out['rows'][0]['deleted'] is True, (st, out))
    st, out = call('GET', '/rest/v1/docs?select=col,id&limit=5')
    check('still nothing is visible without signing in', (st == 200 and out == []) or st in (401, 403), (st, out))
    st, out = call('POST', '/auth/v1/logout?scope=local', {}, token=tok)
    check('sign out works', st in (200, 204), (st, out))
st, out = call('POST', '/auth/v1/signup', {'email': 'gsd-stranger@example.com', 'password': secrets.token_urlsafe(16)})
check('public sign-up is closed', st >= 400, (st, out))
print('     sign-up answer:', st, str(out)[:200])
print((str(failed) + ' check(s) FAILED') if failed else 'all checks passed')
sys.exit(1 if failed else 0)

#!/usr/bin/env python3
"""Moves the documents exported from the Claude page into the standalone app's database, then proves the copy.

  python3 tools/migrate.py <export dir> <api url> <public key> <import token file>

<export dir> holds <collection>/<id>.json files (ArtifactData list with out_dir). The database must have
supabase/import.sql applied and a matching token row (see that file). Nothing is deleted on either side.
The script sends the documents in small batches, reads everything back, and compares document by document.
"""
import json, os, sys, urllib.request, urllib.error

COLS = ['tasks', 'projects', 'sections', 'labels', 'filters', 'meta']


def load(export_dir):
    docs = []
    for col in COLS:
        d = os.path.join(export_dir, col)
        if not os.path.isdir(d):
            continue
        for name in sorted(os.listdir(d)):
            if name.endswith('.json'):
                data = json.load(open(os.path.join(d, name), encoding='utf-8'))
                if not isinstance(data, dict):
                    raise SystemExit('not an object: ' + col + '/' + name)
                data.pop('movedTo', None); data.pop('movedAt', None)      # the "moved" notice belongs to the old page only
                docs.append({'col': col, 'id': name[:-5], 'data': data})
    return docs


def rpc(url, key, fn, body):
    req = urllib.request.Request(url.rstrip('/') + '/rest/v1/rpc/' + fn, data=json.dumps(body).encode('utf-8'), method='POST',
                                 headers={'Content-Type': 'application/json', 'apikey': key, 'Authorization': 'Bearer ' + key})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        raise SystemExit('%s failed: HTTP %s %s' % (fn, e.code, e.read().decode('utf-8', 'replace')[:400]))


def main():
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    export_dir, url, key, token = sys.argv[1], sys.argv[2], sys.argv[3], open(sys.argv[4]).read().strip()
    docs = load(export_dir)
    print('to move: %d documents (%s)' % (len(docs), ', '.join('%s %d' % (c, sum(1 for d in docs if d['col'] == c)) for c in COLS)))
    sent = 0
    for i in range(0, len(docs), 25):
        out = rpc(url, key, 'gsd_import', {'p_token': token, 'p_docs': docs[i:i + 25]})
        sent += out.get('imported', 0)
    print('sent: %d' % sent)
    there = {(d['col'], d['id']): d for d in rpc(url, key, 'gsd_import_dump', {'p_token': token})}
    bad = [d['col'] + '/' + d['id'] for d in docs if (d['col'], d['id']) not in there or there[(d['col'], d['id'])]['data'] != d['data'] or there[(d['col'], d['id'])]['deleted']]
    extra = sorted(c + '/' + i for (c, i) in there if not any(d['col'] == c and d['id'] == i for d in docs))
    print('in the database now: %d documents' % len(there))
    print('identical: %d of %d' % (len(docs) - len(bad), len(docs)))
    if bad:
        print('DIFFERENT OR MISSING: ' + ', '.join(bad[:20]))
    if extra:
        print('also in the database (not from this export): ' + ', '.join(extra[:20]))
    sys.exit(1 if bad or sent != len(docs) else 0)


main()

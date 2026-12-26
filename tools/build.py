"""Assembles the two builds of GSD list from the shared source in src/.

  dist/index.html   the Claude page (storage and Claude features come from Claude)
  dist/preview.html the same page as a full document, for local tests
  site/             the standalone installable app (own sign-in, offline cache, sync with Supabase)

web/config.json ({"url": "...", "key": "..."}) names the database of the standalone app. Without it the site still
builds and says that it is not connected yet.
"""
import glob, hashlib, json, os, re, shutil
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rd = lambda p: open(os.path.join(root, p), encoding='utf-8').read()

def js_for(skip):
    files = [f for f in sorted(glob.glob(os.path.join(root, 'src/*.js'))) if not f.endswith(skip)]
    js = ''.join('\n' + open(f, encoding='utf-8').read() for f in files)
    assert '</script' not in js.lower()
    return js

head = rd('src/00-head.html')
GUARD = "if (!window.htmPreact) { document.getElementById('root').innerHTML = '<div class=\"boot\">The app could not load its interface library. Reload to try again.</div>'; return; }"

# ---- the Claude page
page = head + """
<div id="root"><div class="boot">Loading GSD list…</div></div>
<script src="https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.umd.js"></script>
<script>
(function () {
'use strict';
""" + GUARD + js_for('05-backend.web.js') + """
})();
</script>
"""
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
open(os.path.join(root, 'dist/index.html'), 'w', encoding='utf-8').write(page)
skel = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>'
open(os.path.join(root, 'dist/preview.html'), 'w', encoding='utf-8').write(skel + page + '</body></html>')
print('claude page', len(page), 'bytes')

# ---- the standalone app
site = os.path.join(root, 'site')
shutil.rmtree(site, ignore_errors=True)
os.makedirs(os.path.join(site, 'lib')); os.makedirs(os.path.join(site, 'icons'))
cfg = {}
if os.path.exists(os.path.join(root, 'web/config.json')):
    cfg = json.load(open(os.path.join(root, 'web/config.json')))
css = re.search(r'<style>(.*)</style>', head, re.S).group(1)
css += "\n/* standalone app */\n#root{padding-top:env(safe-area-inset-top,0px)}\n"
connect = ''
if cfg.get('url'):
    host = re.sub(r'^https?://', '', cfg['url']).rstrip('/')
    connect = ' https://%s wss://%s' % (host, host)
html = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1e1e1e" media="(prefers-color-scheme: dark)">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta name="description" content="GSD list: a private to-do list with an Eisenhower matrix.">
<meta name="gsd-version" content="__GSD_VERSION__">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'%s; manifest-src 'self'; worker-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="GSD list">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/favicon.svg?v=red" type="image/svg+xml">
<link rel="icon" href="icons/icon-32.png?v=red" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png?v=red">
<title>GSD list</title>
<style>%s</style>
</head>
<body>
<div id="root"><div class="boot">Loading GSD list…</div></div>
<script src="lib/preact-htm.js"></script>
<script src="lib/supabase.js"></script>
<script src="config.js"></script>
<script src="app.js"></script>
</body>
</html>
""" % (connect, css)
app = "(function () {\n'use strict';\n" + GUARD + js_for('05-backend.none.js') + "\n})();\n"
out = {
    'index.html': html,
    'app.js': app,
    'config.js': '/* Where this copy of GSD list keeps its data. The key is the public (publishable) one: access is decided by the database rules and your sign-in. */\nwindow.GSD_CONFIG = %s;\n' % json.dumps({k: cfg[k] for k in ('url', 'key', 'sw') if k in cfg}),
    'manifest.webmanifest': rd('web/manifest.webmanifest'),
    '.nojekyll': '',
}
for name, text in out.items():
    open(os.path.join(site, name), 'w', encoding='utf-8').write(text)
for f in sorted(os.listdir(os.path.join(root, 'web/lib'))): shutil.copy(os.path.join(root, 'web/lib', f), os.path.join(site, 'lib', f))
for f in sorted(os.listdir(os.path.join(root, 'web/icons'))): shutil.copy(os.path.join(root, 'web/icons', f), os.path.join(site, 'icons', f))
files = sorted(os.path.relpath(os.path.join(d, f), site).replace(os.sep, '/') for d, _, fs in os.walk(site) for f in fs if f not in ('.nojekyll', 'sw.js'))
h = hashlib.sha256()
for f in files: h.update(f.encode()); h.update(open(os.path.join(site, f), 'rb').read())
version = h.hexdigest()[:12]
# The page says which version it is (Settings shows it). The stamp is written after the version is worked out, so the
# version depends on the content alone.
stamped = out['index.html'].replace('__GSD_VERSION__', version); assert stamped != out['index.html']
open(os.path.join(site, 'index.html'), 'w', encoding='utf-8').write(stamped)
open(os.path.join(site, 'sw.js'), 'w', encoding='utf-8').write(rd('web/sw.template.js').replace('__VERSION__', version).replace('__FILES__', json.dumps(files)))
print('standalone app', sum(os.path.getsize(os.path.join(site, f)) for f in files), 'bytes in', len(files), 'files, version', version, '(connected)' if cfg.get('url') else '(no database set)')

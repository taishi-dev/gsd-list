"""Draws the GSD list app icon (four blocks, a check in the urgent-and-important one) at every size the app needs."""
import os
from PIL import Image, ImageDraw
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = os.path.join(root, 'web/icons'); os.makedirs(out, exist_ok=True)
BG = '#dc4c3e'          # red background so the app stands out on the home screen
WHITE = (255, 255, 255, 255)
SOFT = (255, 255, 255, 150)  # the three other blocks, translucent white

def draw(size, maskable=False, ss=4):
    S = size * ss
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if maskable: d.rectangle([0, 0, S, S], fill=BG)
    else: d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=BG)
    k = 0.84 if maskable else 1.0                      # maskable icons keep the picture inside the safe circle
    u = S * k / 64.0; o = (S - S * k) / 2.0
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0)); ld = ImageDraw.Draw(layer)
    def box(x, y, c): ld.rounded_rectangle([o + x * u, o + y * u, o + (x + 19) * u, o + (y + 19) * u], radius=5 * u, fill=c)
    box(11, 11, SOFT); box(11, 34, SOFT); box(34, 34, SOFT); box(34, 11, WHITE)
    im = Image.alpha_composite(im, layer); d = ImageDraw.Draw(im)
    pts = [(38.5, 20.5), (42.1, 24.2), (48.7, 17.0)]
    d.line([(o + x * u, o + y * u) for x, y in pts], fill=BG, width=max(1, int(3 * u)), joint='curve')
    r = 1.5 * u
    for x, y in pts: d.ellipse([o + x * u - r, o + y * u - r, o + x * u + r, o + y * u + r], fill=BG)
    return im.resize((size, size), Image.LANCZOS)

for name, size, mask in [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('maskable-192.png', 192, True), ('maskable-512.png', 512, True),
                         ('apple-touch-icon.png', 180, True), ('icon-32.png', 32, False), ('icon-96.png', 96, False)]:
    draw(size, mask).save(os.path.join(out, name), optimize=True)
open(os.path.join(out, 'favicon.svg'), 'w').write('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#dc4c3e"/><g fill="#fff"><rect x="11" y="11" width="19" height="19" rx="5" opacity=".6"/><rect x="11" y="34" width="19" height="19" rx="5" opacity=".6"/><rect x="34" y="34" width="19" height="19" rx="5" opacity=".6"/><rect x="34" y="11" width="19" height="19" rx="5"/></g><path d="M38.5 20.5l3.600 3.700 6.600-7.200" fill="none" stroke="#dc4c3e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
''')
print(sorted(os.listdir(out)))

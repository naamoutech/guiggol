"""Découpe une planche de 50 avatars (5 lignes x 10 colonnes) en public/avatars/avatar-01.webp … avatar-50.webp (D-057).
Usage : python3 tools/avatars/cut.py planche.png [--rows 5 --cols 10]"""
import argparse, os
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('--rows', type=int, default=5); ap.add_argument('--cols', type=int, default=10)
ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '../../apps/web/public/avatars'))
a = ap.parse_args()
img = Image.open(a.src).convert('RGB')
# Recadre les bords clairs uniformes autour de la grille.
gray = img.convert('L').point(lambda v: 0 if v > 245 else 255)
box = gray.getbbox() or (0, 0, *img.size)
img = img.crop(box)
w, h = img.size; cw, ch = w / a.cols, h / a.rows
os.makedirs(a.out, exist_ok=True)
n = 0
for r in range(a.rows):
    for c in range(a.cols):
        n += 1
        side = min(cw, ch) * 0.96
        cx, cy = (c + .5) * cw, (r + .5) * ch
        cell = img.crop((round(cx - side / 2), round(cy - side / 2), round(cx + side / 2), round(cy + side / 2))).resize((256, 256), Image.LANCZOS)
        cell.save(os.path.join(a.out, f'avatar-{n:02d}.webp'), 'WEBP', quality=86, method=6)
print(f'{n} avatars écrits dans {os.path.abspath(a.out)}')

"""Slice the six Mnémo poses from the UI-states sheet and key out the flat background.

The sheet has a perfectly flat background (#0e1526). Alpha comes from colour distance
to that background (soft edges, glows kept), background colour is removed from
semi-transparent pixels (un-premultiply), and interior holes are filled so dark
cloak areas that happen to be close to the background stay opaque.
Usage: python -I scripts/cut_states.py <sheet.png> <out_dir>
"""
import sys, json
from rembg import remove, new_session
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

STATES = [['idle', 'talk', 'think'], ['point', 'happy', 'sleep']]
CELL_W, CELL_H = 500, 480

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
rgb = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
bg = rgb[0, 0].copy()

SESSION = new_session('isnet-general-use')


def key(cell: np.ndarray) -> np.ndarray:
    d = np.sqrt(((cell - bg) ** 2).sum(2))
    alpha = np.clip((d - 3.0) / 45.0, 0, 1)
    # legs/hands are near-black, i.e. darker than the background: treat as opaque
    darker = (bg.sum() - cell.sum(2))
    alpha = np.maximum(alpha, np.clip((darker - 6.0) / 14.0, 0, 1))
    solid = alpha > 0.35
    solid = ndimage.binary_closing(solid, iterations=2)
    filled = ndimage.binary_fill_holes(solid)
    # keep only blobs of meaningful size (drops sheet noise), but keep floating hands
    lab, n = ndimage.label(alpha > 0.02)
    sizes = ndimage.sum(np.ones_like(alpha), lab, range(1, n + 1))
    keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 40])
    alpha = np.where(filled, 1.0, alpha) * keep
    # rembg (IS-Net) matte, eroded 1px: rescues dark parts that sit on the background colour
    m = np.asarray(remove(Image.fromarray(cell.astype(np.uint8)), session=SESSION, only_mask=True)).astype(np.float32) / 255
    m = ndimage.grey_erosion(m, size=3)
    alpha = np.maximum(alpha, np.clip((m - 0.5) * 2.5, 0, 1))
    a = alpha[..., None]
    col = np.where(a > 0.001, (cell - bg * (1 - a)) / np.maximum(a, 1e-3), 0)
    col = np.clip(col, 0, 255)
    return np.dstack([col, alpha * 255]).astype(np.uint8)

cells = {}
for r, row in enumerate(STATES):
    for c, name in enumerate(row):
        cells[name] = key(rgb[r * CELL_H:(r + 1) * CELL_H, c * CELL_W:(c + 1) * CELL_W])

# one shared bounding box so all states stay registered for crossfades
ys, xs = [], []
for img in cells.values():
    yy, xx = np.nonzero(img[..., 3] > 8)
    ys += [yy.min(), yy.max()]; xs += [xx.min(), xx.max()]
pad = 8
y0, y1 = max(min(ys) - pad, 0), min(max(ys) + pad + 1, CELL_H)
x0, x1 = max(min(xs) - pad, 0), min(max(xs) + pad + 1, CELL_W)
for name, img in cells.items():
    Image.fromarray(img[y0:y1, x0:x1]).save(out / f'mnemo-{name}.png', optimize=True)
json.dump({'canvas': [int(x1 - x0), int(y1 - y0)], 'cellOffset': [int(x0), int(y0)], 'background': bg.tolist()},
          open(out / 'states.json', 'w'), indent=2)
print('canvas', x1 - x0, 'x', y1 - y0)

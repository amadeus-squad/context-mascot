"""Split the idle pose of Mnémo into registered rig layers.

Every layer keeps the full canvas size so layers stack with exact registration.
Areas hidden by a moving part are filled (OpenCV inpainting) so parts can move
without leaving holes. Output: one PNG per layer + an OpenRaster stack (.ora)
that Krita and GIMP open as a layered document.

Usage: python -I scripts/split_layers.py <mnemo-idle.png> <out_dir>
"""
import json
import sys
import zipfile
from io import BytesIO
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

rgba = np.asarray(Image.open(src).convert('RGBA')).astype(np.float32)
H, W = rgba.shape[:2]
rgb, A = rgba[..., :3], rgba[..., 3] / 255.0
R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
lum = rgb.sum(2)
yy, xx = np.mgrid[0:H, 0:W]
opaque = A > 0.5

# Anchor points measured on the idle pose (canvas 301x426).
EYE_L = dict(cx=131, cy=189, rx=25, ry=25)
EYE_R = dict(cx=209, cy=190, rx=15, ry=23)
CORE = dict(cx=171, cy=299)
CORE_ORB_R, CORE_RING_R = 13, 25
HOOD_TOP_Y, FEATHER_MAX_Y, FILAMENT_X = 75, 96, 228


def ellipse(e, grow=0.0):
    return ((xx - e['cx']) / (e['rx'] + grow)) ** 2 + ((yy - e['cy']) / (e['ry'] + grow)) ** 2 <= 1


def soft(mask, blur=1.0):
    return np.clip(ndimage.gaussian_filter(mask.astype(np.float32), blur), 0, 1)


def inpaint(color, hole, radius=6):
    img = np.clip(color, 0, 255).astype(np.uint8)
    m = (ndimage.binary_dilation(hole, iterations=1) * 255).astype(np.uint8)
    return cv2.inpaint(img, m, radius, cv2.INPAINT_TELEA).astype(np.float32)


def layer(color, alpha):
    return np.dstack([np.clip(color, 0, 255), np.clip(alpha, 0, 1) * 255]).astype(np.uint8)


# --- feather + filament -------------------------------------------------------
feather_m = (A > 0.02) & ((yy < HOOD_TOP_Y) | ((lum > 330) & (yy < FEATHER_MAX_Y) & (xx > 120)))
lab, n = ndimage.label(feather_m)
sizes = ndimage.sum(np.ones_like(A), lab, range(1, n + 1))
feather_m = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 20])
filament_m = feather_m & (xx > FILAMENT_X)
feather_only = feather_m & ~filament_m

# --- floating hands (separate blobs left/right of the body) -------------------
lab, n = ndimage.label(A > 0.05)
main = np.argmax(ndimage.sum(np.ones_like(A), lab, range(1, n + 1))) + 1
others = [i for i in range(1, n + 1) if i != main and (lab == i).sum() > 200]
hands = {}
for i in others:
    m = lab == i
    side = 'left' if xx[m].mean() < W / 2 else 'right'
    hands[side] = ndimage.binary_dilation(m, iterations=1) & (A > 0)

# --- face mask (white porcelain mask, eyes inside) ----------------------------
sat = rgb.max(2) - rgb.min(2)
FACE_ZONE = ellipse(dict(cx=157, cy=172, rx=76, ry=76))
pale = (lum > 270) & (sat < 60) & opaque & FACE_ZONE
lab, n = ndimage.label(pale)
face_core = lab == (np.argmax(ndimage.sum(np.ones_like(A), lab, range(1, n + 1))) + 1)
face_m = ndimage.binary_closing(face_core, iterations=5)
face_m = ndimage.binary_fill_holes(face_m | ellipse(EYE_L) | ellipse(EYE_R))
face_m = ndimage.binary_opening(face_m, iterations=2)

# --- eyes ---------------------------------------------------------------------
eyes_m = ellipse(EYE_L) | ellipse(EYE_R)

# --- core orb + progress ring -------------------------------------------------
dist_core = np.hypot(xx - CORE['cx'], yy - CORE['cy'])
glow = np.clip(((G + B) / 2 - R * 0.6 - 60) / 90, 0, 1)
core_m = dist_core <= CORE_ORB_R
ring_zone = (dist_core > CORE_ORB_R) & (dist_core <= CORE_RING_R)

# --- hem glow (cyan circuit line on the hem) ----------------------------------
hem_zone = (yy > 338) & (yy < 384)
hem_alpha = np.where(hem_zone, glow, 0) * A

# --- build layers -------------------------------------------------------------
layers = {}
layers['feather'] = layer(rgb, A * feather_only)
layers['filament-light'] = layer(rgb, A * filament_m)
for side, m in hands.items():
    layers[f'hand-{side}'] = layer(rgb, A * m)

# head/mask: face with the eyes painted out (skin continues under the eyes)
eye_hole = ellipse(EYE_L, 3) | ellipse(EYE_R, 3)
face_rgb = inpaint(rgb, eye_hole, radius=12)
# outside the mask edge, extend the skin so a slight head tilt never shows the hood
face_rgb = inpaint(face_rgb, ~face_m & FACE_ZONE, radius=4)
layers['head-mask'] = layer(face_rgb, soft(face_m, 0.6) * (A > 0))

layers['eyes-open'] = layer(rgb, A * soft(ellipse(EYE_L, 2) | ellipse(EYE_R, 2), 0.5))

# eyelids: skin patch the size of each eye + a lash line at the bottom; scaleY from the top
lid_alpha = np.zeros_like(A)
lash = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(lash)
for e in (EYE_L, EYE_R):
    lid_alpha = np.maximum(lid_alpha, soft(ellipse(e, 1.5), 0.8))
    d.arc([e['cx'] - e['rx'], e['cy'] - e['ry'], e['cx'] + e['rx'], e['cy'] + e['ry']], 20, 160, fill=255, width=3)
lash_a = np.asarray(lash).astype(np.float32) / 255
lash_rgb = np.array([22, 30, 48], np.float32)
lid_rgb = face_rgb * (1 - lash_a[..., None]) + lash_rgb * lash_a[..., None]
layers['eyelids'] = layer(lid_rgb, np.maximum(lid_alpha, lash_a * lid_alpha.astype(bool)))


# cloak body: everything else, with every moving part painted out underneath
hem_m = ndimage.binary_dilation(hem_alpha > 0.12, iterations=2)
hole = (feather_only & (yy >= HOOD_TOP_Y)) | (dist_core <= CORE_RING_R + 1) | hem_m | face_m
body_rgb = rgb.copy()
# under the face: the inside of the hood is a deep shadow
hood_shadow = np.array([12, 16, 28], np.float32)
body_rgb[face_m] = hood_shadow
body_rgb = inpaint(body_rgb, hole & ~face_m, radius=7)
body_rgb = cv2.GaussianBlur(body_rgb, (0, 0), 0.6) * face_m[..., None] + body_rgb * (~face_m)[..., None]
body_a = A.copy()
body_a[feather_only & (yy < HOOD_TOP_Y)] = 0
body_a[filament_m] = 0
for m in hands.values():
    body_a[m] = 0
layers['cloak-body'] = layer(body_rgb, body_a)

# glow parts are pure light: store the emission (original minus the painted-out cloak)
# and blend them additively (CSS mix-blend-mode: plus-lighter), so they dim/brighten cleanly
def emission(zone):
    em = np.clip(rgb - body_rgb, 0, 255) * (A * zone)[..., None]
    a = em.max(2) / 255.0
    col = np.where(a[..., None] > 1e-3, em / np.maximum(a, 1e-3)[..., None], 0)
    return layer(col, a)

layers['core-orb'] = emission((dist_core <= CORE_ORB_R).astype(np.float32))
layers['progress-ring'] = emission(((dist_core > CORE_ORB_R) & (dist_core <= CORE_RING_R + 1)).astype(np.float32))
layers['hem-glow'] = emission(hem_m.astype(np.float32))
ADDITIVE = {'core-orb', 'progress-ring', 'hem-glow'}

ORDER = ['cloak-body', 'hem-glow', 'hand-left', 'hand-right', 'progress-ring', 'core-orb',
         'head-mask', 'eyes-open', 'eyelids', 'feather', 'filament-light']  # bottom -> top
ORDER = [k for k in ORDER if k in layers]
for name in ORDER:
    Image.fromarray(layers[name]).save(out / f'{name}.png', optimize=True)

# reassembled preview (eyelids hidden = eyes open)
comp = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for name in ORDER:
    if name != 'eyelids':
        if name in ADDITIVE:
            base = np.asarray(comp).astype(np.float32)
            L = layers[name].astype(np.float32)
            base[..., :3] = np.clip(base[..., :3] + L[..., :3] * L[..., 3:] / 255, 0, 255)
            comp = Image.fromarray(base.astype(np.uint8))
        else:
            comp = Image.alpha_composite(comp, Image.fromarray(layers[name]))
comp.save(out / '_reassembled.png')

# OpenRaster stack (Krita/GIMP)
ora = out / 'mnemo-idle-rig.ora'
with zipfile.ZipFile(ora, 'w') as z:
    z.writestr('mimetype', 'image/openraster', compress_type=zipfile.ZIP_STORED)
    stack = ['<?xml version="1.0" encoding="UTF-8"?>', f'<image version="0.0.5" w="{W}" h="{H}">', '<stack>']
    for name in reversed(ORDER):
        vis = 'hidden' if name == 'eyelids' else 'visible'
        stack.append(f'<layer name="{name}" src="data/{name}.png" x="0" y="0" visibility="{vis}" opacity="1.0"/>')
        z.write(out / f'{name}.png', f'data/{name}.png')
    stack += ['</stack>', '</image>']
    z.writestr('stack.xml', '\n'.join(stack))
    buf = BytesIO(); comp.save(buf, 'PNG'); z.writestr('mergedimage.png', buf.getvalue())
    th = comp.copy(); th.thumbnail((256, 256)); buf = BytesIO(); th.save(buf, 'PNG')
    z.writestr('Thumbnails/thumbnail.png', buf.getvalue())

anchors = {
    'canvas': [W, H],
    'blend': {k: 'plus-lighter' for k in sorted(ADDITIVE)},
    'order': ORDER,
    'pivots': {
        'head-mask': [160, 250], 'eyes-open': [170, 190], 'eyelids': [170, 166],
        'eyeL': [EYE_L['cx'], EYE_L['cy']], 'eyeR': [EYE_R['cx'], EYE_R['cy']],
        'core': [CORE['cx'], CORE['cy']], 'feather': [152, 88], 'filament-light': [262, 21],
        'hand-left': [49, 276], 'hand-right': [240, 271], 'cloak-body': [150, 380],
    },
    'eyes': {'left': EYE_L, 'right': EYE_R},
    'core': {**CORE, 'orbR': CORE_ORB_R, 'ringR': CORE_RING_R},
}
(out / 'rig.json').write_text(json.dumps(anchors, indent=2))
print('layers:', ', '.join(ORDER))

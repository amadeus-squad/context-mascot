"""Build Mnémo's web assets.

Inputs (defaults point to the studio workspace):
  ~/mnemo-studio/art/sprites/mnemo-<state>.png   six full-state images (shared canvas)
  ~/mnemo-studio/art/layers/<layer>.png + rig.json registered rig layers (same canvas)
  art-src/svg/*.svg                              vector parts (ring, eye glow, mouths)
  ~/mnemo-studio/anim/*.webp (optional)          Blender / Synfig loops, copied as-is

Each raster is trimmed to its visible box (the offset is kept in the manifest so
layers stay registered), then written as WebP (quality 85) at @2x (native canvas)
and @1x (half). Writes mnemo/assets/manifest.json.

Usage: python -I scripts/build-assets.py [--studio ~/mnemo-studio]
"""
import argparse
import json
import re
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'mnemo' / 'assets'
STATES = ['idle', 'talk', 'think', 'point', 'happy', 'sleep']
QUALITY = 85


def export(img: Image.Image, dest: Path, name: str) -> dict:
    """Trim, write @1x/@2x webp, return the manifest entry (coordinates in @2x px)."""
    bbox = img.getchannel('A').point(lambda a: 255 if a > 2 else 0).getbbox() or (0, 0, 1, 1)
    # even coordinates so the @1x version stays pixel-aligned
    x0, y0 = bbox[0] // 2 * 2, bbox[1] // 2 * 2
    x1, y1 = min(-(-bbox[2] // 2) * 2, img.width), min(-(-bbox[3] // 2) * 2, img.height)
    crop = img.crop((x0, y0, x1, y1))
    dest.mkdir(parents=True, exist_ok=True)
    p2, p1 = dest / f'{name}@2x.webp', dest / f'{name}@1x.webp'
    crop.save(p2, 'WEBP', quality=QUALITY, method=6, alpha_quality=90)
    crop.resize((max(crop.width // 2, 1), max(crop.height // 2, 1)), Image.LANCZOS).save(
        p1, 'WEBP', quality=QUALITY, method=6, alpha_quality=90)
    return {
        'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0,
        'src1x': str(p1.relative_to(OUT)), 'src2x': str(p2.relative_to(OUT)),
        'bytes1x': p1.stat().st_size, 'bytes2x': p2.stat().st_size,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--studio', default=str(Path.home() / 'mnemo-studio'))
    studio = Path(ap.parse_args().studio).expanduser()
    sprites, layers_dir = studio / 'art' / 'sprites', studio / 'art' / 'layers'

    for sub in ('states', 'layers', 'svg', 'fx'):
        shutil.rmtree(OUT / sub, ignore_errors=True)

    manifest: dict = {'quality': QUALITY, 'units': 'px at @2x (native canvas)'}

    first = Image.open(sprites / f'mnemo-{STATES[0]}.png')
    manifest['canvas'] = {'w': first.width, 'h': first.height}
    manifest['states'] = {s: export(Image.open(sprites / f'mnemo-{s}.png').convert('RGBA'), OUT / 'states', s)
                          for s in STATES}

    rig = json.loads((layers_dir / 'rig.json').read_text())
    manifest['rig'] = {k: v for k, v in rig.items() if k != 'order'}
    manifest['layers'] = {}
    for name in rig['order']:
        entry = export(Image.open(layers_dir / f'{name}.png').convert('RGBA'), OUT / 'layers', name)
        entry['z'] = rig['order'].index(name)
        manifest['layers'][name] = entry

    svg_out = OUT / 'svg'
    svg_out.mkdir(parents=True, exist_ok=True)
    manifest['svg'] = {}
    for svg in sorted((ROOT / 'art-src' / 'svg').glob('*.svg')):
        # strip comments + collapse whitespace (tiny files, inlined by the bundler)
        text = re.sub(r'<!--.*?-->', '', svg.read_text(), flags=re.S)
        text = re.sub(r'>\s+<', '><', re.sub(r'\s+', ' ', text)).strip()
        (svg_out / svg.name).write_text(text)
        manifest['svg'][svg.stem] = {'src': f'svg/{svg.name}', 'bytes': len(text.encode())}

    fx_src = studio / 'anim'
    manifest['fx'] = {}
    for f in sorted(fx_src.glob('*.webp')) if fx_src.exists() else []:
        (OUT / 'fx').mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, OUT / 'fx' / f.name)
        manifest['fx'][f.stem] = {'src': f'fx/{f.name}', 'bytes': f.stat().st_size}

    def total(group: dict, key: str) -> int:
        return sum(v.get(key, 0) for v in group.values())

    manifest['budget'] = {
        'states1x': total(manifest['states'], 'bytes1x'),
        'states2x': total(manifest['states'], 'bytes2x'),
        'layers1x': total(manifest['layers'], 'bytes1x'),
        'layers2x': total(manifest['layers'], 'bytes2x'),
        'svg': total(manifest['svg'], 'bytes'),
        'fx': total(manifest['fx'], 'bytes'),
    }
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    b = manifest['budget']
    print('assets ->', OUT)
    for k, v in b.items():
        print(f'  {k:9s} {v / 1024:7.1f} KB')


if __name__ == '__main__':
    main()

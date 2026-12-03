"""Record every Mnémo 3D state frame by frame from the game's viewer page (frame-exact, any machine speed).
Usage: python -I mnemo3d/record_states.py <viewer url> <out dir> [--fps 24] [--seconds 3.5]
-> <out dir>/<state>.mp4 for the 9 clips + idle-move (moving sideways: cape inertia) + idle-reduced.
Needs Playwright (chromium) and ffmpeg."""
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

CLIPS = ['idle', 'talk', 'think', 'point', 'celebrate', 'sleep', 'wake', 'appear', 'disappear']
ap = argparse.ArgumentParser()
ap.add_argument('url')
ap.add_argument('out')
ap.add_argument('--fps', type=int, default=24)
ap.add_argument('--seconds', type=float, default=3.5)
ap.add_argument('--only', nargs='*')
args = ap.parse_args()
out = Path(args.out)
out.mkdir(parents=True, exist_ok=True)
runs = [(c, f'clip={c}') for c in CLIPS] + [('idle-move', 'clip=idle&move=1'), ('idle-reduced', 'clip=idle&reduced=1')]

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 480, 'height': 560}, device_scale_factor=1)
    for name, query in runs:
        if args.only and name not in args.only:
            continue
        pg.goto(f"{args.url}?step=1&progress=0.6&{query}")
        pg.wait_for_function('!!(window.__viewer && window.__viewer.step)', timeout=90000, polling=250)
        pg.wait_for_timeout(1500)  # model + decoder
        for _ in range(3):
            pg.evaluate('window.__viewer.step(0.001)')
            pg.wait_for_timeout(200)
        tmp = Path(tempfile.mkdtemp())
        canvas = pg.locator('canvas')
        n = int(args.fps * args.seconds)
        for i in range(n):
            pg.evaluate(f'window.__viewer.step({1 / args.fps})')
            canvas.screenshot(path=str(tmp / f'{i:04d}.png'))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(args.fps), '-i', str(tmp / '%04d.png'),
                        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', str(out / f'{name}.mp4')], check=True)
        stats = pg.evaluate('window.__viewer.stats()')
        print(name, stats, flush=True)
        shutil.rmtree(tmp)
    b.close()

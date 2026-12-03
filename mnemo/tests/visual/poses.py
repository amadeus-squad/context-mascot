"""Capture every pose of Mnémo in the playground at 3x scale (for review / docs).
Usage: python -I tests/visual/poses.py <url> <out_dir>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url, out = sys.argv[1], Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    for render in ['Complet (rig)', 'Léger', 'Mouvement réduit']:
        pg = b.new_page(viewport={'width': 1100, 'height': 760}, device_scale_factor=3)
        pg.add_init_script("localStorage.setItem('mnemo.prefs', JSON.stringify({mode:'quiet',snoozeUntil:null,voice:false}))")
        pg.goto(url)
        pg.get_by_role('button', name=render, exact=True).click()
        pg.get_by_label('Mémoire', exact=False).fill('7') if False else None
        pg.locator('#mem').fill('7')
        for pose in ['idle', 'talk', 'think', 'point', 'happy', 'sleep']:
            pg.get_by_role('button', name=pose, exact=True).click()
            pg.wait_for_timeout(700)
            box = pg.locator('.mnemo-mascot').bounding_box()
            pad = 40
            pg.screenshot(path=str(out / f'{render.split()[0].lower()}-{pose}.png'),
                          clip={'x': box['x'] - pad, 'y': box['y'] - pad - 20, 'width': box['width'] + pad * 2, 'height': box['height'] + pad * 2 + 20})
        pg.close()
    b.close()
print('ok')

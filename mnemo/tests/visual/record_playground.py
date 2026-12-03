"""Record a short tour of the playground (every state, transition and mode) with Playwright.
Usage: python -I tests/visual/record_playground.py <url> <out.webm>"""
import shutil
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

url, out = sys.argv[1], Path(sys.argv[2])
tmp = Path(tempfile.mkdtemp())
W, H = 1100, 720

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': W, 'height': H}, record_video_dir=str(tmp), record_video_size={'width': W, 'height': H})
    pg = ctx.new_page()
    pg.add_init_script("localStorage.removeItem('mnemo.prefs')")
    pg.goto(url)
    btn = lambda name: pg.get_by_role('button', name=name, exact=True)
    wait = pg.wait_for_timeout

    wait(4500)                                 # welcome at the gate (spontaneous rule)
    btn('OK').click(); wait(800)
    for v in ['3', '6', '9']:                  # progress ring fills with a spring
        pg.locator('#mem').fill(v); wait(1300)
    btn('Restaurer un souvenir').click(); wait(2200)   # happy: hops + Blender memory dust
    pg.locator('select[aria-label="Réplique"]').select_option('gate-hint')
    btn('Dire').click(); wait(3000)            # point + highlight on « Explorer »
    btn('OK').click(); wait(500)
    for pose in ['think', 'point', 'happy', 'talk', 'idle']:
        btn(pose).click(); wait(1300)
    btn('Auto').first.click(); wait(400)
    pg.get_by_role('button', name='Cosette', exact=False).last.click(); wait(900)   # menu
    pg.get_by_role('menuitem', name='Qui es-tu ?').click(); wait(3200)
    pg.keyboard.press('Escape'); wait(600)
    pg.locator('body').click(position={'x': 600, 'y': 650}); wait(200)
    pg.keyboard.press('m'); wait(2600)         # muted: sleeps docked
    pg.keyboard.press('m'); wait(2600)         # wakes
    btn('OK').click(); wait(400)
    btn('Léger').click(); wait(1800)           # light mode: six images only
    btn('Mouvement réduit').click(); wait(1600)  # reduced motion: static, instant
    btn('happy').click(); wait(900)
    btn('sleep').click(); wait(1200)
    ctx.close()
    b.close()

vid = next(tmp.glob('*.webm'))
out.parent.mkdir(parents=True, exist_ok=True)
shutil.move(str(vid), out)
print('video', out)

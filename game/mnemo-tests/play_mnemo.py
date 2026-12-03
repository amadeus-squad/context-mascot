"""Plays the Mnémo edition like a player would (first person by default):
Mnémo greets, flies in front of the player on the right and keeps up while walking/turning, does
acrobatics, shows the way (E), a memory is collected (celebration), V switches to third person,
M silences him — then the same start with prefers-reduced-motion (no acrobatics).
Usage: python -I mnemo-tests/play_mnemo.py http://127.0.0.1:5180 OUTDIR [--video]"""
import math
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url, out = sys.argv[1], Path(sys.argv[2])
VIDEO = '--video' in sys.argv
out.mkdir(parents=True, exist_ok=True)
fails: list[str] = []


def check(ok, msg):
    print(('  ok   ' if ok else '  FAIL ') + msg)
    if not ok:
        fails.append(msg)


def state(pg):
    return pg.evaluate("""() => { const m = window.__mnemo; const s = m.store.getState();
      return { p: m.bus.pos.toArray(), phase: s.phase, view: s.view, clip: m.clip(), bubble: s.bubble && s.bubble.text,
               collected: s.collected.filter(Boolean).length, mnemo: m.pos(), cam: m.cam(), hero: m.heroVisible() }; }""")


def in_front_right(s):
    """Mnémo relative to the camera: distance ahead along the view, and to the right."""
    c, d, m = s['cam']['p'], s['cam']['d'], s['mnemo']
    v = [m[i] - c[i] for i in range(3)]
    ahead = sum(v[i] * d[i] for i in range(3))
    right = [-d[2], 0, d[0]]                     # horizontal right of the view (y up)
    n = math.hypot(right[0], right[2]) or 1
    side = (v[0] * right[0] + v[2] * right[2]) / n
    return ahead, side


def walk_to(pg, tx, tz, stop=1.0, budget=40.0):
    def pos():
        p = state(pg)['p']
        return p[0], p[2]
    def probe(key):
        a = pos(); pg.keyboard.down(key); pg.wait_for_timeout(500); pg.keyboard.up(key); pg.wait_for_timeout(250); b = pos()
        d = (b[0] - a[0], b[1] - a[1]); n = math.hypot(*d) or 1
        return d[0] / n, d[1] / n
    fw, rt = probe('KeyW'), probe('KeyD')
    t = 0.0
    while t < budget:
        x, z = pos()
        dx, dz = tx - x, tz - z
        dist = math.hypot(dx, dz)
        if dist < stop:
            return True
        a, b = dx * fw[0] + dz * fw[1], dx * rt[0] + dz * rt[1]
        keys = []
        if a > 0.35 * dist: keys.append('KeyW')
        if a < -0.35 * dist: keys.append('KeyS')
        if b > 0.35 * dist: keys.append('KeyD')
        if b < -0.35 * dist: keys.append('KeyA')
        step = 250 if dist > 4 else 120
        for k in keys: pg.keyboard.down(k)
        pg.wait_for_timeout(step)
        for k in keys: pg.keyboard.up(k)
        t += step / 1000
        if not keys:
            fw, rt = probe('KeyW'), probe('KeyD')
    return False


def run(p, label, reduced):
    print(f'== {label}')
    b = p.chromium.launch(args=['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'])  # real GPU, headless
    rec = {'record_video_dir': str(out / 'video'), 'record_video_size': {'width': 1100, 'height': 760}} if VIDEO and not reduced else {}
    ctx = b.new_context(viewport={'width': 1100, 'height': 760}, reduced_motion='reduce' if reduced else 'no-preference', **rec)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url)
    pg.wait_for_function("() => window.__mnemo && window.__mnemo.bus.ready", timeout=60000)
    pg.wait_for_timeout(2500)
    s = state(pg)
    check(s['phase'] == 'following' and s['view'] == 'first', f"starts with the hero, first person ({s['phase']}, {s['view']})")
    check(bool(s['bubble']) and 'Bonjour' in s['bubble'], f"greets: {s['bubble']!r}")
    check(s['hero'] is False, 'hero body hidden in first person')
    ahead, side = in_front_right(s)
    check(1.5 < ahead < 3.5 and 0.3 < side < 1.6, f'in front ({ahead:.2f} m) and on the right ({side:.2f} m)')
    pg.screenshot(path=str(out / f'{label}-1-hello.png'))

    # acrobatics while hovering (not with reduced motion)
    peak = 0.0
    for _ in range(50 if VIDEO else 40):
        pg.wait_for_timeout(300)
        peak = max(peak, pg.evaluate("() => window.__mnemo.flip()"))
    if reduced:
        check(peak < 0.01, f'reduced motion: no acrobatics (max rotation {peak:.2f} rad)')
    else:
        check(peak > 2.0, f'flips / spins while flying (max rotation {peak:.2f} rad)')

    pg.mouse.click(550, 600)
    ok = walk_to(pg, 12, -48, stop=1.2)
    s = state(pg)
    ahead, side = in_front_right(s)
    check(1.0 < ahead < 4.0 and side > 0.1, f'kept up while walking: ahead {ahead:.2f} m, right {side:.2f} m')
    pg.wait_for_timeout(400)
    s = state(pg)
    check(ok and s['collected'] == 1, f"memory collected ({s['collected']})")
    if not reduced:
        check(s['clip'] == 'celebrate', f"celebrates ({s['clip']})")
    pg.screenshot(path=str(out / f'{label}-2-memory.png'))
    pg.wait_for_timeout(3000)
    pg.keyboard.press('KeyE'); pg.wait_for_timeout(500)
    s = state(pg)
    check(bool(s['bubble']) and 'souvenir' in s['bubble'], f"E: shows the way: {s['bubble']!r}")
    if not reduced:
        check(s['clip'] in ('point', 'talk'), f"points ({s['clip']})")
    pg.screenshot(path=str(out / f'{label}-3-talk.png'))
    if VIDEO and not reduced:
        pg.wait_for_timeout(3500)
        walk_to(pg, -18, -24, stop=1.2)
        pg.wait_for_timeout(3500)
    pg.keyboard.press('KeyV'); pg.wait_for_timeout(1500)
    s = state(pg)
    check(s['view'] == 'third' and s['hero'] is True, f"V: third person, hero visible ({s['view']}, {s['hero']})")
    pg.screenshot(path=str(out / f'{label}-4-third.png'))
    if VIDEO and not reduced:
        pg.wait_for_timeout(2500)
        pg.keyboard.press('KeyV'); pg.wait_for_timeout(2500)
    pg.keyboard.press('KeyM'); pg.wait_for_timeout(300)
    check(pg.evaluate("() => window.__mnemo.store.getState().quiet"), 'M: quiet mode on')
    real = [e for e in errs if 'createRoot' not in e]
    check(not real, f'no errors {real[:2]}')
    ctx.close(); b.close()


with sync_playwright() as p:
    run(p, 'motion', False)
    run(p, 'reduced', True)
print('\nPASS' if not fails else f'\n{len(fails)} failure(s)')
sys.exit(1 if fails else 0)

"""Generate Mnémo's French voice: one Piper wav per static line -> opus (WebM, ~24 kbps mono)
+ a lip-sync JSON (one viseme per frame, from the RMS amplitude).

Lines with {placeholders} are skipped (their text changes at runtime; they use the mouth loop).
Usage: python -I scripts/build-voice.py [--model ~/mnemo-studio/voice/fr/fr_FR-siwis-medium.onnx]
Needs: the venv's `piper` (piper-tts), ffmpeg.
"""
import argparse
import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LINES = ROOT / 'mnemo' / 'content' / 'lines.fr.json'
OUT = ROOT / 'mnemo' / 'assets' / 'voice'
FPS = 30


def say(text: str) -> str:
    """Small pronunciation helpers for the TTS only (the bubble keeps the original text)."""
    t = text.replace('Mnémo', 'Mné-mo').replace('…', '... ').replace('« ', '').replace(' »', '')
    return re.sub(r'\s+', ' ', t).strip()


def visemes(wav_path: Path) -> str:
    with wave.open(str(wav_path)) as w:
        rate = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    hop = rate // FPS
    n = len(data) // hop
    rms = np.array([np.sqrt(np.mean(data[i * hop:(i + 1) * hop] ** 2)) for i in range(n)])
    if rms.size == 0:
        return ''
    ref = np.percentile(rms, 95) or 1.0
    level = np.clip(rms / ref, 0, 1)
    # light smoothing so the mouth doesn't flicker; thresholds -> 0 closed, 1 small, 2 open, 3 wide
    level = np.convolve(level, np.ones(3) / 3, mode='same')
    v = np.digitize(level, [0.12, 0.38, 0.72])
    return ''.join(str(int(x)) for x in v)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', default=str(Path.home() / 'mnemo-studio/voice/fr/fr_FR-siwis-medium.onnx'))
    ap.add_argument('--wav-dir', default=str(Path.home() / 'mnemo-studio/voice/fr/lines'))
    ap.add_argument('--only', nargs='*')
    args = ap.parse_args()
    piper = Path(sys.executable).parent / 'piper'
    wav_dir = Path(args.wav_dir)
    wav_dir.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    lines = json.loads(LINES.read_text())
    total = 0
    made = 0
    for line in lines:
        if re.search(r'\{\w+\}', line['text']) or (args.only and line['id'] not in args.only):
            continue
        wav = wav_dir / f"{line['id']}.wav"
        subprocess.run([str(piper), '-m', args.model, '-f', str(wav), '--length-scale', '1.08', '--sentence-silence', '0.15'],
                       input=say(line['text']).encode(), check=True, capture_output=True)
        webm = OUT / f"{line['id']}.webm"
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-ac', '1', '-ar', '24000',
                        '-af', 'highpass=f=80,loudnorm=I=-18:TP=-2:LRA=7',
                        '-c:a', 'libopus', '-b:a', '24k', '-application', 'voip', str(webm)], check=True)
        (OUT / f"{line['id']}.json").write_text(json.dumps({'fps': FPS, 'v': visemes(wav)}))
        total += webm.stat().st_size
        made += 1
    print(f'{made} voice lines, {total / 1024:.0f} KB opus total (lazy-loaded)')


if __name__ == '__main__':
    main()

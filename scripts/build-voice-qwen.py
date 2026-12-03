"""Generate Mnémo's Qwen3-TTS voice: one Ogg/Opus clip per line (or line part) + its lip-sync JSON.

The voice was designed once with Qwen3-TTS VoiceDesign; every clip is spoken with the Base model
cloning that reference clip, so the timbre stays the same everywhere.
Clips are trimmed (no leading/trailing silence), loudness-normalised, mono 24 kHz Opus in Ogg.

- static lines -> assets/voice-qwen/<id>.ogg
- lines with {placeholders} are cut into fixed chunks + value clips, chained at playback:
  assets/voice-qwen/parts/<part>.ogg and the map assets/voice-parts.json.
  Values: numbers 0..maxNumber ({restored} {total} {percent}), and the titles / room filters /
  map views listed in content/voice-vocab.json. A value missing there = that line is not voiced.
Piper clips (`assets/voice/*.webm`, scripts/build-voice.py) stay as the fallback for static lines.

--target game: the 3D game's lines (game/example/mnemo/lines.fr.json) -> game/public/mnemo/voice/<id>.ogg,
  templates cut into chunks + numbers 0..100 and 110..200 (tens), map in game/example/mnemo/voice-parts.json.

Usage (Qwen venv, or ~/mnemo-studio/voice/regen-voice.sh which runs this in Docker):
  HF_HOME=~/mnemo-studio/voice/qwen3/cache/hf ~/mnemo-studio/voice/qwen3/.venv/bin/python -I \
    scripts/build-voice-qwen.py --ref ~/mnemo-studio/voice/qwen3/mnemo-ref.wav [--what lines|parts|all] [--only id ...]
Needs: qwen-tts, soundfile, numpy, ffmpeg.
"""
import argparse
import importlib.util
import json
import re
import subprocess
import time
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MNEMO = ROOT / 'mnemo'
LINES = MNEMO / 'content' / 'lines.fr.json'
VOCAB = MNEMO / 'content' / 'voice-vocab.json'
OUT = MNEMO / 'assets' / 'voice-qwen'
PARTS_OUT = OUT / 'parts'
PARTS_MAP = MNEMO / 'assets' / 'voice-parts.json'
STUDIO = Path.home() / 'mnemo-studio' / 'voice' / 'qwen3'
BASE_MODEL = 'Qwen/Qwen3-TTS-12Hz-1.7B-Base'
DESIGN_MODEL = 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign'
DESIGN_SEED = 1002  # the seed variante-2 was designed with
# the voice as it was designed (design.py, variante 2)
VOICE = "Voix de jeune femme française, chaleureuse, calme, douce, un peu mystérieuse, diction claire."
# how each kind of line is spoken (`tone` in lines.fr.json); added to VOICE as the VoiceDesign instruction
TONES = {
    'accueil': "Ici elle accueille quelqu'un : chaleureuse et curieuse, souriante, la voix qui s'illumine.",
    'guide': "Ici elle montre le chemin : enjouée et vive, comme une amie complice, intonation dynamique.",
    'emerveille': "Ici elle est émerveillée : voix un peu basse, souffle retenu, petites pauses, comme devant un trésor.",
    'mystere': "Ici elle révèle un secret : grave et mystérieuse, lente, voix basse et posée, presque solennelle.",
    'joie': "Ici elle est folle de joie et émue : pleine d'énergie, un grand sourire dans la voix, exclamations sincères.",
    'emu': "Ici elle est émue et tendre : douce, un peu nostalgique, la voix qui se serre légèrement.",
    'rassurant': "Ici elle rassure : patiente, douce et posée, bienveillante, sans aucune impatience.",
    'complice': "Ici elle est complice et amusée : légère, un brin malicieuse, un sourire dans la voix.",
    'chuchote': "Ici elle chuchote : très douce, à voix basse, presque un murmure, comme pour ne réveiller personne.",
    'reveil': "Ici elle se réveille : d'abord ensommeillée et lente, puis surprise et joyeuse.",
    'enthousiaste': "Ici elle est très enthousiaste et amusée : excitée, rythme vif, exclamations franches, rires dans la voix.",
}
# a sentence per tone for the cloned-reference style (--style ref)
TONE_REF_TEXT = {
    'accueil': "Oh, bonjour ! Je suis si contente de vous voir. Entrez, entrez, je vais tout vous montrer.",
    'guide': "Par ici ! Tournez à gauche, puis tout droit. Vous voyez ? C'est facile, je vous accompagne.",
    'emerveille': "Regardez… c'est magnifique. Toutes ces lumières… On dirait un ciel rempli d'étoiles.",
    'mystere': "Écoutez bien. Ce que je vais vous dire, personne ne le sait encore. Tout a commencé il y a très longtemps.",
    'joie': "On a réussi ! Oh, c'est merveilleux ! Je n'arrive pas à y croire, merci, merci !",
    'emu': "Merci… vraiment. Je n'oublierai jamais ce que vous avez fait pour moi.",
    'rassurant': "Ce n'est rien, prenez votre temps. On va y arriver ensemble, je reste à côté de vous.",
    'complice': "Entre nous, j'ai un petit secret. Mais je ne le dis qu'aux voyageurs très curieux.",
    'chuchote': "Chut… parlons tout bas. Tout le monde dort encore, il ne faut réveiller personne.",
    'reveil': "Hmm… quoi ? Oh ! Je me suis endormie ! Bonjour, je suis là, je suis réveillée !",
    'enthousiaste': "Waouh, regarde ça ! C'est génial ! Allez, on y va, vite, vite !",
}
# the sentence the reference variants were generated with (design.py), needed for in-context cloning
REF_TEXT = "Bonjour, je suis Mnémo, le gardien de vos souvenirs. Suivez-moi, il reste tant de choses à retrouver."
# trim both ends (reverse trick), clean the low end, normalise loudness
FILTER = ('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,'
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,'
          'highpass=f=70,loudnorm=I=-18:TP=-2:LRA=7')
PLACEHOLDER = re.compile(r'\{(\w+)\}')
NUMBER_VARS = {'restored', 'total', 'percent'}
VOCAB_KEYS = {'title': 'titles', 'filter': 'filters', 'view': 'views'}

# shared helpers with the Piper build (pronunciation tweaks, RMS -> visemes)
_spec = importlib.util.spec_from_file_location('build_voice', Path(__file__).with_name('build-voice.py'))
piper_build = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(piper_build)

# ---- French numbers (0..999), spelled out so the TTS never guesses ---------------------------
_UNITS = ('zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize '
          'dix-sept dix-huit dix-neuf').split()
_TENS = {2: 'vingt', 3: 'trente', 4: 'quarante', 5: 'cinquante', 6: 'soixante', 8: 'quatre-vingt'}


def _below_100(n: int) -> str:
    if n < 20:
        return _UNITS[n]
    t, u = divmod(n, 10)
    if t in (7, 9):  # soixante-dix…, quatre-vingt-dix…
        base = _TENS[t - 1]
        return f'{base}-et-onze' if n == 71 else f'{base}-{_UNITS[10 + u]}'
    if t == 8:
        return 'quatre-vingts' if u == 0 else f'quatre-vingt-{_UNITS[u]}'
    if u == 0:
        return _TENS[t]
    return f'{_TENS[t]}-et-un' if u == 1 else f'{_TENS[t]}-{_UNITS[u]}'


def french_number(n: int) -> str:
    if n < 100:
        return _below_100(n)
    h, r = divmod(n, 100)
    head = 'cent' if h == 1 else f'{_UNITS[h]} cent' + ('s' if r == 0 else '')
    return head if r == 0 else f'{head} {_below_100(r)}'


# ---- parts -----------------------------------------------------------------------------------
def slug(s: str) -> str:
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-') or 'x'


def clean_chunk(text: str) -> str:
    """A fixed chunk between placeholders, as the TTS should read it."""
    t = piper_build.say(text).replace('%', ' pour cent')
    t = re.sub(r'\s+', ' ', t)
    return t.lstrip(' «»….,;:').rstrip(' «').strip()


def plan_parts(lines: list[dict], vocab: dict) -> tuple[dict, dict[str, str]]:
    """-> (map written to voice-parts.json, {part id: text to speak})"""
    texts: dict[str, str] = {}
    seq: dict[str, list] = {}
    for line in lines:
        pieces = PLACEHOLDER.split(line['text'])  # fixed, var, fixed, var, …, fixed
        out = []
        for i, piece in enumerate(pieces):
            if i % 2:
                out.append({'v': piece})
                continue
            chunk = clean_chunk(piece)
            if chunk:
                # identical chunks ("souvenirs sur") are spoken once and shared
                pid = next((k for k, v in texts.items() if v == chunk), f"{line['id']}.{i // 2}")
                texts[pid] = chunk
                out.append({'t': pid})
        seq[line['id']] = out
    values: dict[str, dict[str, str]] = {}
    for var, key in VOCAB_KEYS.items():
        values[var] = {}
        for value in vocab[key]:
            pid = f'{var}.{slug(value)}'
            texts[pid] = piper_build.say(value)
            values[var][value] = pid
    for n in range(vocab['maxNumber'] + 1):
        texts[f'n.{n}'] = french_number(n)
    return {'lines': seq, 'values': values, 'maxNumber': vocab['maxNumber']}, texts


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--ref', required=True, help='reference clip of the chosen designed voice (wav)')
    ap.add_argument('--what', choices=['lines', 'parts', 'all'], default='all')
    ap.add_argument('--wav-dir', default=str(STUDIO / 'lines'))
    ap.add_argument('--only', nargs='*', help='line ids (lines) or part ids (parts)')
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--target', choices=['mnemo', 'game'], default='mnemo')
    ap.add_argument('--skip-existing', action='store_true', help='keep clips that are already there')
    ap.add_argument('--style', choices=['design', 'ref', 'flat'], default='design',
                    help="design: VoiceDesign with the voice + the line's tone (default); "
                         "ref: Base clone of a reference spoken in that tone; flat: Base clone of the calm reference")
    ap.add_argument('--toned-only', action='store_true', help='only lines/chunks with a tone (values stay as they are)')
    ap.add_argument('--out', help='write every clip here instead of the project (to listen before replacing)')
    args = ap.parse_args()

    jobs = game_jobs(args) if args.target == 'game' else mnemo_jobs(args)
    synthesize(jobs, args)


GAME = ROOT / 'game'
GAME_LINES = GAME / 'example' / 'mnemo' / 'lines.fr.json'
GAME_PARTS = GAME / 'example' / 'mnemo' / 'voice-parts.json'
GAME_OUT = GAME / 'public' / 'mnemo' / 'voice'
GAME_NUMBERS = list(range(0, 101)) + list(range(110, 201, 10))


def game_spoken(template: str) -> str:
    """How a game template is read aloud: '(3/5)' -> '3 sur 5.', '12 m' -> '12 mètres'."""
    t = re.sub(r'\((\{\w+\})/(\{\w+\})\)', r'\1 sur \2.', template)
    return re.sub(r'(\{\w+\}) m\b', r'\1 mètres', t)


def game_jobs(args) -> list:
    data = json.loads(GAME_LINES.read_text())
    texts = {k: piper_build.say(v) for k, v in data['static'].items()}
    texts.update({f'place.{k}': piper_build.say(v) for k, v in data.get('places', {}).items()})
    texts.update({f'bark.{k}.{i}': piper_build.say(v) for k, vs in data.get('barks', {}).items() for i, v in enumerate(vs)})
    seq = {}
    for key, template in data['templates'].items():
        out = []
        for i, piece in enumerate(PLACEHOLDER.split(game_spoken(template))):
            if i % 2:
                out.append({'v': piece})
                continue
            chunk = clean_chunk(piece)
            if chunk:
                pid = next((k for k, v in texts.items() if v == chunk), f'{key}.{i // 2}')
                texts[pid] = chunk
                out.append({'t': pid})
        seq[key] = out
    for n in GAME_NUMBERS:
        texts[f'n.{n}'] = french_number(n)
    GAME_PARTS.write_text(json.dumps({'lines': seq, 'numbers': GAME_NUMBERS}, ensure_ascii=False, indent=1) + '\n')
    tones = data.get('tones', {})

    def tone(cid: str) -> str | None:
        if cid.startswith('n.'):
            return None
        if cid in tones:
            return tones[cid]
        if cid.startswith('place.'):
            return tones.get('place.*')
        if cid.startswith('bark.'):
            return tones.get(cid.rsplit('.', 1)[0])  # "bark.jump.2" -> tone of "bark.jump"
        return tones.get(cid.split('.')[0])  # template chunk "got.1" -> tone of "got"
    return [(cid, text, GAME_OUT, tone(cid)) for cid, text in texts.items() if not args.only or cid in args.only]


def mnemo_jobs(args) -> list:
    all_lines = json.loads(LINES.read_text())
    jobs: list[tuple[str, str, Path]] = []  # (id, text, output dir)
    if args.what in ('lines', 'all'):
        jobs += [(l['id'], piper_build.say(l['text']), OUT, l.get('tone')) for l in all_lines
                 if not PLACEHOLDER.search(l['text']) and (not args.only or l['id'] in args.only)]
    if args.what in ('parts', 'all'):
        parts_map, texts = plan_parts([l for l in all_lines if PLACEHOLDER.search(l['text'])],
                                      json.loads(VOCAB.read_text()))
        PARTS_MAP.write_text(json.dumps(parts_map, ensure_ascii=False, indent=1) + '\n')
        tone = {l['id']: l.get('tone') for l in all_lines}
        # a chunk "restore-one.2" takes its line's tone; values (numbers, titles…) stay plain
        jobs += [(pid, text, PARTS_OUT, tone.get(pid.split('.')[0])) for pid, text in texts.items()
                 if not args.only or pid in args.only]
    return jobs


def tone_refs(tones: set, wav_dir: Path, torch, sf, Qwen3TTSModel) -> dict:
    """--style ref: one reference clip per tone, designed once (VOICE + tone) and kept in wav_dir/tones."""
    ref_dir = wav_dir / 'tones'
    ref_dir.mkdir(parents=True, exist_ok=True)
    missing = [t for t in tones if not (ref_dir / f'{t}.wav').exists()]
    if missing:
        design = Qwen3TTSModel.from_pretrained(DESIGN_MODEL, device_map='cpu', dtype=torch.float32)
        for t in missing:
            torch.manual_seed(DESIGN_SEED)
            wavs, sr = design.generate_voice_design(text=TONE_REF_TEXT[t], language='French',
                                                    instruct=f'{VOICE} {TONES[t]}')
            sf.write(ref_dir / f'{t}.wav', wavs[0], sr)
            print(f'tone reference: {t}', flush=True)
        del design
    return {t: (str(ref_dir / f'{t}.wav'), TONE_REF_TEXT[t]) for t in tones}


def synthesize(jobs: list, args) -> None:
    if args.out:
        jobs = [(cid, text, Path(args.out), tone) for cid, text, _, tone in jobs]
    if args.toned_only:
        jobs = [j for j in jobs if j[3]]
    if args.skip_existing:
        jobs = [j for j in jobs if not (j[2] / f'{j[0]}.ogg').exists()]
    if not jobs:
        return print('nothing to generate')
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    wav_dir = Path(args.wav_dir)
    wav_dir.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(16)
    tones = {j[3] for j in jobs if j[3]}
    if args.style == 'design':
        # every toned line straight from VoiceDesign (same voice description + seed as variante-2, plus the tone);
        # untoned parts (numbers, titles) are cloned from the calm reference so they chain with any line
        speak_toned = Qwen3TTSModel.from_pretrained(DESIGN_MODEL, device_map='cpu', dtype=torch.float32)
    refs = tone_refs(tones, wav_dir, torch, sf, Qwen3TTSModel) if args.style == 'ref' else {}
    base = None
    if args.style != 'design' or any(not j[3] for j in jobs):
        base = Qwen3TTSModel.from_pretrained(BASE_MODEL, device_map='cpu', dtype=torch.float32)
        prompts = {None: base.create_voice_clone_prompt(ref_audio=args.ref, ref_text=REF_TEXT)}
        for t, (wav, text) in refs.items():
            prompts[t] = base.create_voice_clone_prompt(ref_audio=wav, ref_text=text)

    total = 0
    for n, (cid, text, out_dir, tone) in enumerate(jobs, 1):
        t = time.time()
        out_dir.mkdir(parents=True, exist_ok=True)
        if args.style == 'design' and tone:
            torch.manual_seed(DESIGN_SEED)
            wavs, sr = speak_toned.generate_voice_design(text=text, language='French', instruct=f'{VOICE} {TONES[tone]}')
        else:
            torch.manual_seed(args.seed)
            prompt = prompts[tone if args.style == 'ref' else None]
            wavs, sr = base.generate_voice_clone(text=text, language='French', voice_clone_prompt=prompt)
        raw = wav_dir / f'{cid}.raw.wav'
        clean = wav_dir / f'{cid}.wav'
        sf.write(raw, wavs[0], sr)
        # 16-bit mono 24 kHz master: what the visemes are measured on and what gets encoded
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-af', FILTER, '-ac', '1', '-ar', '24000',
                        '-c:a', 'pcm_s16le', str(clean)], check=True)
        ogg = out_dir / f'{cid}.ogg'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(clean), '-c:a', 'libopus', '-b:a', '32k',
                        '-application', 'voip', str(ogg)], check=True)
        (out_dir / f'{cid}.json').write_text(json.dumps({'fps': piper_build.FPS, 'v': piper_build.visemes(clean)}))
        raw.unlink()
        total += ogg.stat().st_size
        print(f'[{n}/{len(jobs)}] {cid} ({tone or "-"}): {time.time() - t:.0f}s', flush=True)
    print(f'{len(jobs)} Qwen3 voice clips, {total / 1024:.0f} KB Ogg/Opus total (lazy-loaded)')


if __name__ == '__main__':
    main()

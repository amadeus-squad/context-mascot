# Cosette's voice

Cosette (formerly Mnémo) speaks with one voice everywhere, made with **Qwen3-TTS** (Alibaba Qwen, Apache-2.0,
[github.com/QwenLM/Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS)). The site only ships the audio files; it never loads the model.

## How it was made

1. **Voice design** (`Qwen3-TTS-12Hz-1.7B-VoiceDesign`): « voix de jeune femme française, chaleureuse, calme,
   douce, un peu mystérieuse, diction claire ». Three variants were generated on the same sentence; variant 2 was kept
   as the reference clip.
2. **Every clip** is spoken by `Qwen3-TTS-12Hz-1.7B-Base`, which clones that reference, so the timbre stays the same.
   Each clip is trimmed (no leading or trailing silence), loudness-normalised (-18 LUFS), and stored as mono Ogg/Opus at 32 kbps.
   It comes with a lip-sync JSON (one mouth shape per frame, at 30 fps).

## Emotion

Each line has a `tone` in `lines.fr.json` (the game uses the `tones` map in `game/example/mnemo/lines.fr.json`):
`accueil`, `guide`, `emerveille`, `mystere`, `joie`, `emu`, `rassurant`, `complice`, `chuchote`, `reveil`, `enthousiaste`.
`scripts/build-voice-qwen.py` (`TONES`) turns the tone into a spoken instruction. `--style` picks how it is used:

- `design` (default): the clip comes straight from VoiceDesign, with the voice description, the variant 2 seed and the tone.
- `ref`: the clip comes from Base, cloning a short reference recorded in that tone.
- `flat`: the old calm clone, with no tone.

Lines are written for speaking, with short sentences and expressive punctuation (…, !, ?). Line chunks take their line's tone.
Values (numbers, titles) stay plain, so they chain with any line.

## Files

| Path | Contents |
| --- | --- |
| `mnemo/assets/voice-qwen/<id>.ogg` + `.json` | the static lines (no `{placeholder}`) |
| `mnemo/assets/voice-qwen/parts/*.ogg` + `.json` | lines with values, cut into parts: fixed chunks, numbers `n.0`…`n.100`, titles, room names, map views |
| `mnemo/assets/voice-parts.json` | for each line with values, the reading order of its parts |
| `mnemo/content/voice-vocab.json` | the values that get recorded: memory titles, room names, map views, highest number |
| `mnemo/assets/voice/<id>.webm` | Piper (`fr_FR-siwis-medium`) clips of the static lines: fallback only |

## At playback (`src/voice/`)

- A static line plays its Qwen3 clip. If that clip is missing, the browser can't play Ogg/Opus, or the file fails
  to load, the Piper clip plays instead.
- A line with values (`{restored} souvenirs sur {total}…`) chains its parts, all preloaded. The voice key is frozen
  with the bubble text, so the voice says what the bubble shows.
- If a value was not recorded (a title missing from `voice-vocab.json`, or a number above `maxNumber`), the line
  stays unvoiced: the text shows and the mouth loops. Voices are never mixed.
- The *talk* mouth follows the lip-sync of the part that is playing. It stays closed while the clip loads and after it ends.
- The voice is off unless enabled in Réglages → Voix. Muting stops the current clip and any parts still to come.

## Regenerate

When a line or the vocabulary changes, use one command (Docker, CPU, same versions as the studio venv):

```bash
~/mnemo-studio/voice/regen-voice.sh                    # everything
~/mnemo-studio/voice/regen-voice.sh --what parts       # only lines with values
~/mnemo-studio/voice/regen-voice.sh --only gate-welcome
```

The Dockerfile, `requirements.lock` and the reference clip live in `~/mnemo-studio/voice/`. The script is
`scripts/build-voice-qwen.py`. On CPU, expect about 40 s per line and 10 s per short part.

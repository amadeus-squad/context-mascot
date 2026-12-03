# Mnémo — credits and licenses

Mnémo is an original character made for the Nuit de l'Info 2026 challenge
« Faire revenir une mascotte d'antan » (CESI Arras). No copyrighted character or asset is used.

## Art and media (this project)

| Asset | Origin | License |
|---|---|---|
| Six state images (`assets/states/*`) | Team's approved character sheet `mnemo-ui-states.png`, cut out with `scripts/cut_states.py` | Team's own work (same license as this repo) |
| Rig layers (`assets/layers/*`), `.kra` / `.xcf` / `.ora` sources | Derived from the idle image with `scripts/split_layers.py` (OpenCV inpainting), opened in Krita and GIMP | Team's own work |
| SVG parts (ring, eye glow, mouths) | Drawn for this project (`art-src/svg`), checked/exported with Inkscape | Team's own work |
| Memory dust + halo (`assets/fx/*`) | Rendered in Blender from `art-src/blender/memory_dust.py` | Team's own work |
| Voice (`assets/voice/*.webm`) | Generated offline with Piper TTS, voice `fr_FR-siwis-medium` | Voice model: CC BY 4.0, SIWIS French Speech Synthesis Database (Honnet et al., Idiap) — attribution required |
| French dialogue (`content/lines.fr.json`) | Written for this project | Team's own work |

## Runtime dependencies (shipped to the browser)

| Package | Use | License |
|---|---|---|
| `motion` (Framer Motion) | layered rig animation, springs, crossfades | MIT |
| `react`, `react-dom` | UI (host's copy) | MIT |
| `zod` | validation of dialogue and preferences (host's copy) | MIT |

## Tools used to build (not shipped)

| Tool | Used for | License |
|---|---|---|
| Python 3 + Pillow, NumPy, SciPy, OpenCV (headless) | cut-out, layer split, inpainting, manifest, lip-sync | PSF / MIT-CMU / BSD-3 / BSD-3 / Apache-2.0 |
| rembg (IS-Net model) | background matte for dark parts | MIT (model: Apache-2.0) |
| Krita | layered `.kra` source of the rig | GPL-3.0 |
| GIMP | layered `.xcf` source of the rig | GPL-3.0 |
| Inkscape | SVG parts check/export | GPL-2.0+ |
| Blender | memory-dust particles and halo | GPL-2.0+ |
| ImageMagick | contact sheets, previews | ImageMagick License |
| ffmpeg | opus encoding, video | GPL |
| Piper TTS | offline French voice | GPL-3.0 (piper-tts 1.8) |
| Playwright | screenshots, videos, smoke tests | Apache-2.0 |
| Kdenlive | demo video editing | GPL-2.0+ |
| Vite, Vitest, TypeScript | build and tests | MIT / MIT / Apache-2.0 |

Not used: Synfig Studio (the hem/feather sway is done with transforms on separate layers,
lighter and smoother than a PNG sequence), OpenToonz, Rive, Lottie, any AI/LLM at runtime.

#!/usr/bin/env bash
# Rebuild every art step: cut states -> split rig layers -> Krita/GIMP sources -> web assets -> previews.
# Needs: ~/mnemo-tools/.venv (pillow numpy scipy opencv rembg), krita, gimp-console, imagemagick.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STUDIO="${MNEMO_STUDIO:-$HOME/mnemo-studio}"
PY="${MNEMO_PY:-$HOME/mnemo-tools/.venv/bin/python}"
SPRITES="$STUDIO/art/sprites"; LAYERS="$STUDIO/art/layers"; IMG="$ROOT/docs/img"

"$PY" -I "$ROOT/scripts/cut_states.py" "$ROOT/art-src/source/mnemo-ui-states.png" "$SPRITES"
"$PY" -I "$ROOT/scripts/split_layers.py" "$SPRITES/mnemo-idle.png" "$LAYERS"

# Layered sources: Krita (.kra) and GIMP (.xcf) from the OpenRaster stack
krita --nosplash "$LAYERS/mnemo-idle-rig.ora" --export --export-filename "$LAYERS/mnemo-idle-rig.kra" >/dev/null 2>&1
gimp-console -i --quit --batch-interpreter=python-fu-eval -b "
from gi.repository import Gimp, Gio
img = Gimp.file_load(Gimp.RunMode.NONINTERACTIVE, Gio.File.new_for_path('$LAYERS/mnemo-idle-rig.ora'))
Gimp.file_save(Gimp.RunMode.NONINTERACTIVE, img, Gio.File.new_for_path('$LAYERS/mnemo-idle-rig.xcf'), None)
" >/dev/null 2>&1
mkdir -p "$ROOT/art-src/rig"
cp "$LAYERS/mnemo-idle-rig.kra" "$LAYERS/mnemo-idle-rig.xcf" "$LAYERS/mnemo-idle-rig.ora" "$LAYERS/rig.json" "$ROOT/art-src/rig/"

"$PY" -I "$ROOT/scripts/build-assets.py" --studio "$STUDIO"

# Previews
mkdir -p "$IMG"
cd "$LAYERS"
ORDER=(cloak-body hem-glow hand-left hand-right progress-ring core-orb head-mask eyes-open eyelids feather filament-light _reassembled)
magick montage -label '%t' "${ORDER[@]/%/.png}" -tile 6x -geometry 301x426+10+10 \
  -background '#1b2238' -fill '#eef2ff' -pointsize 16 "$IMG/contact-sheet-layers.png"
magick \
  \( "$SPRITES/mnemo-idle.png" -background '#0b1030' -alpha remove -gravity north -splice 0x34 -fill '#eef2ff' -pointsize 20 -annotate +0+6 'Original (cut-out)' \) \
  \( _reassembled.png -background '#0b1030' -alpha remove -gravity north -splice 0x34 -fill '#eef2ff' -pointsize 20 -annotate +0+6 'Reassembled rig (11 layers)' \) \
  \( "$SPRITES/mnemo-idle.png" _reassembled.png -compose difference -composite -alpha off -level 0,25% -gravity north -splice 0x34 -fill '#eef2ff' -pointsize 20 -annotate +0+6 'Difference x4' \) \
  +append -scale 150% "$IMG/original-vs-rig.png"
cd "$SPRITES"
magick montage -label '%t' mnemo-{idle,talk,think,point,happy,sleep}.png -tile 6x -geometry +8+8 \
  -background '#0b1030' -fill '#eef2ff' -pointsize 16 "$IMG/states.png"
echo "done"

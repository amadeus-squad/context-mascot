#!/usr/bin/env bash
# Copy the Mnémo module into the host (Humanity Archive) as src/mnemo/, plus its adapter.
# The module stays self-contained: delete src/mnemo/ + src/app/mnemoAdapter.ts and restore
# the lazy import in App.tsx, and the host is exactly as before.
# Usage: scripts/sync-to-host.sh [host_dir]   (default: ~/ammar/defi)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${1:-$HOME/ammar/defi}"
DEST="$HOST/src/mnemo"

[ -f "$HOST/src/store/archiveStore.ts" ] || { echo "not a Humanity Archive host: $HOST" >&2; exit 1; }
mkdir -p "$DEST"
rsync -a --delete "$ROOT/mnemo/src/" "$DEST/src/"
rsync -a --delete "$ROOT/mnemo/content/" "$DEST/content/"
rsync -a --delete --exclude '*.py' "$ROOT/mnemo/assets/" "$DEST/assets/"
cp "$ROOT/mnemo/CREDITS.md" "$DEST/CREDITS.md" 2>/dev/null || true
cat > "$DEST/README.md" <<'EOF'
# src/mnemo — vendored copy of the Mnémo module

Source of truth: the `context-mascot` repo (`mnemo/`). Do not edit here: run
`scripts/sync-to-host.sh` from that repo. The only host file that knows Mnémo is
`src/app/mnemoAdapter.ts`, mounted once in `src/app/App.tsx`.
EOF
cp "$ROOT/mnemo/host/humanity-archive/mnemoAdapter.ts" "$HOST/src/app/mnemoAdapter.ts"
echo "synced -> $DEST"

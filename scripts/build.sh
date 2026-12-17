#!/usr/bin/env bash
# Bundle the extension into dist/<uuid>.shell-extension.zip, containing only
# runtime files (no dev tooling, type definitions, or node_modules).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "build: node is required to read metadata.json" >&2
  exit 1
fi

UUID="$(node -p "require('./metadata.json').uuid" 2>/dev/null || true)"
if [ -z "$UUID" ] || [ "$UUID" = "undefined" ]; then
  echo "build: metadata.json is missing a valid 'uuid' field" >&2
  exit 1
fi

for required in metadata.json extension.js; do
  if [ ! -f "$required" ]; then
    echo "build: missing required file: $required" >&2
    exit 1
  fi
done

OUT_DIR="$ROOT_DIR/dist"
OUT_FILE="$OUT_DIR/$UUID.shell-extension.zip"
STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT

# Copy runtime files/directories into the staging directory.
for item in metadata.json extension.js prefs.js stylesheet.css schemas locale; do
  if [ -e "$item" ]; then
    cp -R "$item" "$STAGE_DIR/"
  fi
done

# Compile GSettings schemas if the extension ships any.
if [ -d "$STAGE_DIR/schemas" ] && compgen -G "$STAGE_DIR/schemas/*.gschema.xml" >/dev/null; then
  if command -v glib-compile-schemas >/dev/null 2>&1; then
    glib-compile-schemas "$STAGE_DIR/schemas"
  else
    echo "build: warning: glib-compile-schemas not found; schemas left uncompiled" >&2
  fi
fi

mkdir -p "$OUT_DIR"
rm -f "$OUT_FILE"

if command -v zip >/dev/null 2>&1; then
  (cd "$STAGE_DIR" && zip -q -r "$OUT_FILE" .)
elif command -v python3 >/dev/null 2>&1; then
  python3 - "$STAGE_DIR" "$OUT_FILE" <<'PY'
import os
import sys
import zipfile

stage, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    for root, _dirs, files in os.walk(stage):
        for name in files:
            path = os.path.join(root, name)
            zf.write(path, os.path.relpath(path, stage))
PY
else
  echo "build: need either 'zip' or 'python3' to create the bundle" >&2
  exit 1
fi

echo "Built $OUT_FILE"

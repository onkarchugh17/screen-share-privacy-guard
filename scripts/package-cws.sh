#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

VERSION="$(python3 -c "import json; print(json.load(open('manifest.json'))['version'])")"
OUT_DIR="$ROOT_DIR/dist"
OUT_ZIP="$OUT_DIR/screen-share-privacy-guard-v${VERSION}.zip"

echo "1) Validating manifest.json..."
python3 -c "import json; m=json.load(open('manifest.json')); assert m['manifest_version']==3; assert len(m['name'])<=45, f'name too long: {len(m[\"name\"])}'; assert len(m['description'])<=132, f'description too long: {len(m[\"description\"])}'; print(f'OK (name={len(m[\"name\"])}, desc={len(m[\"description\"])})')"

echo "2) Checking JS syntax..."
find src -name '*.js' -print0 | xargs -0 -n1 node --check

echo "3) Running test suite..."
node --test tests/detectors.test.js tests/tab-masker.test.js tests/extension-integration.test.js

echo "4) Packaging Chrome Web Store zip..."
mkdir -p "$OUT_DIR"
rm -f "$OUT_ZIP"
zip -r -9 "$OUT_ZIP" manifest.json icons src -x "*.DS_Store" "*__MACOSX*"

echo "✅ Created CWS package: $OUT_ZIP"
unzip -l "$OUT_ZIP"

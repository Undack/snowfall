#!/usr/bin/env bash
# Verify the build is reproducible: rebuild from the lockfile, re-hash dist/,
# and compare against the committed SHA256SUMS.
set -euo pipefail
cd "$(dirname "$0")/.."

./scripts/build.sh
./scripts/hash.sh

if git diff --exit-code -- SHA256SUMS >/dev/null; then
  echo "OK: build is reproducible (SHA256SUMS unchanged)."
else
  echo "MISMATCH: dist/ differs from the committed SHA256SUMS." >&2
  git diff -- SHA256SUMS
  exit 1
fi

#!/usr/bin/env bash
# Generate SHA256SUMS over the dist/ directory (deterministic, sorted paths).
set -euo pipefail
cd "$(dirname "$0")/.."

( cd dist && find . -type f -print0 | sort -z | xargs -0 sha256sum ) > SHA256SUMS
echo "Wrote SHA256SUMS ($(wc -l < SHA256SUMS) files)."

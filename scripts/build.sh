#!/usr/bin/env bash
# Reproducible build: install exact deps from the lockfile and build to dist/.
set -euo pipefail
cd "$(dirname "$0")/.."

npm ci
npm run build

echo "Built to dist/"

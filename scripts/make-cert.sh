#!/usr/bin/env bash
# Generate a self-signed cert for LOCAL HTTPS testing (serve.mjs).
# NOTE: a service worker will NOT register with a self-signed cert — use
# `mkcert` for a locally-trusted cert, or test over http://localhost instead.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p cert
openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
  -keyout cert/key.pem \
  -out cert/cert.pem \
  -subj "/CN=snowfall" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

echo "Wrote cert/cert.pem and cert/key.pem."
echo "For a cert the browser trusts, use: mkcert -install && mkcert -key-file cert/key.pem -cert-file cert/cert.pem localhost 127.0.0.1 <your-lan-ip>"

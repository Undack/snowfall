# Vendored dependencies

Snowfall vendors several third-party artifacts so the repo is self-contained
and the build is reproducible. This file records what they are and where they
came from.

## tor-js — the Tor client (WASM)

- **What:** `vendor/tor-js/` — `tor_js.js` (JS glue), `tor_js_bg.wasm` (compiled
  Arti Tor client), and type declarations.
- **Package:** `tor-js@0.4.3` ("WebAssembly bindings for arti-client Tor functionality").
- **License:** MIT OR Apache-2.0.
- **How it's built:** `wasm-pack build rust` (release, with `wasm-opt`) on the
  `tor-js` Rust crate, which depends on `arti-client` from a fork of Arti
  (`voltrevo-arti`). Build command reference: `scripts/build.sh --release` in
  the upstream `tor-js` repo.
- **Used by:** `src/torClient.ts` (loads the WASM and calls `client.fetch`).
- **Verification (Tier 1):** treated as a pinned binary. Its hash is recorded in
  `SHA256SUMS` and it is not rebuilt as part of the app build. Rebuilding it from
  source (Tier 2) would require the `voltrevo-arti` Rust source + toolchain and is
  out of scope for now.

## Scramjet — the rewriter

- **What:** `public/scramjet/` (`scramjet.js`, `scramjet.wasm`) and
  `public/controller/` (`controller.api.js`, `controller.inject.js`,
  `controller.sw.js`).
- **Packages:** `@mercuryworkshop/scramjet@2.1.0`,
  `@mercuryworkshop/scramjet-controller@0.1.0`,
  `@mercuryworkshop/scramjet-utils@0.1.0`.
- **License:** AGPL-3.0-only (this is why Snowfall is AGPL-3.0).
- **How it's obtained:** copied from each npm package's `dist/` directory at the
  pinned versions above (see `package.json`). The `scramjet.wasm` rewriter is a
  compiled Rust (oxc/rustls) binary shipped in the npm package.
- **Used by:** `index.html` (loads the bundles), `src/main.ts` (controller),
  `src/torTransport.ts` (transport), `public/sw.js` (service worker).
- **Verification (Tier 1):** pinned npm versions; hashes recorded in `SHA256SUMS`.
  Rebuilding the rewriter from source requires the Scramjet Rust toolchain
  (rustup, wasm-bindgen, `wasm-opt`, a `wasm-snip` fork) and is out of scope.

## @hazae41/kcp patch

- **What:** `patches/@hazae41+kcp+1.1.6.patch` (applied by `patch-package` on
  `npm install` via the `postinstall` script).
- **Why:** MSS fragmentation (1376), an `una` off-by-one fix, and a WINS handler
  for the Snowflake transport.
- **Note:** `@hazae41/cursor` is pinned to `2.0.7` via the `overrides` field in
  `package.json` (that version references the Node `Buffer` global, which
  `src/polyfill.ts` supplies).

## Tor / Arti WASM provenance (for a future Tier 2 rebuild)

The `vendor/tor-js/tor_js_bg.wasm` was built from the `voltrevo-arti` fork of
Arti. The Rust source is not currently vendored; a full source-rebuild pipeline
would require either vendoring that source or storing a `.patch` + pinned
upstream commit. This is intentionally deferred.

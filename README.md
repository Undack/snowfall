# Snowfall

> **[Live: undack.github.io/snowfall](https://undack.github.io/snowfall/)**

Browse the web through the Tor network — entirely in your browser. No install, no extension, no proxy server in the middle.

Snowfall runs a full [Tor](https://www.torproject.org/) client compiled to WebAssembly ([Arti](https://arti.torproject.org/)) and reaches the Tor network through [Snowflake](https://snowflake.torproject.org/) (disguised as ordinary WebRTC traffic to volunteer proxies). Pages are rendered in a sandboxed frame with [Scramjet](https://github.com/MercuryWorkshop/scramjet), and page JavaScript is **off by default** for anonymity.

The result is a more protective take on the old "tor2web" idea: the static host only ever serves the app shell and never sees your target traffic, because it leaves your browser directly over Snowflake.

## How it works

```
browser
  ├─ Arti/WASM Tor client (bootstraps over a Snowflake WebRTC bridge)
  ├─ Scramjet rewriter (HTML/CSS/JS) inside a proxied iframe
  └─ Snowfall transport (Scramjet ProxyTransport → the in-page Tor client)
```

- **No backend.** The site is a static build; all Tor traffic originates in the visitor's browser.
- **JS off by default.** A toggle re-enables it with a warning, since running site scripts can deanonymize you.
- **Cookies are session-scoped.** Cleared on reload so sites can't correlate visits across sessions.

## Develop

```bash
npm install          # installs deps + applies the KCP patch
npm run dev          # vite dev server on http://127.0.0.1:5173
```

## Build & run

```bash
npm run build        # outputs static site to dist/
npm run serve        # serve dist/ over plain HTTP on http://127.0.0.1:8081
```

A **secure origin is required** (service workers and WebRTC need it). `localhost`/`127.0.0.1` counts, so `npm run serve` works for local testing. To test from another machine, SSH-forward the port:

```bash
ssh -L 8081:127.0.0.1:8081 user@your-host
# then open http://localhost:8081/
```

For a real HTTPS server on this machine, `npm run serve:https` uses a self-signed cert (generate it first with `scripts/make-cert.sh`); note that service workers will **not** register with a self-signed cert — use a trusted cert (e.g. `mkcert`) or a static host.

## Deploy

Snowfall is a static site, so any static host works (Netlify, Vercel, Cloudflare Pages, GitHub Pages, nginx). Build with `npm run build` and serve `dist/` over HTTPS. See [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md) for the full rundown.

### Deploy your own fork on GitHub Pages

The build is path-relative, so it works at any repo name with no configuration.

1. **Fork** this repo (or use "Use this template").
2. **Enable Actions** on the fork (GitHub disables them on forks until you approve).
3. **Enable Pages** — in Settings → Pages set *Source* to *GitHub Actions*, or run:

   ```bash
   gh api -X POST repos/<you>/<repo>/pages -f build_type=workflow
   ```

4. Push (or let the existing workflow run). Your site will be at:

   ```
   https://<your-username>.github.io/<repo-name>/
   ```

The `.github/workflows/deploy.yml` workflow builds and deploys automatically on every push to `master`.

## Verifying the build

`scripts/build.sh` produces the site; `scripts/verify.sh` rebuilds and compares `SHA256SUMS`. See [VENDOR.md](VENDOR.md) for the provenance of the vendored binaries (tor-js WASM, Scramjet).

## Limitations

- **WebSockets** aren't supported (the Tor client is HTTP-only).
- Sites with aggressive anti-bot (e.g. DuckDuckGo search) may challenge or block Tor traffic.
- `.onion` browsing works but is slow/reliable-dependent over Snowflake.
- JavaScript is disabled by default; some sites render nothing without it.

## License

[AGPL-3.0](LICENSE). Scramjet is AGPL-3.0-only; Arti/tor-js is MIT OR Apache-2.0. See [VENDOR.md](VENDOR.md).

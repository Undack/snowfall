# Snowfall

In recent years, with an increase in surveillance and a growing need for privacy online, privacy is becoming scarce. To this end, using the Tor network, even for simple things like searching for health information or just browsing websites, can be advisable, to keep advertisers and organisations from getting their hands on your data.

Snowfall is a browser-based Tor client that runs entirely in the browser, without needing installations, extensions, or third party servers.

Snowfall runs a full Tor client compiled to WebAssembly (Arti) and reaches the Tor network through Snowflake, which disguises the traffic as ordinary WebRTC traffic to volunteer proxies. Pages are rendered in a sandboxed frame with Scramjet, and page JavaScript is off by default for anonymity.

Try it at https://undack.github.io/snowfall/

## How it works

```
browser
  | Arti/WASM Tor client (bootstraps over a Snowflake WebRTC bridge)
  | Scramjet rewriter (HTML/CSS/JS) inside a proxied iframe
  | Snowfall transport (Scramjet ProxyTransport to the in-page Tor client)
```

- **No backend.** The site is a static build; all Tor traffic originates in the visitor's browser.
- **JavaScript off by default.** A toggle re-enables it with a warning, since running site scripts can deanonymize you.
- **Cookies are session-scoped.** Cleared on reload so sites cannot correlate visits across sessions.

## Deploy

Snowfall is a static site. Build it with `npm run build` and serve the `dist/` directory over HTTPS (service workers and WebRTC need a secure origin).

### Deploy your fork to GitHub Pages

The build is path-relative, so it works at any repository name with no configuration.

1. Fork this repository (or use "Use this template").
2. Enable Actions on the fork (GitHub disables them on forks until you approve).
3. Enable Pages. In Settings, Pages, set Source to GitHub Actions, or run:

   ```bash
   gh api -X POST repos/<you>/<repo>/pages -f build_type=workflow
   ```

4. Push. Your site will be at `https://<your-username>.github.io/<repo-name>/`.

The `.github/workflows/deploy.yml` workflow builds and deploys automatically on every push.

### Static hosts

Netlify, Vercel, and Cloudflare Pages all work the same way:

1. Connect the repository.
2. Set the build command to `npm run build`.
3. Set the publish directory to `dist`.

HTTPS is provided automatically.

### Self-host with Docker and Caddy

Serve `dist/` with Caddy for automatic HTTPS.

```dockerfile
FROM node:22 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
```

```caddyfile
:443 {
    root * /srv
    file_server
}
```

```bash
docker build -t snowfall .
docker run -p 443:443 snowfall
```

## Verifying the build

`scripts/build.sh` installs exact dependencies and builds the site. `scripts/verify.sh` rebuilds it and checks the output against the committed `SHA256SUMS`.

## Security and anonymity

The host serves only the app shell. All Tor traffic originates in the visitor's browser and leaves over Snowflake, so the host never sees the target traffic and the service worker never fetches a target directly.

- **JavaScript is disabled by default.** Proxied pages run no scripts unless the user enables JavaScript, which blocks the largest deanonymization vector (client-side fingerprinting and exfiltration).
- **Cookies are session-scoped.** They are cleared on every app load, so a site cannot correlate visits across sessions.
- **Known limits.** Enabling JavaScript can deanonymize; strict sites may challenge or block Tor; WebSockets are unsupported; a self-signed certificate prevents the service worker from registering (use localhost or a trusted certificate).

To report a security issue, open a private advisory on GitHub rather than a public issue.

## Vendored dependencies

- **tor-js** (`vendor/tor-js/`): the Arti Tor client compiled to WebAssembly. Package `tor-js@0.4.3`, licensed MIT OR Apache-2.0. Loaded by `src/torClient.ts`; treated as a pinned binary whose hash is in `SHA256SUMS`.
- **Scramjet** (`public/scramjet/` and `public/controller/`): the rewriter and controller. Packages `@mercuryworkshop/scramjet@2.1.0`, `@mercuryworkshop/scramjet-controller@0.1.0`, and `@mercuryworkshop/scramjet-utils@0.1.0`, licensed AGPL-3.0-only (which is why Snowfall is AGPL-3.0).
- **KCP patch** (`patches/@hazae41+kcp+1.1.6.patch`): applied by `patch-package` on install for the Snowflake transport. `@hazae41/cursor` is pinned to `2.0.7` via the `overrides` field.

## Limitations

- **WebSockets** are not supported (the Tor client is HTTP-only).
- Sites with aggressive anti-bot (for example DuckDuckGo search) may challenge or block Tor traffic.
- `.onion` browsing works but is slower and less reliable over Snowflake.
- JavaScript is disabled by default, so some sites render nothing without it.

## License

AGPL-3.0. See [LICENSE](LICENSE).

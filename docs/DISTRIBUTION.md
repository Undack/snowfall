# Distribution

Snowfall is a **static site with no backend**. The Tor client runs in the
visitor's browser; the host only serves the built files and never sees target
traffic. This makes distribution very low-friction.

## What you need

1. Build: `npm ci && npm run build` → `dist/`.
2. Serve `dist/` over **HTTPS** on a **trusted** certificate (service workers
   and WebRTC require a secure context; `localhost` also qualifies for testing).

## Options

### 1. Static host (easiest)

Any static host works. Build and upload `dist/`:

- **Netlify / Vercel / Cloudflare Pages / Render / Railway** — point the build
  command at `npm run build` and the publish directory at `dist/`. HTTPS is
  automatic.
- **GitHub Pages** — publish `dist/` (or a build action); HTTPS is automatic.

This is the recommended path. Nothing runs server-side.

### 2. Self-host with a tiny static server

```bash
npm run build
npx serve dist            # or any static file server
```

Then terminate TLS with something that provides a trusted cert. The easiest is
**Caddy**, which provisions Let's Encrypt certificates automatically:

```
snowfall.example.com {
    root * /srv/snowfall/dist
    file_server
}
```

Or put `dist/` behind nginx + certbot.

### 3. Docker (one command)

A minimal image that serves `dist/` with Caddy:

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

```dockerfile
# Caddyfile
:80 {
    root * /srv
    file_server
}
```

```bash
docker build -t snowfall .
docker run -p 443:443 -e ... snowfall
```

## Trust model & verification

The host *can* tamper with the served JavaScript/WASM. Mitigate this by:

1. Building from this repo (reproducible: `scripts/verify.sh`).
2. Distributing the signed `SHA256SUMS` so operators/users can confirm the
   served `dist/` matches the published build.

The target traffic is always end-to-end through Tor (Snowflake/WebRTC) from the
browser, so the host can never observe it — regardless of how the static files
are delivered.

# Security & anonymity

## Trust model

Snowfall is a static web app. The host serves only the app shell (HTML, JS,
WASM, and the Scramjet bundles). **All Tor traffic originates in the visitor's
browser** and leaves over Snowflake/WebRTC; the host never sees the target
traffic and the service worker never fetches a target directly.

The trust boundaries are therefore:

1. **The host** — it serves the code, so it could serve tampered JS/WASM. This
   is mitigated by a reproducible build + signed `SHA256SUMS` (see
   `scripts/verify.sh`), which lets an operator or user confirm the served
   `dist/` matches the published build.
2. **Snowflake** — the broker and volunteer proxies see the visitor's real IP
   (inherent to how Snowflake works), but not the content (Tor encrypts it).
3. **Tor** — the exit node sees the decrypted target traffic, as with any Tor
   browsing.

## Anonymity properties

- **JavaScript is disabled by default.** Proxied pages run no scripts unless the
  user explicitly enables JS (with a warning). This blocks the largest
  deanonymization vector: client-side fingerprinting and exfiltration.
- **Cookies are session-scoped.** They live in the controller's IndexedDB store
  and are cleared on every app load, so a site cannot correlate visits across
  sessions (even as the Tor exit IP changes).
- **Requests are forwarded through Tor only.** The Scramjet transport calls the
  in-page Arti/WASM client; there is no fallback to direct fetching.

## Known limitations

- **Enabling JavaScript** runs site code, which can deanonymize the user. The
  toggle exists for functionality, not anonymity.
- **Strict sites** (e.g. DuckDuckGo search) challenge or block Tor exit IPs.
- **WebSockets** are unsupported (the Tor client is HTTP-only).
- **`.onion`** browsing works but is slower and less reliable over Snowflake.
- The service worker requires a **trusted certificate** (or `localhost`); a
  self-signed cert will silently prevent proxying.
- The browser's **User-Agent** is forwarded to targets (standard for these
  proxies), so it is visible to visited sites.

## Reporting

To report a security issue, open a private advisory on GitHub (Security →
Advisories) rather than a public issue.

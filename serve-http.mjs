// Minimal HTTP static file server for localhost testing (dist/).
//
// Unlike serve.mjs, this serves over plain HTTP on loopback only. "localhost"
// is a secure context, so the service worker (and therefore the /service/
// proxy path + WebRTC/Snowflake) works without a TLS certificate. Reach it
// from another machine via an SSH local forward, e.g.:
//
//   ssh -L 8080:127.0.0.1:8080 <user>@<box-ip>
//   then open http://localhost:8080/
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT ?? 8081);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const server = http.createServer((req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = path.join(root, pathname);
    if (!file.startsWith(root)) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      });
      res.end(data);
    });
  } catch (e) {
    res.writeHead(400);
    res.end("bad request");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`serving dist/ over HTTP on ${HOST}:${PORT}`);
  console.log(`open http://localhost:${PORT}/  (or SSH-forward: ssh -L ${PORT}:127.0.0.1:${PORT} <user>@<box-ip>)`);
});

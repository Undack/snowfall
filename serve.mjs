// Minimal HTTPS static file server for the built app (dist/).
// HTTPS is required because WebRTC needs a secure context.
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const PORT = Number(process.env.PORT ?? 8444);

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

const server = https.createServer(
  {
    key: fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "cert/key.pem")),
    cert: fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "cert/cert.pem")),
  },
  (req, res) => {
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
  },
);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`serving dist/ over HTTPS on 0.0.0.0:${PORT}`);
  console.log(`open https://<box-ip>:${PORT}/  (accept the self-signed cert warning)`);
});

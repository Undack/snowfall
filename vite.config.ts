import { defineConfig } from "vite";

export default defineConfig({
  // Relative base so the built site works at any path (GitHub Pages project
  // sites, sub-directories, or a custom-domain root). The app resolves its own
  // runtime base in src/main.ts.
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
});

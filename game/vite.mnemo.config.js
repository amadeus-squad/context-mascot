// Mnémo edition of the ecctrl example: same app as `vite.config.js` (dev), served over plain
// local HTTP (no self-signed certificate), so any browser and Playwright can open it.
//   dev:     npx vite -c vite.mnemo.config.js
//   build:   npx vite build -c vite.mnemo.config.js   -> dist-mnemo/
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: "example/",
  publicDir: "../public/",
  base: "./",
  server: { host: "127.0.0.1", port: 5180, strictPort: true, open: false },
  preview: { host: "127.0.0.1", port: 5181, strictPort: true },
  build: { outDir: "../dist-mnemo", emptyOutDir: true },
});

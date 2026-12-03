import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [react()],
  server: { port: 5199, fs: { allow: ['..'] } },
  build: { outDir: '../dist-playground', emptyOutDir: true, target: 'es2022' },
});

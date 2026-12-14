// SPDX-License-Identifier: AGPL-3.0-only
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@platform': fileURLToPath(new URL('./src/platform/browser.ts', import.meta.url)),
      '@transport': fileURLToPath(new URL('./src/api/http.ts', import.meta.url)),
    },
  },
  // source maps ship with the build on purpose: the code is open, and a stack trace from a user should be readable
  build: { outDir: 'dist', sourcemap: true, target: 'es2022' },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8080', changeOrigin: false } },
    fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] },
  },
});

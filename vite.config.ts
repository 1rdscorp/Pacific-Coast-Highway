import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: process.env.VITE_CACHE ?? 'node_modules/.vite',
  base: './', // relative paths, so the build runs from any folder or host
  build: { target: 'es2023', chunkSizeWarningLimit: 6000, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { port: 5173 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 180000, hookTimeout: 180000 /* on a computer that is busy with something else */ },
});

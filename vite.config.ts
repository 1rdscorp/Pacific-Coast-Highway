import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';

/** Whoever gets a copy of the game gets the list of its sources with it: CREDITS.md goes into every build, next to THIRD_PARTY_LICENSES.txt from public/. */
const credits: Plugin = {
  name: 'credits',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'CREDITS.md', source: readFileSync(new URL('CREDITS.md', import.meta.url), 'utf8') });
  },
};

export default defineConfig({
  cacheDir: process.env.VITE_CACHE ?? 'node_modules/.vite',
  base: './', // relative paths, so the build runs from any folder or host
  plugins: [credits],
  build: { target: 'es2023', chunkSizeWarningLimit: 7000 /* kB: three.js, the physics engine and the game in one file */, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  server: { port: 5173 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', testTimeout: 180000, hookTimeout: 180000 /* on a computer that is busy with something else */ },
});

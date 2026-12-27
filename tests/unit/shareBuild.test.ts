/** The page for sharing carries models as packed text. The game has to get out of it what was put in, whether a model came with the game or was put there by hand. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { asJson } = (await import(new URL('../../tools/share/pack.mjs', import.meta.url).href)) as { asJson(name: string, bytes: Uint8Array): string };
const FOLDER = resolve(__dirname, '../../public/models');
const { models } = JSON.parse(readFileSync(resolve(FOLDER, 'models.json'), 'utf8')) as { models: Record<string, { file: string }> };
const read = (file: string) => readFileSync(resolve(FOLDER, file));

/** Files as a host has them, and the code of the game that was built for such hosts. */
let host: Record<string, string | Uint8Array> = {};
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_BINARY', 'json');
  vi.stubGlobal('self', globalThis);
  vi.stubGlobal('fetch', async (url: string) => new Response(host[url] as BodyInit, { status: host[url] ? 200 : 404 }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('the page for sharing', () => {
  it('gives the game every model as it was, in much less room', async () => {
    const { loadBytes, unpacked } = await import('../../src/core/files');
    let [before, after] = [0, 0];
    for (const { file } of Object.values(models)) {
      const bytes = read(file);
      const text = asJson(file, bytes);
      host = { [`${file}.json`]: text };
      expect(Buffer.from(await unpacked(await loadBytes(file))).equals(bytes), file).toBe(true);
      before += bytes.length;
      after += text.length;
    }
    expect(after / before).toBeLessThan(0.7);
  });

  it('has models in it that the game can read, and leaves map data alone', async () => {
    const { ModelLibrary } = await import('../../src/assets/ModelLibrary');
    const { file } = models['traffic-suv']!;
    host = { 'models.json': JSON.stringify({ format: 1, models: { own: { file: 'own.glb', about: '' } } }), 'own.glb.json': asJson('own.glb', read(file)) };
    const names: string[] = [];
    (await new ModelLibrary('').get('own')).traverse((o: THREE.Object3D) => { names.push(o.name); });
    expect(names).toContain('lod0');
    const map = read(file);
    expect(Buffer.from((JSON.parse(asJson('road.bin', map)) as { base64: string }).base64, 'base64').equals(map)).toBe(true);
  });

  it('does not pack what gets no smaller', () => {
    const pictures = randomBytes(5000);
    expect((JSON.parse(asJson('mine.glb', pictures)) as { base64: string }).base64).toBe(pictures.toString('base64'));
  });
});

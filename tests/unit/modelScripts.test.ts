/** The scripts behind `npm run models`: whoever has Node can make the placeholders again, and gets those that came with the game. */
import { readFileSync } from 'node:fs';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { isPlaceholder } from './ownModel';

interface Entry { id: string; file: string }
const script = async <T>(name: string): Promise<T> => (await import(new URL(`../../tools/models/${name}.mjs`, import.meta.url).href)) as T;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
/** What two models that look the same have in common, whatever computer has made them: triangles by material, and the pictures that Node has not packed itself. */
function contents(doc: Document): { triangles: Record<string, number>; pictures: Buffer[] } {
  const root = doc.getRoot();
  const triangles: Record<string, number> = {};
  for (const p of root.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    const material = p.getMaterial()!.getName();
    triangles[material] = (triangles[material] ?? 0) + p.getIndices()!.getCount() / 3;
  }
  return { triangles, pictures: root.listTextures().filter((t) => t.getMimeType() === 'image/webp').map((t) => Buffer.from(t.getImage()!)) };
}

// no other program is found now, neither Python nor anything else that only some computers have
beforeAll(() => { vi.stubEnv('PATH', ''); });
afterAll(() => { vi.unstubAllEnvs(); });

// the vehicles take minutes, the bridges need the map, and the rocks a download
it.each(['buildings', 'guardrail', 'lighthouse', 'plants', 'roadside', 'signs', 'trail'])('%s come out of their script as they are in the game, with nothing but Node', async (part) => {
  const { make } = await script<{ make(entry: Entry): Promise<{ doc: Document }> }>('make');
  const { default: entries } = await script<{ default: Entry[] }>(`parts/${part}`);
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    const { doc } = await make(entry);
    if (!isPlaceholder(entry.id)) continue; // somebody's own model has taken its place
    const [made, there] = [contents(doc), contents(await io.readBinary(new Uint8Array(readFileSync(`public/models/${entry.file}`))))];
    expect(made.triangles, entry.id).toEqual(there.triangles);
    expect(made.pictures.length, entry.id).toBe(there.pictures.length);
    made.pictures.forEach((picture, k) => expect(picture.equals(there.pictures[k]!), `the picture of ${entry.id}`).toBe(true));
  }
});

/** What the player is told about a file that is no model, and what happens to one that is, before the game gets it. */
import { gzipSync } from 'node:zlib';
import { Document, NodeIO } from '@gltf-transform/core';
import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelLibrary } from '../../src/assets/ModelLibrary';
import { LostDownload } from '../../src/core/files';

/** A model with one empty object of each name. `extension` is one that it cannot do without. */
async function glb(names: string[], extension?: string): Promise<Uint8Array> {
  const doc = new Document();
  const scene = doc.createScene();
  for (const name of names) scene.addChild(doc.createNode(name));
  const { json } = await new NodeIO().writeJSON(doc);
  if (extension) json.extensionsUsed = json.extensionsRequired = [extension];
  const text = new TextEncoder().encode(JSON.stringify(json).padEnd(4096)); // chunks end at a multiple of four bytes
  const file = new Uint8Array(20 + text.length);
  const head = new DataView(file.buffer);
  [0x46546c67, 2, file.length, text.length, 0x4e4f534a].forEach((v, k) => head.setUint32(4 * k, v, true));
  file.set(text, 20);
  return file;
}

const said: string[] = [];
const logged: string[] = [];
const prepared: string[] = [];
/** A library with one model, `file`, in which the game looks for three objects. */
function library(file: Uint8Array | string): ModelLibrary {
  const files = { 'models.json': JSON.stringify({ format: 1, models: { car: { file: 'car.glb', about: '', nodes: ['cabin', 'wheel_fl', 'wheel_fr'] } } }), 'car.glb': file };
  vi.stubGlobal('fetch', async (url: string) => new Response(files[url as keyof typeof files] as BodyInit));
  return new ModelLibrary('', (message) => said.push(message), (id, model) => prepared.push(`${id}: ${model.children.map((o) => o.name).join()}`));
}

beforeEach(() => {
  for (const list of [said, logged, prepared]) list.length = 0;
  vi.stubGlobal('self', globalThis);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation((text: string) => logged.push(text));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the library of models', () => {
  it('tells how to export if the file is something else', async () => {
    for (const other of ['{"asset":{"version":"2.0"}}', 'BLENDER-v500', 'solid']) {
      await expect(library(other).get('car')).rejects.toThrow();
      expect(said.pop()).toBe('Model car.glb is not a GLB file. In Blender choose File, Export, glTF 2.0, with the format glTF Binary (.glb).');
    }
  });

  it('tells so if it cannot read a compressed one', async () => {
    await expect(library(await glb([], 'KHR_draco_mesh_compression')).get('car')).rejects.toThrow();
    expect(said).toEqual([expect.stringMatching(/^Model car\.glb could not be read: .* Export it with compression off\.$/)]);
  });

  it('tells so in the same way if something in it is beyond the game', async () => {
    const models = library(await glb([]));
    prepared.push = () => { throw new TypeError('no colour'); };
    await expect(models.get('car')).rejects.toThrow();
    Reflect.deleteProperty(prepared, 'push');
    expect(said).toEqual(['Model car.glb could not be read: no colour']);
  });

  it('does without a model that has turned out to be beyond the game', async () => {
    const models = library(await glb(['door']));
    await models.get('car');
    models.refuse(['car', 'van'], new TypeError('no colour'));
    expect(said).toEqual([
      'The game cannot use your car.glb or van.glb and shows a plain shape instead. To find out what is to blame, export it again without some of its objects. Details: no colour']);
    await expect(models.get('car')).rejects.toThrow('no colour');
  });

  it('reads a model that was packed with gzip, and says about half a package that it is no model', async () => {
    const packed = new Uint8Array(gzipSync(await glb(['cabin', 'wheel_fl', 'wheel_fr'])));
    expect((await library(packed).get('car')).children.map((o) => o.name)).toEqual(['cabin', 'wheel_fl', 'wheel_fr']);
    expect([said, logged]).toEqual([[], []]);
    await expect(library(packed.slice(0, packed.length >> 1)).get('car')).rejects.toThrow();
    expect(said).toEqual([expect.stringMatching(/^Model car\.glb is not a GLB file/)]);
  });

  it('tells nobody about a lost connection if whoever has asked will ask again, and asks only once each time', async () => {
    const models = library(await glb(['cabin', 'wheel_fl', 'wheel_fr']));
    const { fetch } = globalThis;
    let asked = 0;
    let gone = true;
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.endsWith('.glb')) return fetch(url);
      asked++;
      return gone ? new Response('', { status: 503 }) : fetch(url);
    });
    await expect(models.get('car', true)).rejects.toThrow(LostDownload);
    expect([asked, said]).toEqual([1, []]);
    gone = false;
    expect((await models.get('car', true)).children.length).toBe(3);
  });

  it('puts the names right, names in one line what is missing, and prepares a model once for all who want it', async () => {
    const models = library(await glb(['Wheel FL.001', 'door']));
    const names = (model: THREE.Object3D) => model.children.map((o) => o.name);
    expect(names(await models.get('car'))).toEqual(['wheel_fl', 'door']);
    expect(names(await models.get('car'))).toEqual(['wheel_fl', 'door']);
    expect(prepared).toEqual(['car: wheel_fl,door']);
    expect(logged).toEqual(['Model car.glb has no object called cabin or wheel_fr (see docs/MODELS.md)']);
    expect(said).toEqual([]);
  });
});

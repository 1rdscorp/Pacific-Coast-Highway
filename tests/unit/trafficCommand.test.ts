/** `npm run traffic` with a car made in the usual ways of Blender, without any levels of detail: tests/blender/car.py. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { getBounds, NodeIO, type Node, type Root } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { plainName } from '../../src/assets/fromBlender';
import { isPlaceholder } from './ownModel';

const PROJECT = resolve(__dirname, '../..');
const COMMAND = resolve(PROJECT, 'tools/models/simplify.mjs');
const folder = mkdtempSync(join(tmpdir(), 'pch-'));
const file = join(folder, 'car.glb');
const run = () => execFileSync(process.execPath, [COMMAND, file], { encoding: 'utf8' });
const read = async (): Promise<Root> => (await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(file)).getRoot();
let root: Root;
let said: string;
beforeAll(async () => {
  copyFileSync(resolve(__dirname, '../blender/car.glb'), file);
  said = run();
  root = await read();
});
afterAll(() => rmSync(folder, { recursive: true }));

const under = (node: Node): Node[] => [node, ...node.listChildren().flatMap(under)];
const level = (k: number): Node[] => under(root.listNodes().find((node) => node.getName() === `lod${k}`)!);
const pieces = (nodes: Node[]) => nodes.flatMap((node) => node.getMesh()?.listPrimitives() ?? []);
const triangles = (nodes: Node[]): number => pieces(nodes).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);
const WHEELS = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
const middle = (node: Node) => {
  const { min, max } = getBounds(node);
  return min.map((v, k) => (v + max[k]!) / 2);
};

describe('npm run traffic', () => {
  it('makes two plainer versions of a model that has only one, and tells how many triangles they have', () => {
    const [near, second, third] = [0, 1, 2].map((k) => triangles(level(k)));
    expect(second).toBeLessThan(near! * 0.5);
    expect(third).toBeLessThan(second! * 0.7);
    expect(third).toBeGreaterThan(50);
    expect(said).toContain(`lod1: ${second} triangles`);
    expect(said).toContain(`lod2: ${third} triangles`);
  });

  it('keeps every wheel an object of its own, in its place', () => {
    for (const k of [1, 2]) {
      for (const name of WHEELS) {
        const [before, after] = [level(0), level(k)].map((nodes) => nodes.find((node) => plainName(node.getName()) === name)!);
        middle(after!).forEach((v, axis) => expect(Math.abs(v - middle(before!)[axis]!), `${name} in lod${k}`).toBeLessThan(0.03));
      }
    }
  });

  it('keeps the materials that mean something, and closes the windows from far away', () => {
    const names = (k: number) => new Set(pieces(level(k)).map((p) => plainName(p.getMaterial()!.getName())));
    for (const name of ['paint', 'brakelight', 'reverselight', 'window_glass']) expect(names(1), 'lod1').toContain(name);
    expect(names(2), 'lod2').toContain('window');
    for (const p of pieces(level(2))) expect([p.getMaterial()!.getAlpha(), p.getMaterial()!.getDoubleSided()], 'and shows both sides of everything, as Blender made it').toEqual([1, true]);
  });

  it('makes them anew when it is run again, and leaves nothing of the old ones in the file', async () => {
    const before = { nodes: root.listNodes().length, meshes: root.listMeshes().length, accessors: root.listAccessors().length };
    expect(run()).toBe(said);
    const again = await read();
    expect({ nodes: again.listNodes().length, meshes: again.listMeshes().length, accessors: again.listAccessors().length }).toEqual(before);
  });

  it('says so if there is no such vehicle or file, and leaves the models of the game alone', () => {
    const says = (what: string) => spawnSync(process.execPath, [COMMAND, what], { encoding: 'utf8' }).stderr;
    expect(says('zeppelin')).toMatch(/^Which vehicle\? One of .*suv/);
    expect(says(join(folder, 'bus.glb'))).toMatch(/^There is no file .*bus\.glb/);
    if (isPlaceholder('traffic-suv')) expect(says('suv')).toMatch(/^suv\.glb is the one that came with the game/);
  });
});

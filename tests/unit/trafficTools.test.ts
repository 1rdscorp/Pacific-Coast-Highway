/** What the scripts for the trucks, the bus and the motorcycle of traffic are built on (tools/models/traffic): bodies like clay, halves of finished models, details that are left out from far away. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Document, Node } from '@gltf-transform/core';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type Body = (x: number, y: number, z: number) => number;
type Point = [number, number, number];
type Entry = [THREE.BufferGeometry | THREE.BufferGeometry[], string];
interface Skin { p: Point[]; t: [number, number, number][] }
interface Model { doc: Document; material(name: string, hex: number, look?: object): object; mesh(name: string, parts: [unknown, object][], options?: object): Node; write(path: string): Promise<void> }
interface Clay {
  bone(from: Point, to: Point, r0: number, r1?: number): Body;
  egg(at: Point, half: Point): Body;
  fuse(r: number, ...bodies: Body[]): Body;
  clay(body: Body, box: { from: Point; to: Point; cell?: number; half?: boolean }): Skin;
  figure(skin: Skin, how: object): [THREE.BufferGeometry, string][];
  stripe(f: (p: Point) => number, half: number): (p: Point) => number;
}

const script = async <T>(name: string): Promise<T> => (await import(new URL(`../../tools/models/${name}.mjs`, import.meta.url).href)) as T;
let shapes: Clay;
let lib: { Model: new (name: string) => Model };
const folder = mkdtempSync(join(tmpdir(), 'traffic-'));
beforeAll(async () => { [shapes, lib] = await Promise.all([script<Clay>('traffic/clay'), script<typeof lib>('lib')]); });
afterAll(() => { rmSync(folder, { recursive: true }); });

const corners = (g: THREE.BufferGeometry, name = 'position'): THREE.Vector3[] => {
  const at = g.getAttribute(name);
  return Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k));
};
const triangles = (g: THREE.BufferGeometry): number => (g.index ?? g.getAttribute('position')).count / 3;
/** Edges that belong to one triangle only. */
function rim({ p, t }: Skin): [Point, Point][] {
  const open = new Map<string, [Point, Point]>();
  for (const [a, b, c] of t) for (const [i, j] of [[a, b], [b, c], [c, a]] as const) if (!open.delete(`${j} ${i}`)) open.set(`${i} ${j}`, [p[i]!, p[j]!]);
  return [...open.values()];
}

describe('bodies like clay', () => {
  const box = { from: [-0.4, -0.4, -0.4] as Point, to: [0.4, 0.6, 0.4] as Point, cell: 0.03 };

  it('get a skin without holes that lies on them', () => {
    const body = shapes.fuse(0.06, shapes.egg([0, 0, 0], [0.2, 0.15, 0.25]), shapes.bone([0, 0, 0], [0.1, 0.45, 0], 0.08, 0.05));
    const skin = shapes.clay(body, box);
    expect(skin.t.length).toBeGreaterThan(500);
    expect(rim(skin)).toEqual([]);
    expect(Math.max(...skin.p.map((p) => Math.abs(body(...p))))).toBeLessThan(1e-4);
  });

  it('come as a left half that is open in the middle only', () => {
    const skin = shapes.clay(shapes.egg([0, 0.1, 0], [0.3, 0.2, 0.25]), { ...box, half: true });
    expect(Math.min(...skin.p.filter((_, k) => skin.t.some((t) => t.includes(k))).map(([x]) => x))).toBe(0);
    expect(rim(skin).length).toBeGreaterThan(10);
    for (const [a, b] of rim(skin)) expect([a[0], b[0]]).toEqual([0, 0]);
  });

  it('keep narrow stripes all the way round when they are thinned out', () => {
    const skin = shapes.clay(shapes.egg([0, 0, 0], [0.3, 0.3, 0.3]), box);
    const before = skin.t.length;
    const parts = shapes.figure(skin, { finish: 'dull', zones: [{ in: shapes.stripe(([, y]) => y - 0.05, 0.004), finish: 'chrome' }] });
    const [band] = parts.find(([, finish]) => finish === 'chrome')!;
    for (const { y } of corners(band)) expect(Math.abs(y - 0.05)).toBeLessThan(0.006);
    const angles = corners(band).map(({ x, z }) => Math.atan2(x, z)).sort((a, b) => a - b);
    expect(Math.max(...angles.slice(1).map((a, k) => a - angles[k]!))).toBeLessThan(0.7);
    expect(parts.reduce((sum, [g]) => sum + triangles(g), 0)).toBeLessThan(before / 3);
  });
});

it('a finished model gives its left half: cut in the middle, moved, in colors, without what nobody wants', async () => {
  const model = new lib.Model('box');
  const [paint, metal, letters] = ['paint', 'metal', 'letters'].map((name) => model.material(name, 0xffffff, { vertexColors: true })) as [object, object, object];
  const colored = (g: THREE.BufferGeometry) => g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(0.5), 3));
  model.mesh('body', [[colored(new THREE.BoxGeometry(2, 1, 4)), paint], [colored(new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(-0.6, 0, 0)), metal], [colored(new THREE.BoxGeometry(0.1, 0.1, 0.1).translate(0.5, 2, 0)), letters]]);
  model.mesh('wheel_fl', [[colored(new THREE.BoxGeometry(1, 1, 1).translate(3, 0, 0)), metal]]);
  const file = join(folder, 'box.glb');
  await model.write(file);
  const { leftHalf } = await script<{ leftHalf(file: string, how: object): Promise<[THREE.BufferGeometry, string][]> }>('traffic/reuse');
  const list = await leftHalf(file, { finishOf: (name: string) => ({ paint: 'paint', metal: 'satin' })[name] ?? null, leave: /^wheel_/, ahead: 10 });
  expect(list.map(([, finish]) => finish)).toContain('paint');
  const [half] = list.find(([, finish]) => finish === 'paint')!;
  const { min, max } = new THREE.Box3().setFromPoints(corners(half));
  expect([...min.toArray(), ...max.toArray()]).toEqual([0, -0.5, 8, 1, 0.5, 12].map((v) => expect.closeTo(v, 5)));
  for (const { x } of corners(half, 'color')) expect(x).toBeCloseTo(0.5, 2);
  expect(list.filter(([, finish]) => finish !== 'paint').reduce((sum, [g]) => sum + triangles(g), 0), 'the other side, letters, wheels').toBe(0);
});

it('a color that is brighter than white is stored as white, and does not begin again at black', () => {
  const model = new lib.Model('white');
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 4 }, () => [1, 0.5, 1.004, 1.25]).flat()), 4));
  model.mesh('pane', [[g, model.material('glass', 0xffffff, { vertexColors: 'small', opacity: 0.6 })]]);
  const [p] = model.doc.getRoot().listMeshes()[0]!.listPrimitives();
  expect(p!.getAttribute('COLOR_0')!.getElement(0, [])).toEqual([1, expect.closeTo(0.5, 2), 1, 1]);
});

it('details are in the near and the middle level only, and dark zones of the paint stay dark', async () => {
  vi.spyOn(console, 'log').mockReturnValue();
  const { write } = await script<{ write(m: Model, size: object, design: object): Model }>('traffic/levels');
  const DARK = [0.2, 0.2, 0.2];
  const plain = (tint: number[] | null, x: number): Entry => {
    const g = new THREE.BoxGeometry(1, 1, 1, 6, 6, 6).translate(x, 1, 0);
    if (tint) g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: g.getAttribute('position').count * 3 }, (_, k) => tint[k % 3]!), 3));
    return [g, 'paint'];
  };
  const { doc } = write(new lib.Model('test'), { axles: [1, -1], track: [1, 1], wheel: { radius: 0.3, width: 0.2 } }, {
    whole: [plain([1, 1, 1], -2), plain(DARK, 2)], fine: { whole: [[new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(0, 3, 0), 'chrome']] }, wheels: { rim: 0.2, style: { holes: 5 } }, tint: DARK,
  });
  const bodies = [0, 1, 2].map((k) => doc.getRoot().listNodes().find((node) => node.getName() === `lod${k}`)!.listChildren().find((node) => node.getName() === 'body')!);
  const high = bodies.map((node) => {
    const [low, up] = [new THREE.Vector3(), new THREE.Vector3()];
    for (const p of node.getMesh()!.listPrimitives()) up.y = Math.max(up.y, low.fromArray(p.getAttribute('POSITION')!.getMaxNormalized([])).multiplyScalar(node.getScale()[0]).y + node.getTranslation()[1]);
    return up.y;
  });
  expect(high).toEqual([expect.closeTo(3.1, 2), expect.closeTo(3.1, 2), expect.closeTo(1.5, 2)]);
  for (const node of bodies) {
    const color = node.getMesh()!.listPrimitives().find((p) => p.getMaterial()!.getName() === 'paint')!.getAttribute('COLOR_0')!;
    const greens = new Set(Array.from({ length: color.getCount() }, (_, k) => Math.round(color.getElement(k, [])[1]! * 10) / 10));
    expect([...greens].sort()).toEqual([0.2, 1]);
  }
});

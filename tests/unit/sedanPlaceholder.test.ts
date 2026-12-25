import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

type Vec = [x: number, y: number, z: number];

/** What this test reads of a glTF file. */
interface Gltf {
  nodes: { name: string; mesh?: number; children?: number[]; translation?: Vec; rotation?: number[]; scale?: Vec }[];
  meshes: { primitives: { material: number; indices: number; attributes: { POSITION: number } }[] }[];
  materials: { name: string; alphaMode?: string; doubleSided?: boolean }[];
  accessors: { count: number; min: Vec; max: Vec; bufferView: number; byteOffset?: number }[];
  images: { bufferView: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

/** Metres, from the plan of the car. */
const PLAN = {
  length: 4.9, width: 1.85, withMirrors: 2.08, height: 1.45, clearance: 0.14, frontOverhang: 0.95,
  frontAxle: 1.415, rearAxle: -1.415, frontTrack: 1.59, rearTrack: 1.6, tyreRadius: 0.334,
};
const LAMPS = ['brakelight', 'headlight', 'indicator_left', 'indicator_right', 'reverselight', 'taillight'];
const WHEELS: [id: string, x: number, z: number][] = [
  ['fl', PLAN.frontTrack / 2, PLAN.frontAxle], ['fr', -PLAN.frontTrack / 2, PLAN.frontAxle],
  ['rl', PLAN.rearTrack / 2, PLAN.rearAxle], ['rr', -PLAN.rearTrack / 2, PLAN.rearAxle],
];

const models = resolve(__dirname, '../../public/models');
const file = readFileSync(resolve(models, 'vehicles/sedan.glb'));
const list = JSON.parse(readFileSync(resolve(models, 'models.json'), 'utf8')) as { models: Record<string, { made?: string }> };
/** A model of your own need not keep to the plan of the placeholder. */
const placeholder = list.models['sedan']?.made === createHash('sha256').update(file).digest('hex').slice(0, 16);

const jsonLength = file.readUInt32LE(12);
const car = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8')) as Gltf;
const binary = 20 + jsonLength + 8; // where the numbers and pictures begin
const node = (name: string) => car.nodes.find((n) => n.name === name)!;
const partsOf = (name: string) => car.meshes[node(name).mesh!]!.primitives;
const materialsOf = (name: string) => partsOf(name).map((p) => car.materials[p.material]!.name).sort();
/** The box round some of the parts of an object, as [lowest, highest] corner. */
function boxOf(name: string, materials = materialsOf(name)): [Vec, Vec] {
  const parts = partsOf(name).filter((p) => materials.includes(car.materials[p.material]!.name));
  const boxes = parts.map((p) => car.accessors[p.attributes.POSITION]!);
  const corner = (side: 'min' | 'max') => [0, 1, 2].map((k) => Math[side](...boxes.map((b) => b[side][k]!))) as Vec;
  return [corner('min'), corner('max')];
}

/** All points of one material of an object. */
function pointsOf(name: string, material: string): Vec[] {
  const part = partsOf(name).find((p) => car.materials[p.material]!.name === material)!;
  const { count, bufferView, byteOffset = 0 } = car.accessors[part.attributes.POSITION]!;
  const view = car.bufferViews[bufferView]!;
  const start = binary + (view.byteOffset ?? 0) + byteOffset;
  const step = view.byteStride ?? 12;
  return Array.from({ length: count }, (_, i) => [0, 4, 8].map((k) => file.readFloatLE(start + i * step + k)) as Vec);
}

describe.runIf(placeholder)('the placeholder sedan', () => {
  it('has its wheels and calipers where the plan puts them, turned like the car', () => {
    for (const [id, x, z] of WHEELS) {
      for (const name of [`wheel_${id}`, `caliper_${id}`]) {
        const { translation, rotation, scale } = node(name);
        translation!.forEach((v, k) => expect(v, name).toBeCloseTo([x, PLAN.tyreRadius, z][k]!, 4));
        expect(rotation ?? [0, 0, 0, 1], name).toEqual([0, 0, 0, 1]);
        expect(scale ?? [1, 1, 1], name).toEqual([1, 1, 1]);
      }
      const [low, high] = boxOf(`wheel_${id}`);
      expect(high[1], id).toBeCloseTo(PLAN.tyreRadius, 3);
      expect(low[1], id).toBeCloseTo(-PLAN.tyreRadius, 3);
      expect(high[0] - low[0], id).toBeGreaterThan(0.21);
      expect(high[0] - low[0], id).toBeLessThan(0.23);
    }
  });

  it('is as long, wide and high as planned', () => {
    const [low, high] = boxOf('body');
    expect(low[1]).toBeCloseTo(PLAN.clearance, 2);
    expect(high[1]).toBeCloseTo(PLAN.height, 2);
    expect(high[2] - PLAN.frontAxle).toBeCloseTo(PLAN.frontOverhang, 2);
    expect(high[2] - low[2]).toBeCloseTo(PLAN.length, 2);
    expect(high[0] - low[0]).toBeCloseTo(PLAN.withMirrors, 2);
    expect(high[0] + low[0]).toBeCloseTo(0, 3);
    const belowTheMirrors = pointsOf('body', 'paint').filter(([, y]) => y < 0.9);
    expect(2 * Math.max(...belowTheMirrors.map(([x]) => x))).toBeCloseTo(PLAN.width, 2);
  });

  it('has a steering wheel in front of the driver, leaning towards the dashboard', () => {
    const { translation, rotation } = node('steering_wheel');
    expect(translation![0]).toBeGreaterThan(0.3); // on the left
    expect(rotation![0]).toBeGreaterThan(0.1);
    expect([rotation![1], rotation![2]]).toEqual([0, 0]);
  });

  it('has every lamp the game lights, on its own side', () => {
    expect(materialsOf('body')).toEqual(expect.arrayContaining(LAMPS));
    expect(boxOf('body', ['indicator_left'])[0][0]).toBeGreaterThan(0);
    expect(boxOf('body', ['indicator_right'])[1][0]).toBeLessThan(0);
    expect(boxOf('body', ['brakelight'])[1][1]).toBeGreaterThan(1.3); // the high one, above the rear window
    expect(boxOf('body', ['taillight'])[1][2]).toBeLessThan(PLAN.rearAxle);
    expect(boxOf('body', ['headlight'])[0][2]).toBeGreaterThan(PLAN.frontAxle);
  });

  it('is see-through at the windows only, and the glass has no back, so that the driver looks out through clear air', () => {
    const glass = car.materials.filter((m) => m.alphaMode);
    expect(glass.map((m) => m.name)).toEqual(['glass']);
    expect(glass[0]!.doubleSided ?? false).toBe(false);
  });

  it('is cheap to load and to draw', () => {
    const drawn = car.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name);
    const triangles = (names: string[]) => names.flatMap(partsOf).reduce((sum, p) => sum + car.accessors[p.indices]!.count / 3, 0);
    const cabin = node('cabin').children!.map((k) => car.nodes[k]!.name); // only drawn from near by
    expect(triangles(drawn.filter((name) => !cabin.includes(name)))).toBeLessThanOrEqual(60_000);
    expect(triangles(cabin)).toBeLessThanOrEqual(70_000);
    expect(partsOf('body').length).toBeLessThanOrEqual(14);
    expect(partsOf('cabin_far').length).toBe(1);
    for (const [id] of WHEELS) expect(partsOf(`wheel_${id}`).length, id).toBeLessThanOrEqual(3);
    for (const name of drawn) expect(new Set(materialsOf(name)).size, name).toBe(partsOf(name).length); // one draw per material
    expect(file.length).toBeLessThanOrEqual(3_500_000);
    for (const { bufferView } of car.images) { // PNG: width and height stand at byte 16 of the picture
      const at = binary + (car.bufferViews[bufferView]!.byteOffset ?? 0) + 16;
      expect(Math.max(file.readUInt32BE(at), file.readUInt32BE(at + 4))).toBeLessThanOrEqual(1024);
    }
  });
});

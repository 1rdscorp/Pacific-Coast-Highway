import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';

/** Metres, from the plan of the truck, measured from the kingpin. */
const PLAN = {
  frontAxle: 5.61, driveAxles: [0.38, -0.94], frontTrack: 2.04, rearTrack: 1.86, radius: 0.508, pivot: 1.105,
  length: 8.65, overSides: 2.56, overMirrors: 3.24, height: 3.96,
};
const LAMPS = ['brakelight', 'headlight', 'indicator_left', 'indicator_right', 'markerlight', 'reverselight', 'taillight'];
const MIRRORS = ['mirror_left', 'mirror_right', 'mirror_left_wide', 'mirror_right_wide'];

const models = resolve(__dirname, '../../public/models');
const file = readFileSync(resolve(models, 'vehicles/tractor.glb'));
const list = JSON.parse(readFileSync(resolve(models, 'models.json'), 'utf8')) as { models: Record<string, { made?: string }> };
/** A model of your own need not keep to the plan of the placeholder. */
const placeholder = list.models['tractor']?.made === createHash('sha256').update(file).digest('hex').slice(0, 16);

const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(new Uint8Array(file))).getRoot();
const node = (name: string): Node => root.listNodes().find((n) => n.getName() === name)!;
const partsOf = (name: string): Primitive[] => node(name).getMesh()!.listPrimitives();
const materialsOf = (name: string): string[] => partsOf(name).map((p) => p.getMaterial()!.getName());
const points = (p: Primitive, what = 'POSITION'): number[][] => {
  const a = p.getAttribute(what)!;
  return Array.from({ length: a.getCount() }, (_, k) => a.getElement(k, []));
};
const part = (material: string): Primitive => partsOf('body').find((p) => p.getMaterial()!.getName() === material)!;
/** Lowest and highest value along one axis: 0 to the left, 1 up, 2 ahead. */
const range = (list: number[][], axis: number): [number, number] => {
  const values = list.map((p) => p[axis]!);
  return [values.reduce((a, b) => Math.min(a, b), Infinity), values.reduce((a, b) => Math.max(a, b), -Infinity)];
};

describe.runIf(placeholder)('the placeholder tractor', () => {
  it('has its wheels where the plan puts them, the right ones turned round', () => {
    const { frontAxle, driveAxles, frontTrack, rearTrack } = PLAN;
    const axles = [['f', frontTrack, frontAxle], ['m', rearTrack, driveAxles[0]!], ['r', rearTrack, driveAxles[1]!]] as const;
    for (const [letter, side] of [['l', 1], ['r', -1]] as const) {
      for (const [axle, track, z] of axles) {
        const wheel = node(`wheel_${axle}${letter}`);
        wheel.getTranslation().forEach((v, k) => expect(v, wheel.getName()).toBeCloseTo([(side * track) / 2, PLAN.radius, z][k]!, 4));
        expect(Math.abs(wheel.getRotation()[1]), wheel.getName()).toBeCloseTo(side > 0 ? 0 : 1, 6);
      }
    }
    expect(new Set(['wheel_fl', 'wheel_fr'].map((n) => node(n).getMesh())).size).toBe(1); // stored once
    expect(new Set(['wheel_ml', 'wheel_mr', 'wheel_rl', 'wheel_rr'].map((n) => node(n).getMesh())).size).toBe(1);
  });

  it('shows the hub in front and hides it deep inside the pairs behind', () => {
    const across = (name: string, material: string) => range(points(partsOf(name).find((p) => p.getMaterial()!.getName() === material)!), 0);
    expect(across('wheel_fl', 'metal')[1]).toBeGreaterThan(across('wheel_fl', 'tyre')[1] + 0.08);
    expect(across('wheel_ml', 'metal')[1]).toBeLessThan(across('wheel_ml', 'tyre')[1]);
    expect(across('wheel_ml', 'tyre')[1] - across('wheel_ml', 'tyre')[0]).toBeCloseTo(0.62, 2);
  });

  it('is as long, wide and high as planned', () => {
    const paint = points(part('paint'));
    const all = partsOf('body').flatMap((p) => points(p));
    expect(range(all, 2)[1] - range(all, 2)[0]).toBeCloseTo(PLAN.length, 1);
    expect(range(paint, 1)[1]).toBeCloseTo(PLAN.height, 1);
    const [right, left] = range(all, 0);
    expect(left - right).toBeCloseTo(PLAN.overMirrors, 1);
    expect(left + right).toBeCloseTo(0, 1);
    const [r, l] = range(paint.filter(([, , z]) => z! < 4.5), 0); // behind the mirrors
    expect(l - r).toBeCloseTo(PLAN.overSides, 1);
  });

  it('has the steering wheel in front of the driver, and the plate on its pivot', () => {
    const [x, y, z] = node('steering_wheel').getTranslation();
    const [left, up, ahead] = PHYSICS.truck.views.driver as [number, number, number];
    expect(x).toBeCloseTo(left, 2);
    expect(up - y).toBeGreaterThan(0.3);
    expect(z - ahead).toBeGreaterThan(0.35);
    expect(z - ahead).toBeLessThan(0.6);
    const [turn, ...rest] = node('steering_wheel').getRotation();
    expect(turn).toBeGreaterThan(0.2); // it leans towards the dashboard
    expect(rest.slice(0, 2)).toEqual([0, 0]);
    const [low, high] = range(points(partsOf('steering_wheel')[0]!), 0);
    expect(high - low).toBeCloseTo(0.49, 1);
    expect(node('fifth_wheel').getTranslation()).toEqual([0, PLAN.pivot, 0].map((v) => expect.closeTo(v, 6)));
  });

  it('marks where the lines to the trailer begin, and where they are plugged in without one: on the wall, ahead of the trailer', () => {
    const wall = PLAN.frontAxle - PHYSICS.truck.bodywork.cabBack;
    const nose = Math.hypot(PHYSICS.trailer.kingpin, PHYSICS.trailer.size.width / 2); // where its corners can get
    for (const name of ['lines_cab', 'lines_hook']) {
      const [x, y, z] = node(name).getTranslation();
      expect(wall - z, name).toBeGreaterThan(0.05);
      expect(wall - z, name).toBeLessThan(0.25);
      expect(z, name).toBeGreaterThan(nose);
      expect(y, name).toBeGreaterThan(PHYSICS.truck.bodywork.frameTop + 0.2);
      expect(Math.abs(x) + 0.125, name).toBeLessThan(0.6); // the air hoses are that far to the left and right
    }
    expect(node('lines_cab').getTranslation()[1]).toBeGreaterThan(node('lines_hook').getTranslation()[1] + 0.4); // they hang down
  });

  it('has flat mirrors with a whole picture on each, the right way round for the driver', () => {
    const eye = new Vector3(...(PHYSICS.truck.views.driver as [number, number, number]));
    for (const name of MIRRORS) {
      const side = name.includes('left') ? 1 : -1;
      const [at, uv] = [points(part(name)).map((p) => new Vector3(...(p as [number, number, number]))), points(part(name), 'TEXCOORD_0')];
      expect(at.length, name).toBe(4);
      const corner = (u: number, v: number) => at[uv.findIndex(([a, b]) => a === u && b === v)]!;
      const [across, up] = [corner(1, 0).clone().sub(corner(0, 0)), corner(0, 1).clone().sub(corner(0, 0))];
      expect(corner(1, 1).distanceTo(corner(0, 0).clone().add(across).add(up)), name).toBeLessThan(1e-4);
      expect(across.length() * up.length(), name).toBeGreaterThan(name.includes('wide') ? 0.02 : 0.0323); // the law wants 323 cm2 of flat glass
      expect(across.x, name).toBeLessThan(0); // he looks ahead, so his right hand is towards -x
      expect(up.y, name).toBeGreaterThan(0.1);
      // what he sees in the middle of the glass lies behind the truck, a little to the outside
      const middle = corner(0, 0).clone().add(corner(1, 1)).multiplyScalar(0.5);
      const normal = across.clone().cross(up).normalize();
      expect(normal.dot(eye.clone().sub(middle)), name).toBeGreaterThan(0);
      const seen = middle.clone().sub(eye).normalize().reflect(normal);
      expect(seen.z, name).toBeLessThan(-0.98);
      expect(seen.x * side, name).toBeGreaterThan(0);
    }
  });

  it('has every lamp the game lights, on its own side', () => {
    expect(materialsOf('body')).toEqual(expect.arrayContaining(LAMPS));
    expect(range(points(part('indicator_left')), 0)[0]).toBeGreaterThan(0);
    expect(range(points(part('indicator_right')), 0)[1]).toBeLessThan(0);
    expect(range(points(part('headlight')), 2)[0]).toBeGreaterThan(PLAN.frontAxle);
    for (const name of ['brakelight', 'taillight', 'reverselight']) expect(range(points(part(name)), 2)[1], name).toBeLessThan(PLAN.driveAxles[1]!);
    expect(range(points(part('markerlight')), 1)[0]).toBeGreaterThan(2.7); // the five on the roof
  });

  it('is see-through at the windows only, and the glass has no back, so that the driver looks out through clear air', () => {
    const glass = root.listMaterials().filter((m) => m.getAlphaMode() !== 'OPAQUE');
    expect(glass.map((m) => m.getName())).toEqual(['glass']);
    expect(glass[0]!.getDoubleSided()).toBe(false);
  });

  it('is cheap to load and to draw', () => {
    const inside = (n: Node): Node[] => [n, ...n.listChildren().flatMap(inside)];
    const cabin = inside(node('cabin')).map((n) => n.getName()); // drawn only from near by; tractorCabin.test.ts looks after it
    const drawn = root.listNodes().filter((n) => n.getMesh() && !cabin.includes(n.getName())).map((n) => n.getName());
    const triangles = drawn.flatMap(partsOf).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);
    expect(triangles).toBeLessThanOrEqual(100_000);
    expect(partsOf('body').length).toBeLessThanOrEqual(13 + MIRRORS.length + 2); // and the two on the hood
    for (const name of drawn) {
      if (name !== 'body') expect(partsOf(name).length, name).toBeLessThanOrEqual(2);
      expect(new Set(materialsOf(name)).size, name).toBe(partsOf(name).length); // one draw per material
    }
    for (const t of root.listTextures()) expect(Math.max(...t.getSize()!), t.getName()).toBeLessThanOrEqual(t.getName() === 'dials and labels' ? 1024 : 512);
  });

  it('is turned right side out', () => {
    for (const name of ['body', 'cabin_fittings', 'cabin_far', 'fifth_wheel', 'steering_wheel', 'needle_speed', 'wheel_fl', 'wheel_ml']) {
      for (const p of partsOf(name)) {
        const [at, normals, index] = [points(p), points(p, 'NORMAL'), p.getIndices()!];
        let wrong = 0;
        for (let k = 0; k < index.getCount(); k += 3) {
          const corners = [0, 1, 2].map((i) => index.getScalar(k + i));
          const [a, b, c] = corners.map((i) => new Vector3(...(at[i] as [number, number, number]))) as [Vector3, Vector3, Vector3];
          const out = corners.reduce((sum, i) => sum.add(new Vector3(...(normals[i] as [number, number, number]))), new Vector3());
          if (b.sub(a).cross(c.sub(a)).dot(out) < 0) wrong++;
        }
        expect(wrong / (index.getCount() / 3), `${name} ${p.getMaterial()!.getName()}`).toBeLessThan(0.016);
      }
    }
  });

  it('keeps every wheel upright', () => {
    for (const n of root.listNodes().filter((w) => w.getName().startsWith('wheel_'))) {
      const up = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(...n.getRotation()));
      expect(up.y, n.getName()).toBeCloseTo(1, 9);
      expect(n.getScale()).toEqual([1, 1, 1]);
    }
  });
});

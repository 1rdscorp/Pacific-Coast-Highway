/** What a rim looks like at speed (src/vehicles/rimShape.ts), for the wheels that came with the game and for simple ones whose answer is known. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { SHOWN, withSheet } from '../../src/vehicles/rimShape';
import { SpinningRim } from '../../src/vehicles/SpinningRim';
import { readBytes } from './helpers';

const STRAIGHT = new THREE.Matrix4();
/** A rim with its axle along x: a round edge, a round cap, and flat spokes between them. */
function simple(spokes: number, wide = 0.03): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.TorusGeometry(0.22, 0.01, 8, 40).rotateY(Math.PI / 2),
    new THREE.CylinderGeometry(0.04, 0.04, 0.05, 24).rotateZ(Math.PI / 2),
    ...Array.from({ length: spokes }, (_, k) => new THREE.BoxGeometry(0.02, 0.17, wide).translate(0.02, 0.125, 0).rotateX((k * 2 * Math.PI) / spokes)),
  ];
  return mergeGeometries(parts)!;
}
/** The corners of the sheet: how far out, how far from the axle, and how dense. */
function sheet(made: THREE.BufferGeometry): { out: number; radius: number; dense: number; lean: number }[] {
  const [at, shown, normal] = [made.getAttribute('position'), made.getAttribute(SHOWN), made.getAttribute('normal')];
  const list = [];
  for (let k = 0; k < at.count; k++) {
    if (shown.getX(k) === 0) list.push({ out: at.getX(k), radius: Math.hypot(at.getY(k), at.getZ(k)), dense: shown.getY(k), lean: normal.getX(k) });
  }
  return list;
}
/** Triangles whose corners all have this in the attribute SHOWN. */
function triangles(made: THREE.BufferGeometry, x: number, y: number): number {
  const [shown, index] = [made.getAttribute(SHOWN), made.getIndex()!];
  let count = 0;
  for (let k = 0; k < index.count; k += 3) if ([0, 1, 2].every((c) => shown.getX(index.getX(k + c)) === x && shown.getY(index.getX(k + c)) === y)) count++;
  return count;
}

async function wheelOf(id: string, name: string, material: string): Promise<THREE.BufferGeometry> {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const root = (await io.readBinary(readBytes(`${__dirname}/../../public/models/vehicles/${id}.glb`))).getRoot();
  const primitive = root.listNodes().find((n) => n.getName() === name)!.getMesh()!.listPrimitives().find((p) => p.getMaterial()!.getName() === material)!;
  const geometry = new THREE.BufferGeometry();
  for (const [theirs, ours, size] of [['POSITION', 'position', 3], ['NORMAL', 'normal', 3], ['COLOR_0', 'color', 3]] as const) {
    const values = primitive.getAttribute(theirs)!;
    geometry.setAttribute(ours, new THREE.Float32BufferAttribute(Array.from({ length: values.getCount() }, (_, k) => values.getElement(k, []).slice(0, size)).flat(), size));
  }
  const index = primitive.getIndices()!;
  return geometry.setIndex(Array.from({ length: index.getCount() }, (_, k) => index.getScalar(k)));
}

describe('a rim at speed', () => {
  it('keeps what is round and turns spokes into a sheet as dense as they are', () => {
    const rim = simple(6);
    const made = withSheet(rim, STRAIGHT, 1)!;
    const melted = triangles(made, 1, -1);
    expect(melted).toBeGreaterThanOrEqual(6 * 8); // the long sides of six boxes, and perhaps the ends that touch what is round
    expect(melted).toBeLessThanOrEqual(6 * 12);
    expect(triangles(made, 1, 0)).toBe(rim.getIndex()!.count / 3 - melted);
    const between = sheet(made).filter(({ radius }) => radius > 0.07 && radius < 0.19);
    expect(between.length).toBeGreaterThan(100);
    for (const { out, radius, dense, lean } of between) {
      const share = (6 * 2 * Math.asin(0.015 / radius)) / (2 * Math.PI);
      expect(Math.abs(dense - share), `${radius}`).toBeLessThan(0.07);
      expect(out).toBeCloseTo(0.031, 3); // on the outside of the spokes
      expect(lean).toBeGreaterThan(0.99);
    }
  });

  it('tells dark nuts between bright spokes from something round', () => {
    const paint = (g: THREE.BufferGeometry, shade: number) => g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count * 3).fill(shade), 3));
    const ring = (shade: (k: number) => number) => mergeGeometries([
      paint(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 40).rotateZ(Math.PI / 2), 0.1),
      ...Array.from({ length: 10 }, (_, k) => paint(new THREE.RingGeometry(0.05, 0.1, 3, 1, (k * Math.PI) / 5, Math.PI / 5).rotateY(Math.PI / 2).translate(0.05, 0, 0), shade(k))),
    ])!;
    expect(withSheet(ring(() => 0.8), STRAIGHT, 1)).toBeNull();
    const made = withSheet(ring((k) => (k % 2 ? 0.8 : 0.05)), STRAIGHT, 1)!;
    expect(triangles(made, 1, -1)).toBe(60);
    const colour = made.getAttribute('color');
    expect(colour.getX(colour.count - 1), 'the average of both').toBeCloseTo(0.425, 1);
  });

  it('knows the outside of a wheel on the right, and of one that was turned round', () => {
    const rim = simple(6);
    for (const [toHub, side] of [[STRAIGHT, -1], [new THREE.Matrix4().makeRotationY(Math.PI), 1], [new THREE.Matrix4().makeScale(-1, 1, 1), 1]] as const) {
      const made = withSheet(rim, toHub, side)!;
      for (const { out, lean, radius } of sheet(made)) {
        if (radius < 0.07 || radius > 0.19) continue; // where the round parts reach further out than the spokes
        expect(out).toBeCloseTo(0.009, 3); // the other side of the spokes
        expect(lean).toBeLessThan(-0.99);
      }
      const [at, index] = [made.getAttribute('position'), made.getIndex()!];
      const [a, b, c] = [3, 2, 1].map((k) => new THREE.Vector3().fromBufferAttribute(at, index.getX(index.count - k))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      expect(b.sub(a).cross(c.sub(a)).x, 'one sees it from outside').toBeLessThan(0);
    }
  });

  it('leaves a wheel alone that looks the same at any speed', () => {
    expect(withSheet(simple(0), STRAIGHT, 1)).toBeNull();
    expect(withSheet(simple(6), new THREE.Matrix4().makeScale(100, 100, 100), 1), 'somebody has modelled it in centimetres').toBeNull();
    expect(withSheet(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)), STRAIGHT, 1)).toBeNull();
  });

  it('works for the wheels that came with the game', async () => {
    for (const [id, name, material, side, to] of [
      ['sedan', 'wheel_fl', 'rim', 1, 0.215], ['sedan', 'wheel_fr', 'rim', -1, 0.215], ['suv', 'wheel_fl', 'rim', 1, 0.235], ['open4x4', 'wheel_fl', 'rim', 1, 0.235],
      ['tractor', 'wheel_fl', 'metal', 1, 0.27], ['tractor', 'wheel_ml', 'metal', 1, 0.27], ['trailer', 'wheel_fl', 'rim', 1, 0.26],
    ] as const) {
      const rim = await wheelOf(id, name, material);
      const made = withSheet(rim, STRAIGHT, side)!;
      const all = rim.getIndex()!.count / 3;
      const [stays, goes] = [triangles(made, 1, 0), triangles(made, 1, -1)];
      const rings = sheet(made).filter((r) => r.dense > 0.03); // the letters on the cap are out of round as well, but hardly there
      const dense = rings.map((r) => r.dense);
      expect(stays + goes, name).toBe(all);
      expect(goes / all, `${id} ${name}`).toBeGreaterThan(0.1);
      expect(stays / all, `${id} ${name}`).toBeGreaterThan(0.15);
      expect(Math.max(...rings.map((r) => r.radius))).toBeLessThan(to);
      expect(Math.max(...dense)).toBeLessThanOrEqual(1);
      expect(rings.every((r) => r.dense < 0.2 || r.lean * side > 0.3)).toBe(true);
    }
  });

  it('shows the sheet only at speed, without a jump', () => {
    const hub = new THREE.Group();
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(simple(5), new THREE.MeshStandardMaterial({ name: 'rim' }));
    hub.add(wheel.add(rim));
    const spinning = SpinningRim.of(rim, hub, 1)!;
    const other = wheel.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    const uniforms: Record<string, { value: number }> = {};
    other.material.onBeforeCompile({ uniforms, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' } as never, null as never);
    let before = 0;
    for (let speed = 0; speed < 60; speed += 0.5) {
      spinning.turn(-speed);
      const blur = uniforms.rimBlur!.value;
      expect(rim.visible).toBe(blur === 0);
      expect(other.visible).toBe(blur > 0);
      expect(blur - before).toBeGreaterThanOrEqual(0);
      expect(blur - before).toBeLessThan(0.08);
      before = blur;
    }
    expect(before).toBe(1);
    expect(other.material.name).toBe('rim'); // the mirrors go by it
    expect(other.castShadow).toBe(false);
  });
});

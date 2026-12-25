/** Plain copies of fine shapes (tools/models/shared/coarse.mjs): what the insides of the car and the truck look like from further away is made of them. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';

let coarser: (shape: THREE.BufferGeometry, off: number, crease?: number, groups?: { start: number; count: number }[]) => THREE.BufferGeometry;
let surface: (shape: THREE.BufferGeometry) => number;
beforeAll(async () => { ({ coarser, surface } = await import(new URL('../../tools/models/shared/coarse.mjs', import.meta.url).href)); });

const triangles = (g: THREE.BufferGeometry) => (g.index ?? g.getAttribute('position')).count / 3;
const corners = (g: THREE.BufferGeometry) => {
  const at = g.getAttribute('position');
  return Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k));
};
/** How far a place is from the nearest triangle of a shape without an index. */
function away(g: THREE.BufferGeometry, p: THREE.Vector3): number {
  const [at, near, triangle] = [corners(g), new THREE.Vector3(), new THREE.Triangle()];
  let far = Infinity;
  for (let k = 0; k < at.length; k += 3) far = Math.min(far, triangle.set(at[k]!, at[k + 1]!, at[k + 2]!).closestPointToPoint(p, near).distanceTo(p));
  return far;
}
/** A sheet of 40 x 40 cells, 1 x 1 m, that is as high as told at every place. */
function sheet(height: (x: number, y: number) => number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 40, 40);
  const at = g.getAttribute('position');
  for (let k = 0; k < at.count; k++) at.setZ(k, height(at.getX(k), at.getY(k)));
  return g;
}

describe('a plain copy of a fine shape', () => {
  it('has no more triangles than it takes, and is as large as before', () => {
    const box = new THREE.BoxGeometry(0.4, 0.2, 0.6, 12, 8, 16);
    const plain = coarser(box, 0.002);
    expect(triangles(box)).toBe(1664);
    expect(triangles(plain)).toBe(12);
    expect(surface(plain)).toBeCloseTo(surface(box), 5);
    expect(new THREE.Box3().setFromBufferAttribute(plain.getAttribute('position') as THREE.BufferAttribute).getSize(new THREE.Vector3()).toArray())
      .toEqual([expect.closeTo(0.4, 5), expect.closeTo(0.2, 5), expect.closeTo(0.6, 5)]);
    // ribs that are lower than what may be lost do not count
    expect(triangles(coarser(sheet((x) => 0.001 * Math.sin(x * 200)), 0.002))).toBeLessThan(20);
  });

  it('stays round where the fine one is, and faces the same way', () => {
    const ball = new THREE.SphereGeometry(0.2, 48, 32);
    const plain = coarser(ball, 0.002, 1);
    expect(triangles(plain)).toBeLessThan(triangles(ball) / 8);
    expect(Math.max(...corners(ball).filter((_, k) => k % 7 === 0).map((p) => away(plain, p)))).toBeLessThan(0.008);
    const [at, facing] = [corners(plain), plain.getAttribute('normal')];
    at.forEach((p, k) => expect(new THREE.Vector3().fromBufferAttribute(facing, k).dot(p.clone().normalize())).toBeGreaterThan(0.85));
    for (let k = 0; k < at.length; k += 3) {
      const [a, b, c] = [at[k]!, at[k + 1]!, at[k + 2]!];
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(a), 'outwards').toBeGreaterThan(0);
    }
  });

  it('keeps its rim, so that no gap opens to the shape beside it', () => {
    const wave = (x: number, y: number) => 0.05 * Math.sin(x * 5) + 0.03 * Math.cos(y * 7);
    const fine = sheet(wave);
    const plain = coarser(fine, 0.002);
    expect(triangles(plain)).toBeLessThan(triangles(fine) / 6);
    const rim = corners(fine).filter(({ x, y }) => Math.max(Math.abs(x), Math.abs(y)) > 0.4999);
    expect(Math.max(...rim.map((p) => away(plain, p))), 'less than a pixel from where the plain ones are shown').toBeLessThan(0.004);
  });

  it('keeps the parts of a shape apart that are given as groups, and no gap opens between them', () => {
    const fine = sheet((x, y) => 0.05 * Math.sin(x * 5) + 0.03 * Math.cos(y * 7));
    const half = fine.index!.count / 2; // rows of cells from the upper edge down
    const plain = coarser(fine, 0.002, 0.6, [{ start: 0, count: half }, { start: half, count: half }]);
    expect(triangles(plain)).toBeLessThan(triangles(fine) / 6);
    const at = corners(plain);
    const [upper, lower] = plain.groups.map(({ start, count }) => at.slice(start, start + count)) as [THREE.Vector3[], THREE.Vector3[]];
    expect(upper.length + lower.length).toBe(at.length);
    expect(Math.min(...upper.map(({ y }) => y))).toBeGreaterThan(-0.004);
    expect(Math.max(...lower.map(({ y }) => y))).toBeLessThan(0.004);
    const sides = new Map<string, { ends: THREE.Vector3[]; triangles: number }>();
    at.forEach((p, k) => {
      const ends = [p, at[k % 3 === 2 ? k - 2 : k + 1]!];
      const name = ends.map((end) => end.toArray().map((v) => v.toFixed(5)).join()).sort().join(' ');
      sides.set(name, { ends, triangles: (sides.get(name)?.triangles ?? 0) + 1 });
    });
    for (const side of sides.values()) { // whatever belongs to one triangle only is on the rim
      if (side.triangles === 1) for (const { x, y } of side.ends) expect(Math.max(Math.abs(x), Math.abs(y))).toBeGreaterThan(0.495);
    }
  });
});

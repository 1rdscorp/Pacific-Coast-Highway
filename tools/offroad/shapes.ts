/**
 * Solid ground to try a 4x4 on: ledges, rocks, ruts and ditches, made like the trails of the game: as nets of triangles no wider than half a meter, and as hulls. x is to the left, z the way ahead.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { PHYSICS } from '../../src/config/physics';
import { random } from '../../src/core/math';
import { COLLIDES, type PhysicsWorld } from '../../src/physics/PhysicsWorld';

/** How high the ground is at a place, meters. */
export type Height = (x: number, z: number) => number;
/** Triangles no wider than this, meters: a body that falls on the edge of a very large one can go through the world. */
const STEP = 0.5;

export function fixed(physics: PhysicsWorld, shape: RAPIER.ColliderDesc, x = 0, y = 0, z = 0): void {
  const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
  physics.world.createCollider(shape.setDensity(0).setFriction(PHYSICS.scenery.groundFriction).setCollisionGroups(COLLIDES.ground), body);
}

/** Numbers from one to the other, so far apart. */
export const range = (from: number, to: number, step = STEP): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, k) => from + k * step);

/** A net over lines that may stand at any distance. */
export function net(physics: PhysicsWorld, xs: readonly number[], zs: readonly number[], height: Height): void {
  const n = xs.length;
  const position = new Float32Array(n * zs.length * 3);
  const index: number[] = [];
  zs.forEach((z, a) => xs.forEach((x, b) => {
    position.set([x, height(x, z), z], (a * n + b) * 3);
    if (!a || !b) return;
    const q = (a - 1) * n + b - 1;
    index.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); // counter-clockwise from above
  }));
  fixed(physics, mesh(position, index));
}

const mesh = (position: Float32Array, index: readonly number[]): RAPIER.ColliderDesc => RAPIER.ColliderDesc.trimesh(position, Uint32Array.from(index), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);

/** Ground that is the same for every x, as points [z, y] from back to front. Between two of them it is straight, and where two have the same z it goes straight up or down. */
export function outline(physics: PhysicsWorld, points: readonly (readonly [number, number])[], half = 8): void {
  const line: [number, number][] = [];
  points.forEach(([z, y], k) => {
    const [z0, y0] = points[k - 1] ?? [z, y];
    const parts = Math.max(1, Math.ceil(Math.hypot(z - z0, y - y0) / STEP));
    for (let i = k ? 1 : parts; i <= parts; i++) line.push([z0 + ((z - z0) * i) / parts, y0 + ((y - y0) * i) / parts]);
  });
  const xs = range(-half, half);
  const position = new Float32Array(line.length * xs.length * 3);
  const index: number[] = [];
  line.forEach(([z, y], a) => xs.forEach((x, b) => {
    position.set([x, y, z], (a * xs.length + b) * 3);
    if (!a || !b) return;
    const q = (a - 1) * xs.length + b - 1;
    index.push(q, q + xs.length, q + 1, q + 1, q + xs.length, q + xs.length + 1);
  }));
  fixed(physics, mesh(position, index));
}

/** A step up at z = `at`, its face so many degrees steep. Returns how high the ground is then. */
export function ledge(physics: PhysicsWorld, { at, height, degrees = 90 }: { at: number; height: number; degrees?: number }): Height {
  const run = degrees >= 90 ? 0 : height / Math.tan((degrees * Math.PI) / 180);
  outline(physics, [[at - 20, 0], [at, 0], [at + run, height], [at + 20, height]]);
  return (_, z) => (z < at ? 0 : z < at + run ? ((z - at) / run) * height : height);
}

/** The outside of a cloud of points, as a net. */
export function skin(points: Float32Array): RAPIER.ColliderDesc {
  const all: Vector3[] = [];
  for (let k = 0; k < points.length; k += 3) all.push(new Vector3(points[k], points[k + 1], points[k + 2]));
  const position: number[] = [];
  const index: number[] = [];
  const numbers = new Map<Vector3, number>();
  const numberOf = (v: Vector3): number => {
    const known = numbers.get(v);
    if (known !== undefined) return known;
    numbers.set(v, position.length / 3);
    position.push(v.x, v.y, v.z);
    return position.length / 3 - 1;
  };
  for (const { edge: first } of new ConvexHull().setFromPoints(all).faces) {
    for (let edge = first.next; edge.next !== first; edge = edge.next) index.push(numberOf(first.head().point), numberOf(edge.head().point), numberOf(edge.next.head().point));
  }
  return mesh(Float32Array.from(position), index);
}

/** Corners of a rock: points on a flattened ball, `size` meters from its middle to the side. */
export function boulder(size: number, chance: () => number, corners = 24, flat = 0.7): Float32Array {
  const points = new Float32Array(corners * 3);
  for (let i = 0; i < corners; i++) {
    const up = 2 * chance() - 1;
    const turn = 2 * Math.PI * chance();
    const out = Math.sqrt(1 - up * up);
    const r = size * (0.85 + 0.15 * chance());
    points.set([r * out * Math.cos(turn), r * up * flat, r * out * Math.sin(turn)], i * 3);
  }
  return points;
}

export interface Field { many: number; length: number; sizes: readonly [least: number, most: number]; seed: number; as?: 'hull' | 'net'; ground?: Height }

/** Rocks that lie half buried in a strip 4 m wide, most of them small. `sizes`: meters from the middle to the side. */
export function rocks(physics: PhysicsWorld, { many, length, sizes: [least, most], seed, as = 'hull', ground = () => 0 }: Field): void {
  net(physics, range(-8, 8), range(-20, length + 20), ground);
  const chance = random(seed);
  for (let k = 0; k < many; k++) {
    const size = least + (most - least) * chance() ** 1.5;
    const points = boulder(size, chance);
    const [x, z] = [4 * chance() - 2, 4 + (length - 6) * chance()];
    fixed(physics, as === 'hull' ? RAPIER.ColliderDesc.convexHull(points)! : skin(points), x, ground(x, z) + size * (0.1 * chance() - 0.1), z);
  }
}

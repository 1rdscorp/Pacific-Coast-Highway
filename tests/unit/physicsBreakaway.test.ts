import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { PHYSICS } from '../../src/config/physics';
import { clamp } from '../../src/core/math';
import type { DriveInput } from '../../src/input/Input';
import { Bodywork } from '../../src/physics/Bodywork';
import { Breakaway } from '../../src/physics/Breakaway';
import type { Breakable } from '../../src/physics/Breakable';
import { createTruck } from '../../src/vehicles/Truck';
import { kingpin, PLATE } from '../../src/vehicles/truckSpec';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { BreakableSign, Copies, type SignCopies } from '../../src/world/signs/BreakableSign';
import { platesOf, type SignFile } from '../../src/world/signs/faces';
import { signLayout } from '../../src/world/signs/layout';
import { cutModel } from '../../src/world/structures/RoadsideCut';
import { RoadsideMarkers } from '../../src/world/structures/RoadsideMarkers';
import { repeat } from './helpers';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

const PUBLIC = resolve(__dirname, '../../public');
const FRAME = 1 / 60;
/** A straight, level part of the road with no signs of its own. Signs for the trials are planted in the right lane here. */
const TRIALS = 4000;

let rig: Rig;
let breakaway: Breakaway;
/** The signs and marker posts of the real map, then those planted for a trial. */
const breakables: Breakable[] = [];
let real = 0;
let files: SignFile;

/** All the copies of a set of signs, with meshes to draw them, as Signs.ts makes them. */
function emptyCopies(): SignCopies {
  return { panels: new Copies(), diamonds: new Copies(), paddles: new Copies(), posts: new Copies(), rods: new Copies(), splinters: new Copies() };
}
function addMeshes(copies: SignCopies): void {
  for (const c of Object.values(copies)) {
    const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.Material(), c.matrices.length);
    c.matrices.forEach((m, k) => mesh.setMatrixAt(k, m));
    c.meshes.push(mesh);
  }
}

beforeAll(async () => {
  // enough of a canvas to measure street names
  const g = { font: '', measureText: (t: string) => ({ width: t.length * 0.6 * parseFloat(g.font.split(' ')[1]!) }) };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => g }) });
  files = JSON.parse(readFileSync(resolve(PUBLIC, 'signs/index.json'), 'utf8')) as SignFile;
  rig = await Rig.create((await TestSection.read()).loadAll());
  const { section, ctx } = rig;
  const copies = emptyCopies();
  for (const s of section.features.signs) {
    const layout = signLayout(s, platesOf(s, files), (x, z) => ctx.ground.terrain(x, z)?.height);
    breakables.push(new BreakableSign(layout, copies, () => new THREE.Vector4(), 1000));
  }
  addMeshes(copies);
  const models = { parts: async () => [{ geometry: new THREE.BoxGeometry(), material: new THREE.MeshStandardMaterial(), name: 'post' }] };
  const lamps = { glints: { add: () => {} } }; // where the reflectors on the posts go
  new RoadsideMarkers({ ...ctx, models, lamps, root: new THREE.Group(), graphics: GRAPHICS.low } as unknown as typeof ctx, breakables);
  await vi.waitUntil(() => breakables.some((b) => b.kind === 'marker'));
  real = breakables.length;
  breakaway = new Breakaway(rig.physics, { ctx, breakables });
}, SETUP_MS);

afterEach(() => {
  rig.onTick = null;
  breakaway.restore();
  breakables.length = real;
});

/** Puts up a sign for a trial, facing the traffic in the right lane. `ahead` is metres past TRIALS. */
function plant(plates: string[], ahead = 0, d = LANE): BreakableSign {
  const { road } = rig;
  const s = TRIALS + ahead;
  const p = road.offset(s, d);
  const lines = [['Big Sur', '21'], ['San Simeon', '84'], ['San Luis Obispo', '125']] as [string, string][];
  const info = { plates, text: 'MON 65', lines, s, side: 'r', face: 1, ...p, heading: road.at(s).heading, road_y: p.y } as const;
  const copies = emptyCopies();
  const layout = signLayout({ ...info, plates }, platesOf({ ...info, plates }, files), () => p.y);
  const sign = new BreakableSign(layout, copies, () => new THREE.Vector4(), 1000);
  addMeshes(copies);
  breakables.push(sign);
  return sign;
}

/** What the tests want to know that the game has no use for. */
interface Item { piece: { at: THREE.Vector3; resting: boolean; mass: number } | null; lean: { angle: number } | null }
const about = (thing: Breakable) => (breakaway as unknown as { items: Map<Breakable, Item> }).items.get(thing);
const broken = (thing: Breakable): boolean => !!about(thing)?.piece;
const leaning = (thing: Breakable): boolean => !!about(thing)?.lean;
const car = () => rig.car.bodies[0]!;
const loose = (): number => {
  let count = 0;
  rig.physics.world.forEachRigidBody((b) => { if (b.isDynamic()) count++; });
  return count - rig.car.bodies.length;
};

/** The corners of a sign's plates and the ends of its posts on the map, from the matrices it is drawn with. */
function corners(sign: BreakableSign): THREE.Vector3[] {
  type Parts = { copies: Copies; copy: number }[];
  const { plates, posts } = (sign as unknown as { loose: { plates: Parts; posts: Parts } }).loose;
  const m = new THREE.Matrix4();
  const place = ({ copies, copy }: Parts[number], outline: number[][]) => {
    copies.meshes[0]!.getMatrixAt(copy, m);
    return outline.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(m));
  };
  const [square, diamond] = [[[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]], [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]]];
  return [...plates.flatMap((p, k) => place(p, sign.plates[k]!.diamond ? diamond : square)), ...posts.flatMap((p) => place(p, [[0, 0], [0, 1]]))];
}
/** How many of those places are well inside the car: 25 cm or more from its sides, its ends and its bonnet. */
function insideCar(sign: BreakableSign): number {
  const { width, height, length, middle } = car();
  const back = rig.car.object.quaternion.clone().invert();
  return corners(sign).filter((p) => {
    const q = p.sub(new THREE.Vector3(rig.x, rig.y, rig.z)).applyQuaternion(back).sub(middle);
    return Math.abs(q.x) < width / 2 - 0.25 && Math.abs(q.z) < length / 2 - 0.25 && q.y > 0.05 - height / 2 && q.y < 0.12 * height - 0.25;
  }).length;
}
const aboveGround = (p: THREE.Vector3): number => p.y - rig.ctx.ground.height(p.x, p.z, p.y + 0.5);

function drive(seconds: number, input: DriveInput | (() => DriveInput) = idle(), each?: () => void): void {
  for (let t = 0; t < seconds; t += FRAME) {
    rig.frame(FRAME, typeof input === 'function' ? input() : input);
    breakaway.present(rig.alpha);
    each?.();
  }
}

/** Holds a speed until `metres` before a place on the route, then lets the car roll. */
function cruise(speed: number, s: number, metres = 4): () => DriveInput {
  const input = idle();
  let there = false;
  return () => {
    there ||= rig.road.locate(rig.x, rig.z)!.s > s - metres;
    input.throttle = there ? 0 : clamp((speed - rig.car.speed) * 1.5 + 0.15, 0, 1);
    return input;
  };
}

/** Puts the car in the lane so that the first post of a planted sign will be `side` metres to the right of its middle. */
function approach(sign: BreakableSign, side: number, speed: number, run = 14): void {
  const { d } = rig.road.locate(sign.x, sign.z)!;
  breakaway.restore();
  rig.put(TRIALS - run, d + sign.posts[0]!.x - side, 0, speed); // a sign's +x is on the right of whoever reads it
}

/** Moves the car away, waits until a loose sign lies still, and checks that it lies on the ground. */
function expectAtRest(sign: BreakableSign, what: string): void {
  let seconds = 0;
  const { s } = rig.road.locate(sign.x, sign.z)!;
  rig.put(s > 100 ? s - 60 : s + 120, LANE); // or the sign might lean on it
  for (; !about(sign)!.piece!.resting && seconds < 20; seconds += 0.25) drive(0.25);
  drive(FRAME);
  expect(seconds, `${what}: comes to rest`).toBeLessThan(20);
  const heights = corners(sign).map(aboveGround);
  expect(Math.min(...heights), `${what}: not in the ground`).toBeGreaterThan(-0.12);
  expect(Math.min(...heights), `${what}: on the ground`).toBeLessThan(0.12);
  expect(aboveGround(about(sign)!.piece!.at), `${what}: lies down`).toBeLessThan(0.7);
}

describe('signs', () => {
  it('break off at 10, 30 and 60 mph, in the middle and at a corner, and hardly disturb the car', () => {
    const corner = car().width / 2 - 0.12;
    const kinds = [
      { name: 'speed limit', plates: ['R2-1_55'], least: 0.2, most: 1.2 },
      { name: 'big sign', plates: ['distance'], least: 0.4, most: 3 },
      { name: 'postmile', plates: ['postmile'], least: 0.01, most: 0.3 },
    ];
    for (const { name, plates, least, most } of kinds) {
      const sign = plant(plates);
      const lines: string[] = [];
      for (const mph of [10, 30, 60]) {
        for (const side of [0, corner, -corner]) {
          const what = `${name} at ${mph} mph, ${side.toFixed(1)} m from the middle`;
          // once without the sign and once with it, so that only the difference counts
          const run = () => {
            const out: { speed: number; y: number; heading: number; broken: boolean }[] = [];
            approach(sign, side, mph * MPH);
            drive(14 / (mph * MPH) + 1, cruise(mph * MPH, TRIALS), () => {
              const v = car().rigid.linvel();
              out.push({ speed: Math.hypot(v.x, v.z), y: rig.y, heading: rig.heading, broken: broken(sign) });
              expect(rig.car.upset, what).toBe(false);
              if (broken(sign)) expect(insideCar(sign), `${what}: passes through the car`).toBe(0);
            });
            return out;
          };
          rig.onTick = null;
          const free = run();
          rig.onTick = () => breakaway.tick(rig.car);
          const hit = run();
          const after = hit.findIndex((h) => h.broken) + 1;
          expect(after, `${what}: breaks`).toBeGreaterThan(0);
          const lost = (free[after]!.speed - hit[after]!.speed) / MPH;
          const lift = Math.max(...hit.map((h, k) => Math.abs(h.y - free[k]!.y)));
          const turned = Math.max(...hit.map((h, k) => Math.abs(h.heading - free[k]!.heading))) * (180 / Math.PI);
          const where = side ? ` ${side > 0 ? 'right' : 'left'} corner` : '';
          lines.push(`${mph} mph${where}: lost ${lost.toFixed(2)} mph, moved up or down ${(lift * 1000).toFixed(0)} mm, turned ${turned.toFixed(1)} degrees`);
          expect(lost, `${what}: speed lost`).toBeGreaterThan(least);
          expect(lost, `${what}: speed lost`).toBeLessThan(most);
          expect(lift, `${what}: lifted`).toBeLessThan(0.05);
          expect(turned, `${what}: turned`).toBeLessThan(6);
          expectAtRest(sign, what);
          expect(rig.road.locate(about(sign)!.piece!.at.x, about(sign)!.piece!.at.z)!.s, `${what}: not thrown back`).toBeGreaterThan(TRIALS - 2.5);
        }
      }
      report(`${name}, ${about(sign)!.piece!.mass.toFixed(0)} kg\n  ${lines.join('\n  ')}`);
      breakables.length = real;
    }
  }, LONG_MS);

  it('fall over and stay lying where they really stand, if a car can get at them', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const { road } = rig;
    let hit = 0;
    for (const sign of breakables.filter((b, k): b is BreakableSign => b instanceof BreakableSign && k % 6 === 1)) {
      const at = road.locate(sign.x, sign.z)!;
      const own = Math.sign(at.d); // traffic keeps right
      const from = road.offset(at.s - own * 14, at.d - own * 2.2);
      breakaway.restore();
      rig.putAt(from.x, from.y, from.z, Math.atan2(sign.x - from.x, from.z - sign.z), 18);
      drive(1.2);
      if (!broken(sign)) continue; // behind a guardrail
      hit++;
      expectAtRest(sign, `${sign.kind} at ${at.s.toFixed(0)}, ${own > 0 ? 'right' : 'left'}`);
    }
    report(`${hit} real signs knocked over`);
    expect(hit).toBeGreaterThan(10);
  }, LONG_MS);

  it('tip over when they have come to rest standing on the edge of their plate', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const sign = plant(['distance']);
    approach(sign, 0, 15);
    drive(1.2);
    expect(broken(sign)).toBe(true);
    rig.put(TRIALS - 60, LANE);
    const piece = about(sign)!.piece!;
    const { body } = piece as unknown as { body: RAPIER.RigidBody };
    const on = (degrees: number) => {
      const half = (degrees * Math.PI) / 360;
      body.setRotation({ x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      drive(FRAME);
      const lowest = Math.min(...corners(sign).map(aboveGround));
      const at = body.translation();
      body.setTranslation({ x: at.x, y: at.y - lowest, z: at.z }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    };
    for (const degrees of [90, -90]) {
      on(degrees);
      drive(0.5);
      expect(aboveGround(piece.at), 'stands on its edge').toBeGreaterThan(0.5);
      let seconds = 0;
      for (; !piece.resting && seconds < 20; seconds += 0.25) drive(0.25);
      expect(seconds, 'comes to rest').toBeLessThan(20);
      expect(aboveGround(piece.at), 'lies down').toBeLessThan(0.4);
      report(`a sign put on its edge, turned by ${degrees} degrees, lies still after ${seconds} s`);
    }
    breakables.length = real;
  });

  it('stay up when the car passes beside them within 20 cm, or flies over them', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const { width, height, middle } = car();
    for (const plates of [['R2-1_55'], ['OM3-R'], ['postmile'], ['W1-1L', 'W13-1P_30']]) {
      const sign = plant(plates);
      // the outermost part of it that is no higher than the bonnet
      const low = Math.max(sign.posts[0]!.thick / 2, ...sign.plates.filter((p) => p.y - p.height / 2 < 1).map((p) => p.width / 2));
      for (const way of [1, -1]) {
        approach(sign, way * (width / 2 + low + 0.1), 25);
        drive(1, cruise(25, TRIALS));
        expect(rig.road.locate(rig.x, rig.z)!.s, 'has gone past').toBeGreaterThan(TRIALS + 3);
        expect(broken(sign) || leaning(sign), `${plates.join()} on side ${way}`).toBe(false);
      }
      // the lowest point of the body passes 10 cm over the top
      approach(sign, 0, 25, 4);
      const top = Math.max(sign.posts[0]!.top, ...sign.plates.map((p) => p.y + p.height / 2));
      const at = car().rigid.translation();
      car().rigid.setTranslation({ x: at.x, y: sign.y + top + 0.1 + height / 2 - middle.y, z: at.z }, true);
      car().rigid.setGravityScale(0, true);
      drive(0.4);
      car().rigid.setGravityScale(1, true);
      expect(rig.road.locate(rig.x, rig.z)!.s, 'has flown past').toBeGreaterThan(TRIALS + 4);
      expect(broken(sign) || leaning(sign), `${plates.join()} below`).toBe(false);
      breakables.length = real;
    }
  });

  it('hold a car that only rolls against them, lean, and give way when it pushes', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const sign = plant(['R2-1_55']);
    const nose = car().length / 2 + car().middle.z;
    const front = () => rig.road.locate(rig.x, rig.z)!.s + nose - TRIALS;
    approach(sign, 0, 0.7, nose + 0.25);
    drive(4);
    expect(broken(sign)).toBe(false);
    expect(leaning(sign)).toBe(true);
    const lean = about(sign)!.lean!.angle * (180 / Math.PI);
    expect(Math.abs(rig.car.speed), 'held').toBeLessThan(0.05);
    expect(front(), 'held').toBeLessThan(PHYSICS.scenery.breakaway.give);
    expect(lean).toBeGreaterThan(1);
    expect(lean).toBeLessThan(35);
    // backing away: it stands up again
    drive(2.5, { ...idle(), brake: 1 });
    drive(1);
    expect(front()).toBeLessThan(-0.3);
    expect(leaning(sign)).toBe(false);
    // and nobody gets stuck behind one
    approach(sign, 0, 0.3, 3.2);
    drive(5, { ...idle(), throttle: 0.6 });
    expect(broken(sign)).toBe(true);
    expect(rig.car.speed).toBeGreaterThan(5);
    report(`rolled against at walking pace: holds the car, leaning ${lean.toFixed(0)} degrees`);
  });

  it('one after the other all go down, and none jams under the car', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const row = [0, 7, 14, 21, 28, 35, 42, 49].map((ahead, k) => plant([['R2-1_55'], ['W5-2'], ['G11-1_rocky'], ['distance']][k % 4]!, ahead));
    const input = cruise(20, TRIALS, 6);
    approach(row[0]!, 0.3, 20);
    const speeds: number[] = [];
    let lift = 0;
    let wheels = 4;
    rig.car.noises.length = 0;
    drive(4.5, input, () => {
      const at = rig.road.locate(rig.x, rig.z)!;
      speeds.push(rig.car.speed);
      lift = Math.max(lift, Math.abs(rig.y - car().restHeight - rig.road.height(at.s, at.d)));
      wheels = Math.min(wheels, rig.car.wheelsDown);
    });
    const jolt = Math.max(...speeds.slice(1).map((v, k) => speeds[k]! - v));
    report(`8 signs in a row: ${(speeds[0]! / MPH).toFixed(0)} mph before, ${(speeds.at(-1)! / MPH).toFixed(0)} mph after, `
      + `at most ${(jolt / MPH).toFixed(1)} mph at once, body moved ${(lift * 1000).toFixed(0)} mm`);
    expect(row.every(broken)).toBe(true);
    expect(rig.car.noises.filter((n) => n.what === 'sign').map((n) => n.strength > 0.8), 'each of them is heard once').toEqual(row.map(() => true));
    expect(rig.road.locate(rig.x, rig.z)!.s).toBeGreaterThan(TRIALS + 60);
    expect(jolt).toBeLessThan(3 * MPH);
    expect(lift).toBeLessThan(0.08);
    expect(wheels).toBe(4);
    for (const [k, sign] of row.entries()) expectAtRest(sign, `sign ${k}`);
  }, LONG_MS);

  it('stand again after restore(), and far behind the car', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const sign = plant(['W1-1L', 'W13-1P_30']);
    const post = plant(['postmile'], 6);
    const drawn = () => [sign, post].flatMap(corners);
    const before = drawn();
    const same = (what: string) => drawn().forEach((p, k) => expect(p.distanceTo(before[k]!), what).toBeLessThan(0.002));
    // splinters are drawn while a sign is broken. The thin steel post has none
    const splintered = () => [sign, post].map((s) => (s as unknown as { left: { splinters: { copies: Copies }[] } }).left.splinters[0]?.copies.broken);
    expect(splintered()).toEqual([0, undefined]);
    approach(sign, 0, 15);
    drive(2, cruise(15, TRIALS));
    expect(broken(sign) && broken(post)).toBe(true);
    expect(loose()).toBe(2);
    expect(splintered()).toEqual([1, undefined]);
    breakaway.restore();
    expect(loose()).toBe(0);
    expect(splintered()).toEqual([0, undefined]);
    same('after restore()');

    approach(sign, 0, 15);
    drive(3, cruise(15, TRIALS));
    expect(loose()).toBe(2);
    // drives on: first the pieces stop costing anything, then, out of sight, they are signs again
    const away = (metres: number) => {
      rig.put(TRIALS + metres, LANE, 0, 10);
      drive(0.1);
    };
    away(400);
    expect(loose()).toBe(0);
    expect(broken(sign) && broken(post)).toBe(true);
    away(1300);
    expect(broken(sign) || broken(post)).toBe(false);
    same('far behind');
    // and break again next time
    approach(sign, 0, 15);
    drive(2, cruise(15, TRIALS));
    expect(broken(sign)).toBe(true);
    // a car that is put down just before a sign has not driven there through it
    rig.put(TRIALS, LANE);
    drive(0.1);
    approach(sign, 0, 0, car().length / 2 + car().middle.z + 0.4);
    drive(0.5);
    expect(broken(sign) || leaning(sign)).toBe(false);
  });

  it('fly on smoothly while the origin jumps', () => {
    rig.onTick = () => breakaway.tick(rig.car);
    const sign = plant(['R2-1_55']);
    approach(sign, 0, 25);
    const input = cruise(25, TRIALS);
    repeat(() => drive(FRAME, input), () => broken(sign));
    drive(0.2);
    const { at } = about(sign)!.piece!;
    expect(aboveGround(at), 'still in the air').toBeGreaterThan(0.8);
    const { x, z } = rig.origin;
    // the next zero point over, but still close enough for the game to keep it
    const step = rig.x > x ? 1024 : -1024;
    const last = at.clone();
    let jump = 0;
    rig.onTick = () => {
      breakaway.tick(rig.car);
      jump = Math.max(jump, at.distanceTo(last));
      last.copy(at);
    };
    rig.origin.focus(x + step, z, true);
    expect(rig.origin.x).toBe(x + step);
    drive(0.2);
    expect(jump).toBeGreaterThan(0.01);
    expect(jump).toBeLessThan(0.4);
    expectAtRest(sign, 'after the jump');
    // should it ever slip through the ground, it comes back up
    const { body } = about(sign)!.piece as unknown as { body: RAPIER.RigidBody };
    const under = body.translation();
    body.setTranslation({ ...under, y: under.y - 1.5 }, true);
    expectAtRest(sign, 'after slipping through the ground');
  });
});

describe('marker posts', () => {
  it('lie down under the car, swing back up and do not slow it', () => {
    const { road } = rig;
    const post = breakables.find((b) => b.kind === 'marker' && b.x && Math.abs(road.at(road.locate(b.x, b.z)!.s).curvature) < 1 / 300)!;
    const at = road.locate(post.x, post.z)!;
    const own = Math.sign(at.d);
    const from = road.offset(at.s - own * 14, at.d - own * 2.2);
    const run = (ticking: boolean) => {
      breakaway.restore();
      rig.car.noises.length = 0;
      rig.onTick = ticking ? () => breakaway.tick(rig.car) : null;
      rig.putAt(from.x, from.y, from.z, Math.atan2(post.x - from.x, from.z - post.z), 13);
      const seen: { angle: number; over: boolean; speed: number }[] = [];
      drive(4, idle(), () => {
        const p = new THREE.Vector3(post.x - rig.x, 0, post.z - rig.z).applyQuaternion(rig.car.object.quaternion.clone().invert());
        seen.push({ angle: about(post)?.lean?.angle ?? 0, over: Math.abs(p.x) < 0.6 && Math.abs(p.z) < 1.5, speed: rig.car.speed });
      });
      return seen;
    };
    const free = run(false);
    const seen = run(true);
    expect(rig.car.noises.filter((n) => n.what === 'post'), 'it slaps against the bumper once').toHaveLength(1);
    const flat = seen.filter((q) => q.over).map((q) => q.angle);
    expect(flat.length).toBeGreaterThan(5);
    expect(Math.min(...flat), 'down while the car is over it').toBeGreaterThan(1.1);
    const up = seen.slice(seen.findLastIndex((q) => q.over));
    expect(Math.min(...up.map((q) => q.angle)), 'swings past upright').toBeLessThan(-0.2);
    const still = up.findIndex((q) => q.angle === 0) * FRAME;
    expect(still, 'stands still again, seconds').toBeGreaterThan(0.6);
    expect(still, 'stands still again, seconds').toBeLessThan(2.5);
    seen.forEach((q, k) => expect(Math.abs(q.speed - free[k]!.speed)).toBeLessThan(0.02));
    report(`marker post: bent ${(Math.max(...flat) * 180 / Math.PI).toFixed(0)} degrees, still ${still.toFixed(1)} s after the car`);
  });
});

describe('two tall boxes', () => {
  /** Two weights gliding along the road: a cab and the trailer behind it, 0.5 and 1.1 m above the asphalt. */
  function truck(speed: number, d: number, from: number): { vehicle: Vehicle; move: () => void; dispose: () => void } {
    const { road, physics } = rig;
    const p = road.at(TRIALS);
    const facing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI - p.heading);
    const boxes = [{ length: 7, under: 0.5, back: 3.5 }, { length: 16, under: 1.1, back: 15.5 }].map(({ length, under, back }) => {
      const height = 4 - under;
      const rigid = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setGravityScale(0).setRotation(facing).setCanSleep(false)
        .setAdditionalMassProperties(15000, { x: 0, y: 0, z: 0 }, { x: 60000, y: 60000, z: 15000 }, { x: 0, y: 0, z: 0, w: 1 }));
      rigid.recomputeMassPropertiesFromColliders();
      const at = road.offset(TRIALS - from - back, d);
      rigid.setTranslation({ x: physics.toLocalX(at.x), y: at.y + under + height / 2, z: physics.toLocalZ(at.z) }, true);
      rigid.setLinvel({ x: p.tx * speed, y: p.grade * speed, z: p.tz * speed }, true);
      return { rigid, width: 2.5, height, length, middle: new THREE.Vector3(), object: new THREE.Object3D(), restHeight: under + height / 2 };
    });
    const vehicle = { bodies: boxes, noises: [] } as unknown as Vehicle;
    return {
      vehicle,
      move: () => {
        physics.step();
        breakaway.tick(vehicle);
        breakaway.present(1);
      },
      dispose: () => { for (const b of boxes) physics.world.removeRigidBody(b.rigid); },
    };
  }

  it('knocks down a plate that a car would pass under, and hardly notices', () => {
    const sign = plant(['W5-2']); // its lowest corner is 1.5 m up, its left one 0.62 m from the post
    const half = 1.25;
    rig.onTick = () => breakaway.tick(rig.car);
    approach(sign, car().width / 2 + 0.25, 20);
    drive(1.2, cruise(20, TRIALS));
    expect(broken(sign), 'car').toBe(false);
    rig.onTick = null;

    rig.put(TRIALS + 60, -LANE);
    breakaway.restore();
    const t = truck(20, LANE - half - 0.25, 6);
    for (let k = 0; k < 360; k++) t.move();
    expect(broken(sign), 'truck').toBe(true);
    const { x, z } = t.vehicle.bodies[0]!.rigid.linvel();
    report(`truck at 45 mph clips a sign: loses ${((20 - Math.hypot(x, z)) / MPH).toFixed(2)} mph`);
    expect(20 - Math.hypot(x, z)).toBeLessThan(0.1);
    t.dispose();
  });

  it('runs over a sign head-on, trailer and all, and the sign ends up on the road', () => {
    for (const plates of [['R2-1_55'], ['distance'], ['postmile']]) {
      const sign = plant(plates);
      rig.put(TRIALS + 120, -LANE);
      breakaway.restore();
      const t = truck(20, LANE, 6);
      let fastest = 0;
      let last: THREE.Vector3 | null = null;
      for (let k = 0; k < 1000; k++) {
        t.move();
        const piece = about(sign)?.piece;
        if (!piece) continue;
        if (last) fastest = Math.max(fastest, piece.at.distanceTo(last) * PHYSICS.world.ticksPerSecond);
        last = piece.at.clone();
      }
      expect(broken(sign), plates[0]).toBe(true);
      expect(fastest, `${plates[0]}: not shot away`).toBeLessThan(35);
      expect(about(sign)!.piece!.resting, `${plates[0]}: at rest`).toBe(true);
      expect(Math.min(...corners(sign).map(aboveGround)), plates[0]).toBeGreaterThan(-0.12);
      expect(Math.max(...corners(sign).map(aboveGround)), plates[0]).toBeLessThan(1.3);
      t.dispose();
      breakables.length = real;
    }
  });
});

describe('the truck', () => {
  let truck: Rig;
  let knocks: Breakaway;
  beforeAll(async () => {
    truck = await Rig.create(rig.section, (physics, ctx) => createTruck(physics, ctx, 'full'));
    knocks = new Breakaway(truck.physics, { ctx: truck.ctx, breakables });
    truck.onTick = () => knocks.tick(truck.car);
  }, SETUP_MS);
  afterEach(() => knocks.restore());

  type Known = Item & { piece: { body: RAPIER.RigidBody | null; points: THREE.Vector3[] } | null };
  const known = (thing: Breakable) => (knocks as unknown as { items: Map<Breakable, Known> }).items.get(thing);
  /** How far a thing is ahead of the kingpin's place in the tractor, and to its left, metres. */
  const fromPin = (thing: Breakable): { ahead: number; left: number } => {
    const p = new THREE.Vector3(thing.x - truck.x, 0, thing.z - truck.z).applyQuaternion(truck.car.object.quaternion.clone().invert());
    return { ahead: p.z - PLATE.z, left: p.x };
  };
  const go = (seconds: number, speed: number, each?: () => void): void => {
    const input = idle();
    for (let t = 0; t < seconds; t += FRAME) {
      input.throttle = clamp((speed - truck.car.speed) * 0.5 + 0.1, 0, 1);
      truck.frame(FRAME, input);
      knocks.present(truck.alpha);
      each?.();
    }
  };
  /** Corners and edges of a loose sign that are more than `deep` metres inside one of the truck's boxes on all sides. */
  const swallowed = (sign: Breakable, deep = 0.4): number => {
    const { at, body, points } = known(sign)!.piece!;
    if (!body) return 0;
    const turn = new THREE.Quaternion().copy(body.rotation() as THREE.Quaternion);
    return points.filter((point) => truck.car.bodies.some(({ rigid, parts }) => {
      const p = point.clone().applyQuaternion(turn).add(at);
      p.set(truck.physics.toLocalX(p.x), p.y, truck.physics.toLocalZ(p.z)).sub(rigid.translation() as THREE.Vector3);
      p.applyQuaternion(new THREE.Quaternion().copy(rigid.rotation() as THREE.Quaternion).invert());
      return parts!.some((b) => Math.abs(p.x - b.x) < b.width / 2 - deep && Math.abs(p.y - b.y) < b.height / 2 - deep && Math.abs(p.z - b.z) < b.length / 2 - deep);
    })).length;
  };

  it('has the outline of a truck: a hood, a tall cab, a low frame, and a trailer with room below', () => {
    truck.put(TRIALS, LANE);
    const [tractor, trailer] = truck.car.bodies.map((b) => {
      const w = new Bodywork(b);
      for (let k = 0; k < 2; k++) w.follow(truck.physics);
      return w;
    });
    const way = new THREE.Vector3();
    /** Metres to the bodywork from a place seen from the kingpin on the road: ahead, up, to the left. */
    const gap = (w: Bodywork, pin: number, ahead: number, up: number, left = 0): number => {
      const p = new THREE.Vector3(left, up - w.body.restHeight, ahead + pin).applyQuaternion(w.turn).add(w.body.rigid.translation() as THREE.Vector3);
      return w.distance(truck.physics.toMapX(p.x), p.y, truck.physics.toMapZ(p.z), way);
    };
    const { bodywork, wheelbase, fifthWheel, size } = PHYSICS.truck;
    const van = PHYSICS.trailer;
    const axle = wheelbase - fifthWheel.ahead;
    const [nose, back] = [axle + bodywork.nose, axle - bodywork.cabBack];
    const onTractor = (...at: [number, number, number?]) => gap(tractor!, PLATE.z, ...at);
    const onTrailer = (...at: [number, number, number?]) => gap(trailer!, kingpin('full').z, ...at);

    expect(onTractor(nose + 1, 0.6), 'ahead of the bumper').toBeCloseTo(1, 1);
    expect(onTractor(nose - 1, 0.6), 'behind the bumper').toBeLessThan(-0.5);
    expect(onTractor(nose - 1, bodywork.hood + 0.5), 'over the hood').toBeCloseTo(0.5, 1);
    expect(onTractor(nose - 1, 1.5, size.width / 2), 'beside the hood, over the fender').toBeGreaterThan(0.2);
    expect(onTractor(back + 1, size.height - 0.5), 'in the sleeper').toBeLessThan(-0.3);
    expect(onTractor(back - 1.5, 2.2), 'behind the cab').toBeGreaterThan(1);
    expect(onTractor(back - 0.3, 2.2, size.width / 2 + 0.5), 'beside the panel over the gap to the trailer').toBeCloseTo(0.5, 1);
    expect(onTractor(back - 0.6, 0.8, 0.9), 'between the cab and the wheels, beside the frame').toBeGreaterThan(0.1);
    expect(onTractor(-fifthWheel.ahead, 0.7, 0.9), 'in the drive wheels').toBeLessThan(-0.1);
    expect(onTractor(-fifthWheel.ahead, 0.1), 'under the drive axles').toBeGreaterThan(0);

    expect(onTrailer(-6, 2.5), 'in the van').toBeLessThan(-0.8);
    expect(onTrailer(-6, van.floor - 0.4), 'under its floor').toBeCloseTo(0.4, 1);
    expect(way.y, 'and the way out from there is down').toBeLessThan(-0.9);
    expect(onTrailer(-6, 0.6, van.size.width / 2 + 0.5), 'beside the panel between legs and wheels').toBeCloseTo(0.5, 1);
    expect(onTrailer(-van.wheelbase, 0.6), 'in its axles').toBeLessThan(-0.1);
    expect(onTrailer(-van.legs.behind, 0.6, van.legs.aside), 'in a leg').toBeLessThan(0);
    expect(onTrailer(-van.legs.behind, 0.6), 'between the legs').toBeGreaterThan(0.4);
    expect(onTrailer(van.kingpin - van.size.length + 0.17, 0.8), 'in the bar at the end').toBeLessThan(0);
  });

  it('breaks signs off with its bumper and its cab, and hardly notices', () => {
    const { bodywork, wheelbase, fifthWheel, size } = PHYSICS.truck;
    const nose = wheelbase - fifthWheel.ahead + bodywork.nose;
    const half = size.width / 2;
    const lines: string[] = [];
    // `side` is from the middle of the truck to the post, and it should break when the post is so far ahead of the kingpin
    for (const { name, plates, side, at } of [
      { name: 'speed limit', plates: ['R2-1_55'], side: 0, at: [nose - 0.6, nose + 0.5] },
      { name: 'big sign', plates: ['distance'], side: 0.3, at: [nose - 0.6, nose + 0.5] },
      { name: 'postmile', plates: ['postmile'], side: -0.8, at: [nose - 0.6, nose + 0.5] },
      // the bumper and the hood pass under its plate, which reaches over the lane, but the cab does not
      { name: 'warning sign beside the lane', plates: ['W5-2'], side: half + 0.25, at: [2, nose - 1.4] },
    ]) {
      const sign = plant(plates);
      for (const mph of [10, 30, 55]) {
        const what = `${name} at ${mph} mph`;
        const { d } = rig.road.locate(sign.x, sign.z)!;
        const run = (standing: boolean) => {
          knocks.restore();
          if (!standing) breakables.length = real;
          truck.put(TRIALS - 6, d + sign.posts[0]!.x - side, 0, mph * MPH);
          const speeds: number[] = [];
          const hits: number[] = [];
          let deep = 0;
          go(26 / (mph * MPH), mph * MPH, () => {
            speeds.push(truck.car.speed);
            if (!known(sign)?.piece || !standing) return;
            hits.push(fromPin(sign).ahead);
            deep = Math.max(deep, swallowed(sign));
          });
          if (!standing) breakables.push(sign);
          return { speeds, hit: hits[0] ?? NaN, deep };
        };
        const free = run(false);
        const { speeds, hit, deep } = run(true);
        expect(hit, `${what}: breaks`).toBeGreaterThan(at[0]!);
        expect(hit, what).toBeLessThan(at[1]!);
        expect(deep, `${what}: passes through the truck`).toBe(0);
        const lost = Math.max(...speeds.map((v, k) => free.speeds[k]! - v)) / MPH;
        expect(lost, what).toBeLessThan(0.4);
        lines.push(`${what}: ${hit.toFixed(1)} m ahead of the kingpin, loses ${lost.toFixed(2)} mph`);
        // the trailer has gone over it or past it as well
        go(8, 0);
        expect(known(sign)!.piece!.resting, `${what}: comes to rest`).toBe(true);
        const heights = corners(sign).map(aboveGround);
        expect(Math.min(...heights), what).toBeGreaterThan(-0.12);
        expect(Math.min(...heights), what).toBeLessThan(0.12);
      }
      breakables.length = real;
    }
    report(`the truck against signs\n  ${lines.join('\n  ')}`);
  }, LONG_MS);

  it('takes a sign along with the side of its trailer, which cuts the corner', () => {
    // the tightest bend, to the left: find out where the tractor and the trailer pass on the inside
    const [from, to] = [15040, 15118];
    const drive = (each: () => void) => {
      truck.put(from, LANE, 0, 8);
      truck.autopilot.direction = 1;
      const input = idle();
      for (let k = 0; k < 60 * 14; k++) {
        truck.autodrive(FRAME, input);
        each();
      }
    };
    /** Metres to the right of the centre line of the innermost points of both, where they pass `to`. */
    const inner = [Infinity, Infinity];
    drive(() => truck.car.bodies.forEach(({ object, width, length, middle }, k) => {
      for (let z = -length / 2; z < length / 2; z += 0.25) {
        const p = new THREE.Vector3(width / 2, 0, middle.z + z).applyQuaternion(object.quaternion).add(object.position);
        const at = truck.road.locate(truck.origin.toMapX(p.x), truck.origin.toMapZ(p.z))!;
        if (Math.abs(at.s - to) < 0.5) inner[k] = Math.min(inner[k]!, at.d);
      }
    }));
    expect(inner[0]! - inner[1]!, 'the trailer runs further in').toBeGreaterThan(0.6);

    const sign = plant(['postmile'], to - TRIALS, (inner[0]! + inner[1]!) / 2);
    const hits: number[] = [];
    drive(() => { if (known(sign)?.piece) hits.push(fromPin(sign).ahead); });
    expect(hits.length, 'broken').toBeGreaterThan(0);
    expect(hits[0], 'by the trailer').toBeLessThan(-3);
    report(`tightest bend: the trailer runs ${(inner[0]! - inner[1]!).toFixed(2)} m further in than the tractor and breaks a sign ${(-hits[0]!).toFixed(1)} m behind the kingpin`);
  }, LONG_MS);

  it('runs over marker posts, which stand up again under the trailer until its wheels come', () => {
    const { wheelbase, tandem, floor } = PHYSICS.trailer;
    const { radius } = PHYSICS.truck.wheels;
    for (const side of [0, 0.95]) { // between the wheels, and under them
      const at = truck.road.offset(TRIALS, LANE + side);
      const post: Breakable = { kind: 'marker', ...at, yaw: 0, posts: [{ x: 0, z: 0, top: 1.2, thick: 0.1 }], plates: [], visible: 100, cut: () => {}, move: () => {}, stand: () => {} };
      breakables.push(post);
      truck.put(TRIALS - 9, LANE, 0, 8);
      const seen: { ahead: number; angle: number; way: number }[] = [];
      go(5, 8, () => {
        const lean = known(post)?.lean as { angle: number; dirX: number; dirZ: number } | null | undefined;
        const { tx, tz } = truck.road.at(TRIALS);
        seen.push({ ahead: fromPin(post).ahead, angle: lean?.angle ?? 0, way: lean ? lean.dirX * tx + lean.dirZ * tz : 1 });
      });
      const between = (a: number, b: number) => seen.filter((q) => q.ahead < a && q.ahead > b).map((q) => q.angle);
      expect(Math.min(...between(4.5, 2.5)), 'down under the cab').toBeGreaterThan(1.1);
      const middle = between(-5, -wheelbase + 2);
      expect(middle.length).toBeGreaterThan(20);
      expect(Math.max(...middle), 'up again under the trailer').toBeLessThan(0.45);
      expect(1.2 * Math.cos(Math.min(...middle)), 'but not through its floor').toBeLessThan(floor + 0.03);
      const last = -wheelbase - tandem / 2;
      const under = between(last + radius / 2, last - radius / 2);
      expect(Math.min(...under), 'down under its last axle').toBeGreaterThan(1.35);
      if (side) expect(Math.max(...under), 'flat under its wheels').toBeGreaterThan(1.48);
      expect(Math.min(...seen.map((q) => q.way)), 'leans the way the truck goes').toBeGreaterThan(0.6);
      expect(seen.at(-1)!.angle, 'stands again').toBe(0);
      breakables.length = real;
    }
  });
});

describe('cutting a model in two', () => {
  it('leaves two short stumps of the warning sign, and everything else above them', async () => {
    const doc = await new NodeIO().read(resolve(PUBLIC, 'models/roadside/sign-road-closed-ahead.glb'));
    const whole = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const part = (keep: 'above' | 'below') => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(whole.getAttribute('POSITION')!.getArray()!), 3));
      g.setIndex([...whole.getIndices()!.getArray()!]);
      cutModel(g, 0.08, keep);
      const box = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const k of g.index!.array) box.expandByPoint(v.fromBufferAttribute(g.getAttribute('position'), k));
      return { box, faces: g.index!.count / 3 };
    };
    const [upper, lower] = [part('above'), part('below')];
    expect(upper.box.min.y).toBeCloseTo(0.08, 5);
    expect(upper.box.max.y).toBeGreaterThan(3);
    expect(upper.faces).toBe(whole.getIndices()!.getCount() / 3);
    expect(lower.box.min.y).toBeLessThan(-0.9);
    expect(lower.box.max.y).toBeCloseTo(0.08, 5);
    expect(lower.box.max.x).toBeCloseTo(0.345, 2);
    expect(lower.faces).toBe(24); // two boxes with all their sides
  });
});

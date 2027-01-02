/** The winch of the 4x4s: what it hooks on to, how hard and how fast it pulls, and that its cable can do nothing but pull. Numbers of a real one: docs/OFFROAD.md. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { COLLIDES } from '../../src/physics/PhysicsWorld';
import type { CarKind } from '../../src/vehicles/Car';
import { CableLine } from '../../src/vehicles/offroad/CableLine';
import type { Winch } from '../../src/vehicles/offroad/Winch';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { table } from '../../src/vehicles/parts/Engine';
import { SEDAN } from '../../src/vehicles/Sedan';
import { SUV } from '../../src/vehicles/Suv';
import type { WinchAnchor } from '../../src/vehicles/Vehicle';
import { anchorsNear } from '../../src/world/trails/Anchors';
import { REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';

const N = PHYSICS.winch;
const MOST = 44500;
/** 1 m/s in feet per minute. */
const FT_MIN = 196.85;
const tree = (x: number, z: number, y = 0.7): WinchAnchor => ({ x, y, z, radius: 0.2, what: 'tree' });

async function standing(kind: CarKind, options: TrackOptions): Promise<{ t: TestTrack; w: Winch }> {
  const t = await TestTrack.create({ kind, surface: 'dirt', ...options });
  Object.assign(t.input, REAL);
  t.run(1);
  return { t, w: t.car.offroad!.winch };
}
/** Something that stands on the ground, from the front of a slab to its back, metres ahead. Its face leans back by `lean`. */
function step(t: TestTrack, high: number, { from = 3, to = 24, lean = 0, group = COLLIDES.ground } = {}): void {
  const points = [-4, 4].flatMap((x) => [x, -1, from, x, 0, from, x, high, from + lean, x, high, to, x, -1, to]);
  const { world } = t.physics;
  world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(points))!.setDensity(0).setFriction(0.8).setCollisionGroups(group), world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
  t.physics.step();
}
const KINDS = [['SUV', SUV], ['open 4x4', OPEN_4X4]] as const;

describe('hooking it on', () => {
  it('takes the best thing ahead, neither what is behind, nor too far, nor too near to be of use', async () => {
    const { t, w } = await standing(SUV, { anchors: [tree(0, -10), tree(12, 1), tree(0, 31), tree(1, 3.4), tree(8, 14), tree(-1, 16)] });
    expect(t.car.command('winch')).toMatch(/^Hooked on to a tree, 4\d ft\. Hold \{cableIn\} to pull in\.$/);
    expect(w.anchor).toMatchObject({ x: -1, z: 16 });
    expect(t.car.dash.offroad!.winch).toMatchObject({ hooked: true, turns: null });
    expect(t.car.dash.offroad!.winch.feet).toBeCloseTo((16 - w.line.points[0]!.z - 0.2 - N.strap) * 3.28, 0);
  });

  it('leaves what stands beside its front wheel, or so far to the side that it would be dragged off the trail, for when there is nothing else', async () => {
    const [beside, aside, ahead] = [tree(2.6, 6.2), tree(7, 11.5), tree(-2, 25)];
    for (const [anchors, takes] of [[[beside, aside, ahead], ahead], [[beside, ahead], ahead], [[aside, ahead], ahead], [[aside], aside], [[beside], beside]] as const) {
      const { t, w } = await standing(SUV, { anchors: [...anchors] });
      const { ground } = (t.car as unknown as { ctx: { ground: { sample: (x: number, z: number) => object } } }).ctx;
      const { sample } = ground;
      ground.sample = (x, z) => ({ ...sample(x, z), onRoad: Math.abs(x) < 1.8 });
      t.car.command('winch');
      expect(w.anchor).toEqual(takes);
    }
  });

  it('lets go at the second press, and then takes another one, until the vehicle has moved', async () => {
    const options = { anchors: [tree(0, 15), tree(3, 16)] };
    const { t, w } = await standing(SUV, options);
    const seen: (number | undefined)[] = [];
    for (let k = 0; k < 6; k++) {
      t.car.command('winch');
      seen.push(w.anchor?.x);
    }
    expect(seen).toEqual([0, undefined, 3, undefined, 0, undefined]);
  });

  it('can be asked whether it would reach something, and is as it was after that', async () => {
    for (const [anchors, answer] of [[[tree(0, 15)], true], [[tree(0, -15)], false]] as const) {
      const { w } = await standing(SUV, { anchors });
      w.rights = true; // as it stays after a vehicle has been put back onto its wheels
      w.edge.set(0.7, -0.4, 0);
      expect(w.reaches()).toBe(answer);
      expect([w.rights, ...w.edge.toArray()]).toEqual([true, 0.7, -0.4, 0]);
    }
  });

  it('says so when there is nothing, and waits until the vehicle stands', async () => {
    const { t, w } = await standing(SUV, { anchors: [tree(0, -12)] });
    expect(t.car.command('winch')).toBe('Nothing to hook on to within 90 ft ahead');
    t.put(3);
    t.run(0.1);
    expect(t.car.command('winch')).toMatch(/^Stop first/);
    expect(w.anchor).toBeNull();
  });

  it('does not go through what stands in the way, and not behind a hill, but over a low crest', async () => {
    for (const [high, group, hooks] of [[1.5, COLLIDES.barrier, false], [0.9, COLLIDES.ground, true]] as const) {
      const { t, w } = await standing(SUV, { anchors: [tree(0, 20, 1.2)] });
      step(t, high, { from: 8, to: 9, group });
      t.car.command('winch');
      expect(w.anchor !== null, `${high} m`).toBe(hooks);
      if (hooks) expect(w.line.count).toBeGreaterThan(2);
    }
    const ground = { height: (_: number, z: number) => (z > 8 && z < 12 ? 2.5 : 0) };
    const { t, w } = await standing(SUV, { anchors: [tree(0, 20, 1.2)] });
    Object.assign((t.car as unknown as { ctx: { ground: object } }).ctx.ground, ground);
    t.car.command('winch');
    expect(w.anchor, 'behind a hill').toBeNull();
  });

  it('is nothing that the other cars have', async () => {
    const t = await TestTrack.create({ kind: SEDAN, anchors: [tree(0, 12)] });
    expect(t.car.command('winch')).toBe('Only the 4x4s have that');
  });

  it('finds trees with a real trunk, boulders and posts, nearest first', () => {
    const rock = (x: number, size: number, climb = false) => ({ x, y: 0.1, z: 0, size, ground: 0, climb }) as never;
    const post: WinchAnchor = { x: 9, y: 0.6, z: 0, radius: 0.15, what: 'post' };
    const all = anchorsNear({
      trunks: () => [{ key: 'a', x: 14, y: 2, z: 0, radius: 0.3, height: 4 }, { key: 'b', x: 1, y: 2, z: 0, radius: 0.05, height: 4 }],
      rocks: { near: () => [rock(5, 0.8), rock(2, 0.3), rock(3, 0.6, true)] },
      posts: () => [post],
    }, 0, 0, 27);
    expect(all.map(({ what, x }) => [what, x])).toEqual([['boulder', 5], ['post', 9], ['tree', 14]]);
    expect(all[2]!.y).toBeGreaterThan(2.5);
  });
});

describe('pulling', () => {
  it('comes in at 27 ft a minute without a load, and at 9 to 11 with 4,000 lb on the first layer', async () => {
    const { t, w } = await standing(SUV, { grade: 0.5, surface: 'rock', anchors: [tree(0, 24.5, 12.95)] });
    t.car.command('winch');
    expect(w.out, 'first layer').toBeGreaterThan(22.5);
    t.input.cable = 1;
    // the brakes add to the slope until it is about that much
    t.input.brake = 0.1;
    t.until(() => false, 6, () => { t.input.brake = Math.max(0, t.input.brake + (17800 - w.pull) * 2e-7); });
    const { out } = w;
    let pull = 0;
    t.run(3, () => { pull += w.pull / 360; });
    expect(pull / 4448, '1,000 lb').toBeGreaterThan(3.6);
    expect(pull / 4448, '1,000 lb').toBeLessThan(4.4);
    const speed = ((out - w.out) / 3) * FT_MIN;
    expect(speed).toBeGreaterThan(9);
    expect(speed).toBeLessThan(11);
    expect(table(N.speed, 0) * FT_MIN).toBeCloseTo(27.1, 0);
  });

  it('comes in faster with more of it on the drum', async () => {
    const speeds: number[] = [];
    for (const far of [26, 13, 6.5]) {
      const { t, w } = await standing(SUV, { surface: 'asphalt', anchors: [tree(0, far + 1)] });
      t.car.command('winch');
      t.input.cable = 1;
      t.run(3);
      const { out } = w;
      t.run(3);
      speeds.push(((out - w.out) / 3) * FT_MIN);
    }
    // rolling on a hard road takes 50 lb: 27.1 ft a minute and a little less, divided by the share of the pull
    expect(speeds[0]).toBeGreaterThan(24);
    expect(speeds[0]).toBeLessThan(27.1);
    expect(speeds[1]! / speeds[0]!).toBeCloseTo(1 / 0.67, 1);
    expect(speeds[2]! / speeds[0]!).toBeCloseTo(1 / 0.57, 1);
  });

  it('gets weaker with every layer on the drum, and gives up where nothing moves', async () => {
    for (const [far, share] of [[26, 1], [20, 0.8], [13, 0.67], [6.5, 0.57]] as const) {
      const { t, w } = await standing(SUV, { anchors: [tree(0, far + 1, 1)] });
      t.car.command('winch');
      t.body.lockTranslations(true, true);
      t.body.lockRotations(true, true);
      t.input.cable = 1;
      t.run(14);
      expect(w.pull / MOST, `${w.out.toFixed(1)} m out`).toBeGreaterThan(share - 0.005);
      expect(w.pull / MOST).toBeLessThan(share * 1.06 + 0.04);
      expect(t.car.dash.offroad!.winch.load).toBe(1);
      expect(t.said.filter((s) => s.startsWith('Too heavy'))).toHaveLength(1);
    }
  });

  it.each(KINDS)('pulls the %s over a ledge that it does not get up by itself at a crawl', async (_, kind) => {
    for (const winch of [true, false]) {
      const { t, w } = await standing(kind, { surface: 'rock', anchors: [tree(0, 22, 1.15)] });
      step(t, 0.45, { lean: 0.2 });
      t.car.setUp('4L');
      if (winch) t.car.command('winch');
      t.input.cable = 1;
      t.input.throttle = 0.05;
      let nose = 0;
      const took = t.until(() => t.z > 5.5, 60, () => { nose = Math.max(nose, -t.dive); });
      if (!winch) expect(took).toBe(Infinity);
      else {
        expect(took).toBeLessThan(60);
        expect(nose, 'it climbs').toBeGreaterThan(0.1);
        expect(t.y).toBeGreaterThan(0.45 + kind.numbers.centerOfMassHeight - 0.1);
        expect(w.anchor).not.toBeNull();
      }
    }
  }, 60000);

  it('needs neither neutral nor the brake: both let go while it pulls, and hold again when it stops', async () => {
    const { t, w } = await standing(SUV, { grade: 0.2, anchors: [tree(0, 20, 4.7)] });
    expect(t.car.dash.selector).toBe('P');
    t.car.command('winch');
    const from = t.z;
    t.input.cable = 1;
    t.run(10);
    expect(t.z - from).toBeGreaterThan(0.5);
    expect(w.pull, 'not against locked wheels').toBeLessThan(7000);
    t.input.cable = 0;
    t.run(1);
    const there = t.z;
    t.run(4);
    expect(Math.abs(t.z - there)).toBeLessThan(0.02);
  });

  it('wakes a parked vehicle', async () => {
    const { t } = await standing(SUV, { anchors: [tree(0, 20)] });
    t.car.command('winch');
    t.run(0.1);
    t.body.sleep();
    t.run(1);
    expect(t.body.isSleeping()).toBe(true);
    t.input.cable = 1;
    const from = t.z;
    t.run(6);
    expect(t.z - from).toBeGreaterThan(0.3);
  });

  it('pulls to the side as well, and stops when the vehicle is there', async () => {
    const { t, w } = await standing(SUV, { anchors: [tree(5, 8)] });
    t.car.command('winch');
    t.input.cable = 1;
    t.until(() => w.out < N.nearest, 80);
    t.run(1);
    expect(t.heading * 57.3, 'it has turned towards the tree').toBeGreaterThan(20);
    expect(w.out).toBeLessThan(N.nearest + 0.05);
    expect(t.car.dash.offroad!.winch.turns).toBeNull();
    expect(t.said.filter((said) => said.startsWith('All of the cable is in'))).toHaveLength(1);
    expect(t.car.dash.offroad!.winch.feet, 'from which Trailside.ts knows it, too').toBeLessThan(2.1);
  });
});

describe('the cable', () => {
  it('only pulls: slack it does nothing, and it gives nothing back that it has not taken', async () => {
    for (const [, kind] of KINDS) {
      const { t, w } = await standing(kind, { grade: 0.5, surface: 'rock', anchors: [tree(0, 20, 10.7)] });
      t.car.command('winch');
      const at = t.body.translation();
      t.body.setTranslation({ x: at.x, y: at.y + 1.02, z: at.z + 2 }, true);
      const neutral = (): void => {
        t.car.gearbox.select('N');
        t.car.feet.holding = false;
      };
      const energy = (): number => {
        const [v, turns, m] = [t.body.linvel(), t.body.angvel(), t.body.mass()];
        return 0.5 * m * (v.x ** 2 + v.y ** 2 + v.z ** 2) + m * 9.81 * t.y + 0.5 * 3000 * (turns.x ** 2 + turns.y ** 2 + turns.z ** 2);
      };
      const before = energy();
      let fastest = 0;
      let most = 0;
      t.run(0.5, () => { neutral(); expect(w.pull).toBe(0); });
      t.run(12, () => {
        neutral();
        fastest = Math.min(fastest, t.car.speed);
        most = Math.max(most, w.pull);
        expect(energy() - before).toBeLessThan(200);
      });
      expect(fastest, 'it rolled back into it').toBeLessThan(-3);
      expect(most).toBeGreaterThan(20000);
      expect(most, 'then the drum slips, which pulls 0.8 times as hard with so much cable out').toBeLessThanOrEqual(N.brake * MOST * 0.8 + 1);
      expect(Math.abs(t.car.speed), 'and hangs in it').toBeLessThan(0.02);
    }
  });

  it('lies over whatever is higher than the straight line', async () => {
    const { t } = await standing(SUV, {});
    const bump = (_: number, z: number): number => Math.max(0, 1.6 - 0.25 * Math.abs(z - 9));
    const line = new CableLine(t.physics, { height: bump }, t.body);
    line.lay({ x: 0, y: 0.7, z: 0 }, { x: 0, y: 0.8, z: 20 });
    expect(line.count).toBeGreaterThan(2);
    expect(line.length).toBeGreaterThan(20.05);
    const { points, count } = line;
    for (let z = 0.6; z < 19.4; z += 0.2) {
      const k = points.slice(0, count).findIndex((p) => p.z >= z);
      const [a, b] = [points[k - 1]!, points[k]!];
      expect(a.y + ((b.y - a.y) * (z - a.z)) / (b.z - a.z), `${z} m`).toBeGreaterThan(bump(0, z) - 0.08);
    }
    // and the way gets longer bit by bit while the ground below it changes, not with a jump
    let last = line.length;
    for (let k = 0; k < 600; k++) {
      line.follow({ x: 0.005 * k, y: 0.7, z: 0.004 * k }, { x: 0, y: 0.8, z: 20 }, 1 / 120);
      expect(Math.abs(line.length - last)).toBeLessThan(0.02);
      last = line.length;
    }
  });

  it('tells whoever has driven past the tree with his hook on it that the cable holds him, and not to lock an axle', async () => {
    const { t, w } = await standing(SUV, { anchors: [tree(0, 9)] });
    t.car.setUp('4L');
    t.run(1.5);
    t.car.command('winch');
    t.input.throttle = 0.6;
    t.run(9);
    expect(t.z).toBeGreaterThan(9);
    expect(Math.abs(t.car.speed)).toBeLessThan(0.5);
    expect(t.car.winchHolds()).toBe(true);
    expect(t.said).toEqual(['The cable of the winch holds it back. {winch} lets go.']);
    t.input.cable = 1;
    t.run(1);
    expect(w.holds, 'while it pulls in').toBe(false);
    t.input.throttle = t.input.cable = 0;
    t.put();
    t.car.command('winch');
    t.input.cable = 1;
    t.run(3);
    t.input.cable = 0;
    t.input.throttle = 0.3;
    t.run(0.3);
    expect(w.holds, 'nor while it hangs in front of him').toBe(false);
  }, 60000);

  it('is let go when the vehicle is put somewhere else, and comes off when it drives away', async () => {
    const { t, w } = await standing(SUV, { surface: 'asphalt', anchors: [tree(0, 12)] });
    t.car.command('winch');
    t.put();
    expect(w.anchor).toBeNull();
    expect(t.car.dash.offroad!.winch.hooked).toBe(false);
    t.run(1);
    t.car.command('winch');
    // he drives on, past the tree and as far again
    const at = t.body.translation();
    t.body.setTranslation({ ...at, z: 20 }, true);
    t.body.setLinvel({ x: 0, y: 0, z: 9 }, true);
    t.car.gearbox.select('N');
    t.until(() => !w.anchor, 3);
    expect(w.anchor).toBeNull();
    expect(t.car.speed).toBeGreaterThan(3);
    expect(t.car.upset).toBe(false);
    expect(t.said.at(-1)).toMatch(/come off/);
  });
});

describe('a vehicle on its side or roof', () => {
  const lay = (t: TestTrack, turned: number): void => {
    t.body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), turned), true);
    t.body.setTranslation({ x: 0, y: 1.1, z: 0 }, true);
    t.run(3);
    expect(t.car.upset).toBe(true);
  };
  for (const [name, kind] of KINDS) {
    it.each([['left side', -Math.PI / 2, -12], ['right side', Math.PI / 2, 12], ['roof', Math.PI, 12]] as const)(`gets back onto its wheels: the ${name}, from its %s`, async (_, turned, x) => {
      const { t, w } = await standing(kind, { anchors: [tree(x, 2, 1)] });
      lay(t, turned);
      expect(t.car.command('winch')).toMatch(/back onto its wheels\.$/);
      t.input.cable = 1;
      t.until(() => !w.anchor, 60);
      t.input.cable = 0;
      t.run(3);
      expect(t.car.upset).toBe(false);
      expect(t.car.wheelsDown).toBe(4);
      expect(t.said.at(-1)).toMatch(/^Back on its wheels/);
    }, 60000);
  }

  // on the wrong side it would pull it further over, and from close by all of the cable is in before the vehicle is up
  it.each([['on the wrong side', 12], ['too near', -3.5]] as const)('a tree %s is none: a stake in the ground holds the cable instead', async (_, x) => {
    for (const [, kind] of KINDS) for (const turned of [-Math.PI / 2, Math.PI]) {
      const { t, w } = await standing(kind, { anchors: turned === Math.PI ? [] : [tree(x, 1)] });
      lay(t, turned);
      expect(t.car.winchReaches()).toBe(true);
      expect(t.car.command('winch')).toMatch(/^Hooked on to a stake in the ground, \d+ ft\. Hold \{cableIn\} to pull it back onto its wheels\.$/);
      expect(w.anchor!.what).toBe('stake');
      if (turned < 0) expect(w.anchor!.x).toBeLessThan(-5);
      t.input.cable = 1;
      t.until(() => !w.anchor, 60);
      t.input.cable = 0;
      t.run(3);
      expect(t.car.upset).toBe(false);
      expect(t.car.wheelsDown).toBe(4);
    }
  }, 60000);

  it('a post beside its middle counts from there, and not from the bumper: what is too near to turn it over from its roof is left alone', async () => {
    for (const [, kind] of KINDS) for (const [x, what] of [[-5, 'stake'], [-7, 'tree']] as const) {
      const { t, w } = await standing(kind, { anchors: [tree(x, -1.5)] });
      lay(t, Math.PI);
      t.car.command('winch');
      expect(w.anchor!.what).toBe(what);
      t.input.cable = 1;
      t.until(() => !w.anchor, 60);
      expect(t.said.at(-1), `${what} ${x}`).toMatch(/^Back on its wheels/);
    }
  }, 60000);

  it('half way up the key twice in a row hooks it on again to be turned over, and not to be pulled ahead', async () => {
    for (const [, kind] of KINDS) {
      const { t, w } = await standing(kind, { anchors: [tree(0, 14)] });
      lay(t, -Math.PI / 2);
      t.car.command('winch');
      t.input.cable = 1;
      const up = (): number => new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().copy(t.body.rotation() as THREE.Quaternion)).y;
      t.until(() => up() > 0.55, 60);
      t.input.cable = 0;
      expect(t.car.command('winch')).toBe('The winch is off');
      t.run(0.1);
      expect(up(), 'it has not fallen back yet').toBeGreaterThan(0.4);
      expect(t.car.command('winch')).toMatch(/^Hooked on to a stake .* back onto its wheels\.$/);
      t.input.cable = 1;
      t.until(() => !w.anchor, 60);
      t.run(2);
      expect([t.car.upset, t.car.wheelsDown]).toEqual([false, 4]);
      expect(t.car.command('winch'), 'on its wheels again').toMatch(/^Hooked on to a tree, .* to pull in\.$/);
    }
  }, 60000);

  it('but no stake goes into rock or asphalt', async () => {
    for (const surface of ['rock', 'asphalt'] as const) {
      const { t, w } = await standing(SUV, { surface });
      lay(t, Math.PI);
      expect(t.car.winchReaches()).toBe(false);
      expect(t.car.command('winch')).toMatch(/^Nothing here holds a winch/);
      expect(w.anchor).toBeNull();
    }
  });
});

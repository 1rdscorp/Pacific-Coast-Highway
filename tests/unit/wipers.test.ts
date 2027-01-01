/** The windshield wipers: when they are where, and that the blades lie on the bent glass of both vehicles at every moment. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { WEATHERS } from '../../src/config/conditions';
import { PHYSICS } from '../../src/config/physics';
import { WIPERS } from '../../src/config/wipers';
import { MPS_TO_MPH } from '../../src/core/math';
import { CabGlass } from '../../src/vehicles/CabGlass';
import { pours } from '../../src/vehicles/glassWater';
import type { Outside } from '../../src/vehicles/Vehicle';
import { WiperMotion } from '../../src/vehicles/WiperMotion';
import type { Wipers } from '../../src/vehicles/Wipers';
import { readModel } from './cabinModel';
import { isPlaceholder } from './ownModel';

const DT = 1 / 60;

/** Runs for some seconds and gives the share of the way at every frame. */
function run(motion: WiperMotion, seconds: number, speed: Outside['wipers']): number[] {
  return Array.from({ length: Math.round(seconds / DT) }, () => {
    motion.update(DT, speed);
    return motion.share;
  });
}
/** How often they have reached the far end. */
const wipes = (shares: number[]): number => shares.filter((s, k) => k > 0 && k < shares.length - 1 && s > 0.9 && s >= shares[k - 1]! && s > shares[k + 1]!).length;

describe('the motor of the wipers', () => {
  it('stands still while they are switched off', () => {
    expect(new Set(run(new WiperMotion(WIPERS.car), 5, 0))).toEqual(new Set([0]));
  });

  it.each(['car', 'truck'] as const)('of the %s wipes as often as the settings say, and as the law wants', (kind) => {
    const { slow, fast, pause } = WIPERS[kind];
    expect(wipes(run(new WiperMotion(WIPERS[kind]), 60, 2))).toBeCloseTo(60 / slow, -0.5);
    expect(wipes(run(new WiperMotion(WIPERS[kind]), 60, 3))).toBeCloseTo(60 / fast, -0.5);
    expect(wipes(run(new WiperMotion(WIPERS[kind]), 60, 1))).toBeCloseTo(60 / pause, -0.3);
    // FMVSS 104: at least 45 a minute, and a slower speed of at least 20 that is at least 15 slower
    expect(60 / fast).toBeGreaterThanOrEqual(45);
    expect(60 / slow).toBeGreaterThanOrEqual(20);
    expect(60 / fast - 60 / slow).toBeGreaterThanOrEqual(15);
  });

  it('finishes a wipe that has begun, and then rests at the foot of the glass', () => {
    const motion = new WiperMotion(WIPERS.car);
    run(motion, 0.4, 2);
    expect(motion.share).toBeGreaterThan(0.3);
    const after = run(motion, 3, 0);
    expect(Math.max(...after)).toBeGreaterThan(0.99); // first up to the end
    expect(after.slice(-60)).toEqual(Array(60).fill(0));
  });

  it('never jumps, whatever the driver does with the switch', () => {
    const motion = new WiperMotion(WIPERS.car);
    const shares = ([2, 3, 1, 3, 0, 2, 3, 0, 1, 2] as const).flatMap((speed, k) => run(motion, 0.37 + 0.21 * k, speed));
    const steps = shares.slice(1).map((s, k) => Math.abs(s - shares[k]!));
    expect(Math.max(...steps)).toBeLessThan((Math.PI / WIPERS.car.fast) * DT * 1.05);
  });

  it('goes on evenly from one wipe to the next', () => {
    const shares = run(new WiperMotion(WIPERS.truck), 10, 2);
    const still = shares.filter((s, k) => k > 0 && s === shares[k - 1]).length;
    expect(still).toBe(0);
  });
});

const KINDS = {
  car: { id: 'sedan', eyes: PHYSICS.sedan.views.driver, settings: WIPERS.car, open: false },
  truck: { id: 'tractor', eyes: PHYSICS.truck.views.driver, settings: WIPERS.truck, open: false },
  SUV: { id: 'suv', eyes: PHYSICS.suv.views.driver, settings: WIPERS.car, open: false },
  'open 4x4': { id: 'open4x4', eyes: PHYSICS.open4x4.views.driver, settings: WIPERS.car, open: true },
} as const;

describe.each(['car', 'truck', 'SUV', 'open 4x4'] as const)('the wipers of the %s', (kind) => {
  const { id, eyes, settings, open } = KINDS[kind];
  const model = readModel(id);
  const eye = new THREE.Vector3(...eyes as [number, number, number]);
  const glass = model.then((m) => CabGlass.of(m, m.getObjectByName('cabin')!, eye, settings, open)!);
  const steps = Array.from({ length: 41 }, (_, k) => k / 40);
  const segment = ({ near, far }: { near: THREE.Vector2; far: THREE.Vector2 }) => Array.from({ length: 13 }, (_, k) => near.clone().lerp(far, k / 12));
  const corners = (wipers: Wipers) => Array.from(wipers.mesh.geometry.getAttribute('position').array);

  it('are two, found by their names, and lie at the foot of the windshield', async () => {
    const { wipers, panes } = await glass;
    expect(wipers!.blades).toHaveLength(2);
    const pane = panes.find(({ side }) => side === 'front')!;
    for (const { now } of wipers!.blades) for (const p of segment(now)) expect(p.y).toBeLessThan(-0.13);
    expect(pane.out.z).toBeGreaterThan(0.4);
  });

  it.runIf(isPlaceholder(id) && (kind === 'car' || kind === 'truck'))('change their speed in the rain of the game where the settings say', async () => {
    const pane = (await glass).pane('front')!;
    const at = (mph: number) => pours(pane, WEATHERS.rain.rain, mph / MPS_TO_MPH);
    const from = (limit: number) => Array.from({ length: 100 }, (_, mph) => mph).find((mph) => at(mph) > limit)!;
    const { steady, hard } = settings.water;
    expect([from(steady), from(hard)]).toEqual(kind === 'car' ? [12, 51] : [12, 50]);
    expect(Math.round(at(55) / at(0)), 'times as much water at 55 mph as standing').toBe(kind === 'car' ? 3 : 10);
  });

  it('keep the rubber on the bent glass at every angle', async () => {
    const { wipers, panes } = await glass;
    const pane = panes.find(({ side }) => side === 'front')!;
    const at = wipers!.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    for (const share of steps) {
      wipers!.show(share);
      // the lowest corner next to each place of the rubber is no further from the glass than a finger is thick, and never behind it
      for (const [i, { now }] of wipers!.blades.entries()) {
        const { from, to } = (wipers as unknown as { wipers: { from: number; to: number }[] }).wipers[i]!; // the axle of the other one may stand beside its tip, and lower
        for (const spot of segment(now).slice(1)) {
          let nearest = Infinity;
          for (let k = from; k < to; k++) {
            pane.onSheet(p.fromBufferAttribute(at, k), p);
            if (Math.hypot(p.x - spot.x, p.y - spot.y) < 0.04) nearest = Math.min(nearest, p.z - pane.height(p.x, p.y));
          }
          expect(nearest, `at ${share}`).toBeGreaterThan(-0.001);
          expect(nearest, `at ${share}`).toBeLessThan(0.012);
        }
      }
    }
  });

  it('never get into one another\'s way', async () => {
    const { wipers } = await glass;
    for (const share of steps) {
      wipers!.show(share);
      const [left, right] = wipers!.blades.map(({ now }) => segment(now)) as [THREE.Vector2[], THREE.Vector2[]];
      expect(Math.min(...left.flatMap((p) => right.map((q) => p.distanceTo(q)))), `at ${share}`).toBeGreaterThan(0.03);
    }
  });

  it.runIf(isPlaceholder(id))('clear the glass that the driver looks through', async () => {
    const { wipers, panes } = await glass;
    const pane = panes.find(({ side }) => side === 'front')!;
    // where the driver looks at the road: from 100 m ahead to 10 m, and a little to both sides
    const sights = [-0.12, 0, 0.12].flatMap((left) => [0.01, 0.06, 0.11].map((down) => {
      const way = new THREE.Vector3(Math.sin(left), -Math.sin(down), Math.cos(left));
      const far = pane.middle.clone().sub(eye).dot(pane.out) / way.dot(pane.out);
      return pane.onSheet(eye.clone().addScaledVector(way, far));
    }));
    const passed = sights.map(() => false);
    let before = wipers!.blades.map(({ now }) => ({ near: now.near.clone(), far: now.far.clone() }));
    for (const share of steps) {
      wipers!.show(share);
      wipers!.blades.forEach(({ now }, i) => {
        const quad = [before[i]!.near, before[i]!.far, now.far, now.near];
        sights.forEach((p, k) => { passed[k] ||= inside(p, quad); });
      });
      before = wipers!.blades.map(({ now }) => ({ near: now.near.clone(), far: now.far.clone() }));
    }
    expect(passed.every(Boolean), JSON.stringify(sights.map(({ x, y }, k) => [x.toFixed(2), y.toFixed(2), passed[k]]))).toBe(true);
  });

  it('come back to exactly where they were', async () => {
    const { wipers } = await glass;
    wipers!.show(0);
    const rest = corners(wipers!);
    for (const share of steps) wipers!.show(share);
    wipers!.show(0);
    expect(corners(wipers!)).toEqual(rest);
  });

  it(open ? 'are all that keeps the rain away: there are no walls' : 'keep the driver, and nothing outside, behind the walls that rain does not get through', async () => {
    const { walls, panes, box } = await glass;
    expect(box).toHaveLength(8);
    if (open) return expect(walls).toEqual([]);
    const indoors = (p: THREE.Vector3) => walls.every(({ x, y, z, w }) => x * p.x + y * p.y + z * p.z < w);
    expect(indoors(eye)).toBe(true);
    for (const { side, middle, out, area } of panes) {
      if (area < 0.15) continue;
      expect(indoors(middle.clone().addScaledVector(out, -0.1)), `inside of ${side}`).toBe(true);
      expect(indoors(middle.clone().addScaledVector(out, 0.25)), `outside of ${side}`).toBe(false);
    }
  });
});

describe('wipers that somebody has made in Blender', () => {
  /** A cabin behind a flat windshield, 1.4 m wide and 0.8 m high, and one wiper that lies along its foot. `side` 1 has its axle on the left, -1 on the right. */
  const make = (side: 1 | -1, change: (wiper: THREE.Object3D) => void = () => {}) => {
    const model = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshStandardMaterial({ name: 'windows', transparent: true, opacity: 0.4 }));
    glass.position.set(0, 1.2, 0.6);
    glass.rotation.x = -0.9; // leans back
    const cabin = new THREE.Group();
    cabin.name = 'cabin';
    cabin.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 1.2).translate(0, 0.9, 0), new THREE.MeshStandardMaterial({ name: 'interior' })));
    const wiper = new THREE.Group();
    wiper.name = 'wiper_mine';
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.012, 0.012).translate(-side * 0.32, 0, 0.007), new THREE.MeshStandardMaterial({ name: 'rubber' }));
    wiper.add(blade);
    wiper.position.copy(glass.position).add(new THREE.Vector3(side * 0.5, -0.37, 0).applyEuler(glass.rotation));
    wiper.rotation.copy(glass.rotation);
    change(wiper);
    model.add(glass, cabin, wiper);
    return CabGlass.of(model, cabin, new THREE.Vector3(0.3, 1.3, -0.2), WIPERS.car)!.wipers;
  };

  it.each([1, -1] as const)('wipe upwards, whichever side their axle is on (%i)', (side) => {
    const wipers = make(side)!;
    const { near, far } = wipers.blades[0]!.now;
    const rest = [near.clone(), far.clone()];
    expect(far.x * side).toBeLessThan(-0.05); // the tip lies on the other side of the middle
    wipers.show(1);
    expect(far.y).toBeGreaterThan(rest[1]!.y + 0.35);
    expect(near.y).toBeGreaterThan(rest[0]!.y);
    expect(Math.abs(far.x)).toBeLessThan(0.7);
  });

  it('may have been turned and stretched before they were exported', () => {
    const [plain, odd] = [make(1)!, make(1, (wiper) => {
      const [blade] = wiper.children as THREE.Mesh[];
      blade!.geometry.rotateZ(0.7).scale(0.5, 0.5, 0.5); // applied to the mesh, and taken back by the object
      blade!.scale.setScalar(2);
      blade!.rotation.z = -0.7;
    })!];
    for (const share of [0, 0.5, 1]) {
      plain.show(share);
      odd.show(share);
      expect(odd.blades[0]!.now.far.distanceTo(plain.blades[0]!.now.far)).toBeLessThan(0.01);
    }
  });

  it('do not wipe where there is no glass', () => {
    const wipers = make(1, (wiper) => wiper.position.add(new THREE.Vector3(0.15, 0, 0)))!; // close to the pillar
    wipers.show(1);
    const { far } = wipers.blades[0]!.now;
    expect(far.x).toBeLessThan(0.7);
    expect(far.y).toBeLessThan(0.4);
  });
});

describe('a vehicle without wipers', () => {
  it('has windows all the same', async () => {
    const model = await readModel('sedan');
    for (const name of ['wiper_left', 'wiper_right']) model.getObjectByName(name)?.removeFromParent();
    const glass = CabGlass.of(model, model.getObjectByName('cabin')!, new THREE.Vector3(...PHYSICS.sedan.views.driver as [number, number, number]), WIPERS.car)!;
    expect(glass.wipers).toBeNull();
    expect(glass.panes.map(({ side }) => side).sort()).toEqual(['back', 'front', 'left', 'right']);
  });
});

/** Whether a place is inside of four corners in a row. */
function inside(p: { x: number; y: number }, quad: THREE.Vector2[]): boolean {
  const sides = quad.map((a, k) => {
    const b = quad[(k + 1) % 4]!;
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  });
  return sides.every((s) => s >= -1e-9) || sides.every((s) => s <= 1e-9);
}

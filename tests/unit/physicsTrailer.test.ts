/** Leaving the trailer on the real road and getting it back, the way a player does it: with keys. */
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { clamp } from '../../src/core/math';
import { ORIGIN_STEP } from '../../src/core/origin';
import type { DriveInput } from '../../src/input/Input';
import { Truck } from '../../src/vehicles/Truck';
import type { LoadName } from '../../src/vehicles/truckSpec';
import { repeat } from './helpers';
import { idle, LANE, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';

const FRAME = 1 / 60;
const said: string[] = [];
const apart = new THREE.Vector3();
let rigs: Record<LoadName, Rig>;
beforeAll(async () => {
  const section = (await TestSection.read()).loadAll();
  const make = (load: LoadName) => Rig.create(section, (physics, ctx) => {
    const say = (text: string) => { said.push(text); };
    return new Truck(physics, { ...ctx, say }, load, { tractor: new THREE.Group(), trailer: new THREE.Group() });
  });
  rigs = { empty: await make('empty'), full: await make('full') };
}, SETUP_MS);

const hold = (rig: Rig, seconds: number, keys: Partial<DriveInput> = {}) => rig.run(seconds, { ...idle(), ...keys });
/** Where the kingpin is, seen from the plate, metres: x to the left, z ahead. */
const kingpin = (truck: Truck) => truck.hitch.apart(apart);

/** Stops the truck there, lets the trailer go and pulls ahead by about `far` metres, ending up `aside` metres to the right. */
function leave(rig: Rig, s: number, far: number, aside: number): Truck {
  const truck = rig.car as Truck;
  rig.put(s, LANE);
  hold(rig, 1);
  said.length = 0;
  truck.command('trailer');
  hold(rig, 4);
  expect(truck.dash.truck.trailer).toBe('off');
  const input = idle();
  for (let t = 0; t < 40 && -kingpin(truck).z < far; t += FRAME) {
    // over to one side, and straight again
    const turned = truck.hitch.angle;
    const over = apart.x * Math.cos(turned) - apart.z * Math.sin(turned);
    const want = clamp(1.5 * (clamp((aside - over) / 4, -0.35, 0.35) - turned), -0.5, 0.5) + truck.steering.angle;
    input.steer = Math.abs(want) < 0.05 ? 0 : Math.sign(want);
    input.throttle = truck.speed < 2.2 ? 1 : 0;
    rig.frame(FRAME, input);
  }
  hold(rig, 2.5, { brake: 1 });
  hold(rig, 0.4);
  return truck;
}

/** Lets the trailer go on the flat land below the lighthouse, where there is room all round. */
function leaveInField(rig: Rig): Truck {
  const truck = rig.car as Truck;
  const { x, z } = rig.road.offset(21700, 600);
  rig.putAt(x, rig.ctx.ground.terrain(x, z)!.height, z, rig.road.at(21700).heading);
  hold(rig, 1);
  truck.command('trailer');
  hold(rig, 4);
  expect(truck.dash.truck.trailer).toBe('off');
  return truck;
}

/** Backs up with S held and taps on A and D: decides ten times a second, acts 0.15 s later, and turns towards the kingpin. */
function backUp(rig: Rig, truck: Truck): { locked: boolean; seconds: number; taps: number } {
  const input = { ...idle(), brake: 1 };
  const late: number[] = new Array(9).fill(0);
  let key = 0;
  let taps = 0;
  for (let k = 0; k < 90 * 60; k++) {
    const { x, z } = kingpin(truck);
    if (truck.dash.truck.trailer !== 'off') return { locked: true, seconds: k / 60, taps };
    if (z > 0.6) break;
    if (k % 6 === 0) {
      const far = Math.max(-z, 1.2);
      const off = (2 * Math.atan2(x, far) * 5.9) / far - truck.steering.angle;
      key = Math.abs(off) < 0.05 ? 0 : -Math.sign(off);
    }
    late.push(key);
    const now = late.shift()!;
    if (now && now !== input.steer) taps++;
    input.steer = now;
    rig.frame(FRAME, input);
  }
  return { locked: false, seconds: NaN, taps };
}

it('is left standing and picked up again with keys: on the level, on hills, in a bend and from the side', () => {
  const lines: string[] = [];
  for (const [what, load, s, far, aside] of [
    // places with room beside the lane: no guardrail to scrape along
    ['on the level', 'empty', 4980, 12, 0], ['on the level, from the side', 'full', 2245, 20, 1.2], ['uphill 6%', 'full', 14405, 16, 0.5],
    ['downhill 6%', 'empty', 18255, 16, -0.5], ['in a bend', 'full', 12960, 14, 0.4],
  ] as const) {
    const rig = rigs[load];
    const truck = leave(rig, s, far, aside);
    const stood = { ...truck.trailer.rigid.translation() };
    const from = kingpin(truck).clone();
    const { locked, seconds, taps } = backUp(rig, truck);
    lines.push(`${what}, ${load}: ${(-from.z).toFixed(0)} m back and ${Math.abs(from.x).toFixed(1)} m aside, ${locked ? `coupled after ${seconds.toFixed(0)} s and ${taps} taps` : 'missed'}`);
    expect(locked, what).toBe(true);
    const now = truck.trailer.rigid.translation();
    expect(Math.hypot(now.x - stood.x, now.y - stood.y, now.z - stood.z), `${what}: pushed`).toBeLessThan(0.1);
    hold(rig, 4.5);
    expect(truck.dash.truck.trailer).toBe('on');
    expect(said.at(-1)).toContain('Coupled');
    const s0 = rig.road.locate(rig.x, rig.z, 100)!.s;
    hold(rig, 10, { throttle: 1 });
    expect(rig.road.locate(rig.x, rig.z, 100)!.s - s0, `${what}: drives on`).toBeGreaterThan(15);
    expect(kingpin(truck).length()).toBeLessThan(0.002);
  }
  report(lines.join('\n'));
}, LONG_MS);

it('can be leaned upon: whoever misses the kingpin or drives into its side throws nothing about', () => {
  const lines: string[] = [];
  for (const [what, load, keys] of [
    ['S, a metre beside the kingpin', 'empty', { brake: 1 }], ['S, a metre beside the kingpin', 'full', { brake: 1 }],
    ['W, against its side', 'empty', { throttle: 1 }], ['W, against its side', 'full', { throttle: 1 }],
  ] as const) {
    const rig = rigs[load];
    const aside = 'throttle' in keys;
    const truck = aside ? leaveInField(rig) : leave(rig, 4980, 9, 0);
    const [tractor, trailer] = truck.bodies.map((b) => b.rigid) as [Truck['bodies'][0]['rigid'], Truck['bodies'][0]['rigid']];
    const turn = new THREE.Quaternion().copy(trailer.rotation() as THREE.Quaternion);
    const left = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
    if (!aside) {
      const at = tractor.translation();
      tractor.setTranslation({ x: at.x + left.x, y: at.y + left.y, z: at.z + left.z }, true);
    } else {
      // at a right angle to it, its bumper three metres from the middle of the van
      const at = left.multiplyScalar(8.2).add(trailer.translation() as THREE.Vector3);
      const ground = rig.ctx.ground.height(rig.physics.toMapX(at.x), rig.physics.toMapZ(at.z), at.y);
      tractor.setTranslation({ x: at.x, y: ground + truck.bodies[0]!.restHeight + 0.05, z: at.z }, true);
      tractor.setRotation(turn.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)), true);
    }
    hold(rig, 0.6);
    const stood = truck.bodies.map(({ rigid }) => ({ y: rigid.translation().y, up: new THREE.Vector3(0, 1, 0).applyQuaternion(rigid.rotation() as THREE.Quaternion) }));
    let [high, low, lean] = [0, 0, 0];
    for (let k = 0; k < 18 * 60; k++) {
      rig.frame(FRAME, { ...idle(), ...keys });
      truck.bodies.forEach(({ rigid }, i) => {
        const now = rigid.translation().y - stood[i]!.y;
        [high, low] = [Math.max(high, now), Math.min(low, now)];
        lean = Math.max(lean, new THREE.Vector3(0, 1, 0).applyQuaternion(rigid.rotation() as THREE.Quaternion).angleTo(stood[i]!.up));
      });
    }
    lines.push(`${what}, ${load}: up ${high.toFixed(2)} m, down ${(-low).toFixed(2)} m, leans ${((lean * 180) / Math.PI).toFixed(1)} degrees`);
    expect(truck.dash.truck.trailer, what).toBe('off');
    expect(high, `${what}, ${load}: thrown up, metres`).toBeLessThan(0.3);
    expect(-low, `${what}, ${load}: pressed into the road, metres`).toBeLessThan(0.3);
    expect(lean, `${what}, ${load}`).toBeLessThan(0.12);
    if (!aside) expect(truck.hint).toContain('You missed the kingpin');
  }
  report(lines.join('\n'));
}, LONG_MS);

it('is coupled again when S is pressed straight after letting it go', () => {
  const rig = rigs.empty;
  const truck = rig.car as Truck;
  rig.put(4980, LANE);
  hold(rig, 1);
  truck.command('trailer');
  hold(rig, 4);
  expect(truck.dash.truck.trailer).toBe('off');
  hold(rig, 1.5);
  expect(truck.dash.truck.trailer, 'not by itself').toBe('off');
  hold(rig, 1, { brake: 1 });
  expect(truck.dash.truck.trailer).toBe('busy');
  hold(rig, 4.5);
  expect(truck.dash.truck.trailer).toBe('on');
  expect(said.at(-1)).toContain('Coupled');
  const at = new THREE.Vector3(rig.x, 0, rig.z);
  hold(rig, 10);
  expect(at.distanceTo(new THREE.Vector3(rig.x, 0, rig.z)), 'and then it stands').toBeLessThan(0.05);
}, LONG_MS);

it('stays off when S is pressed while its legs go down', () => {
  const rig = rigs.empty;
  const truck = rig.car as Truck;
  rig.put(4980, LANE);
  hold(rig, 1);
  truck.command('trailer');
  hold(rig, 1);
  hold(rig, 0.5, { brake: 1 });
  hold(rig, 6);
  expect(truck.dash).toMatchObject({ selector: 'P', truck: { trailer: 'off' } });
}, LONG_MS);

it('stays off when G is pressed right after backing it into its place', () => {
  for (const rig of Object.values(rigs)) {
    const truck = rig.car as Truck;
    rig.put(4980, LANE);
    hold(rig, 0.5);
    hold(rig, 5, { brake: 1 });
    expect(truck.speed).toBeLessThan(-1);
    hold(rig, 0.9, { throttle: 1 });
    for (let k = 0; k < 60 && truck.dash.truck.trailer === 'on'; k++) {
      hold(rig, 0.05);
      truck.command('trailer');
    }
    expect(truck.dash.truck.trailer).toBe('busy');
    hold(rig, 8);
    expect(truck.dash).toMatchObject({ selector: 'P', truck: { trailer: 'off' } });
    expect(said.at(-1)).toContain('Uncoupled');
  }
}, LONG_MS);

it('waits where it was left while the tractor drives far away, turns round and comes back', () => {
  const rig = rigs.full;
  const { road } = rig;
  const s = 4900;
  const truck = leave(rig, s, 8, 0);
  const where = () => {
    const at = truck.trailer.rigid.translation();
    return new THREE.Vector3(rig.physics.toMapX(at.x), at.y, rig.physics.toMapZ(at.z));
  };
  const stood = where();
  const input = idle();
  rig.autopilot.direction = 1;
  const along = () => road.locate(rig.x, rig.z, 100)!.s;
  repeat(() => rig.autodrive(FRAME, input), () => along() >= s + 500, 10000);
  expect(truck.trailer.rigid.isEnabled(), 'frozen').toBe(false);
  // the zero point of the physics moves along with the tractor, and everything that is awake with it
  const stays = truck.trailer.rigid.translation().y;
  const [ox, oz] = [rig.origin.x, rig.origin.z];
  for (let k = 1; k <= 20; k++) {
    rig.origin.focus(ox + ORIGIN_STEP * (k % 2), oz + ORIGIN_STEP * (k % 3), true);
    rig.physics.step();
  }
  rig.origin.focus(ox, oz, true);
  rig.physics.step();
  expect(truck.trailer.rigid.isEnabled(), 'still frozen').toBe(false);
  expect(truck.trailer.rigid.translation().y).toBe(stays);
  // as if it had turned round in a wide place
  const p = road.offset(along(), -LANE);
  const { rigid } = truck.bodies[0]!;
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -road.at(along()).heading);
  rigid.setTranslation({ x: rig.physics.toLocalX(p.x), y: p.y + 0.95, z: rig.physics.toLocalZ(p.z) }, true);
  rigid.setRotation(turn, true);
  rigid.setLinvel({ x: 0, y: 0, z: 0 }, true);
  rigid.setAngvel({ x: 0, y: 0, z: 0 }, true);
  rig.autopilot.direction = -1;
  for (let k = 0; k < 60 * 120 && along() > s - 40; k++) rig.autodrive(FRAME, input);
  expect(along(), 'came past it').toBeLessThan(s - 30);
  expect(truck.upset).toBe(false);
  expect(truck.trailer.rigid.isEnabled(), 'back to life').toBe(true);
  expect(where().distanceTo(stood)).toBeLessThan(0.05);
  expect(truck.dash.truck.trailer).toBe('off');

  // R, N, B and the map always bring the whole rig
  rig.put(8000, LANE);
  hold(rig, 2);
  expect(truck.dash.truck.trailer).toBe('on');
  expect(truck.trailer.rigid.isEnabled()).toBe(true);
  expect(kingpin(truck).length()).toBeLessThan(0.002);
  expect(where().distanceTo(stood)).toBeGreaterThan(2000);
}, LONG_MS);

/**
 * Somebody who drives along the real road with keys, with the stick of a gamepad or with a steering wheel, about as well as a person does: looks at the
 * middle of the lane 0.7 s ahead, needs 0.2 s until the hand moves, moves it at a human pace and not without trembling. What the hand does goes
 * the whole way through Input to the vehicle. No real thumbs were measured for this: it is for comparing one way of steering with another.
 */
import * as THREE from 'three';
import { PHYSICS } from '../../src/config/physics';
import { clamp, random, wrapAngle } from '../../src/core/math';
import { steeringOf, wheelOf } from '../../src/input/feel';
import type { Steering } from '../../src/vehicles/parts/Steering';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { planSpeeds } from '../../src/vehicles/speedPlan';
import { FakePad, FakeWheel } from './pretendedPads';
import { Page } from './pretendedPage';
import { LANE, type Rig, type TestSection } from './physicsRig';

export type Hands = 'keys' | 'stick' | 'wheel';

/** How good the person is. Seconds, and shares of the way of a stick; for a wheel degrees. */
export const PERSON = {
  sees: 0.7, reacts: 0.2,
  /** The thumb: follows with this delay, no faster than so many times its way a second, looks whether it is right so often, and trembles by this much. */
  thumb: { lag: 0.05, fastest: 6, looks: 0.1, notices: 0.012, trembles: 0.02 },
  arms: { lag: 0.08, fastest: 500, looks: 0.05, notices: 0.4, trembles: 0.4 },
  /** Fingers: how often they decide, and how far the steering has to be off, as a share of full steering, before a key is pressed and let go. */
  fingers: { looks: 0.08, press: 0.09, release: 0.03 },
  /** Trembling comes and goes about so many times a second. */
  shakes: 2.5,
};
export type Person = typeof PERSON;

export interface Drive {
  metres: number; mph: number;
  /** Off the middle of the lane, metres: root of the mean square, and at most, and where. */
  rms: number; worst: number; at: number;
  /** Share of the time with a wheel over a line. */
  over: number;
  /** What the hand does in a minute: how often the stick goes all the way, added up, or how many keys are pressed; and how often it changes its direction. */
  busy: number; turns: number;
  /** How unquietly the vehicle pulls to the side, g/s, and most of it, g. */
  rough: number; pull: number;
  /** Furthest that the steering wheel of the vehicle was turned, degrees. */
  turned: number;
  upset: boolean;
}

interface Seen { x: number; z: number; way: number; speed: number; s: number }

/** A hand that goes back by less than this only trembles, as a share of the way. */
const BACK = { stick: 0.06, wheel: 0.006 };

/** Drives from `from` to `to` along the route, faster than auto-drive would. `manner` changes how fast. */
export function drive(rig: Rig, section: TestSection, hands: Hands, { from, to, top, pull, person = PERSON, seed = 1, width }: { from: number; to: number; top: number; pull: number; person?: Person; seed?: number; width: number }): Drive {
  const car = rig.car as Vehicle & { steering: Steering; chassis: { cornering: number } };
  const pad = new FakePad(0, { rests: [0.03, -0.04], trembles: 0.004 });
  const wheel = new FakeWheel({ id: 'G29 (Vendor: 046d Product: c24f)', hat: [9, 1.2857142686843872] });
  const page = new Page(hands === 'stick' ? [pad] : hands === 'wheel' ? [wheel] : []);
  page.input.fit(car);
  const { controls } = page;
  const { steering: numbers } = PHYSICS[car.dash.truck ? 'truck' : 'sedan'];
  const manner = { ...car.handling.manner, cornering: pull, withBank: pull * 1.4 };
  const speeds = planSpeeds(section.road, 1, manner);
  const rnd = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const start = section.road.at(from);
  section.stream(start.x, start.z);
  rig.put(from, LANE, 0, Math.min(top, speeds[Math.round(from / section.road.spacing)]!));

  const seen: Seen[] = [];
  let [aim, hand, shake, next, key] = [0, 0, 0, 0, 0];
  const dt = 1 / 60;
  const r: Drive = { metres: 0, mph: 0, rms: 0, worst: 0, at: from, over: 0, busy: 0, turns: 0, rough: 0, pull: 0, turned: 0, upset: false };
  let [n, moved, turns, wayBefore, before, furthest] = [0, 0, 0, 0, 0, 0];
  let s = from;
  for (let k = 0, t = 0; t < 1500 && s < to; k++, t += dt) {
    if (k % 20 === 0) section.stream(rig.x, rig.z);
    const v = rig.body.linvel();
    seen.push({ x: rig.x, z: rig.z, way: Math.hypot(v.x, v.z) > 1 ? Math.atan2(v.x, -v.z) : rig.heading, speed: car.speed, s });
    const eye = seen.length > person.reacts * 60 ? seen.shift()! : seen[0]!;

    // the bend that leads from where one is to the middle of the lane a little further on
    const far = Math.max(4, (person.sees + person.reacts) * eye.speed);
    const goal = section.road.offset(Math.min(eye.s + far, section.road.length), LANE - Math.sign(section.road.at(eye.s).curvature) * car.handling.wide(section.road.at(eye.s).curvature));
    const [dx, dz] = [goal.x - eye.x, goal.z - eye.z];
    const curvature = (2 * Math.sin(wrapAngle(Math.atan2(dx, -dz) - eye.way))) / Math.hypot(dx, dz);
    const bank = PHYSICS.world.gravity * section.road.value('slope_r', eye.s);
    const lock = car.handling.steerFor(curvature, eye.speed ** 2 * curvature + bank);
    const share = clamp((lock * numbers.maxAngle) / car.steering.full(eye.speed), -1, 1);

    // what the hand does for that
    shake += -shake * 2 * Math.PI * person.shakes * dt + Math.sqrt(4 * Math.PI * person.shakes * dt) * gauss();
    const follow = (m: Person['thumb'], wanted: number) => {
      if (t >= next) { next = t + m.looks; if (Math.abs(wanted - aim) > m.notices) aim = wanted; }
      hand += clamp((aim - hand) * (1 - Math.exp(-dt / m.lag)), -m.fastest * dt, m.fastest * dt);
      return hand + shake * m.trembles;
    };
    if (hands === 'stick') {
      const dials = [controls.dial('stickDeadZone'), controls.dial('stickSteering')] as const;
      const place = Math.abs(share) < 0.01 ? 0 : Math.sign(share) * inverse((w) => steeringOf(w, ...dials), Math.abs(share));
      pad.x = follow(person.thumb, place) * (place === 0 && Math.abs(hand) < 0.02 ? 0.3 : 1); // let go, it does not tremble with the hand
    } else if (hands === 'wheel') {
      const place = Math.sign(lock) * inverse((w) => wheelOf(w, (450 * Math.PI) / 180, car.steeringLock, controls.dial('wheelSteering')), Math.abs(lock)) * 450;
      wheel.angle = follow(person.arms, place);
    } else if (t >= next) {
      next = t + person.fingers.looks;
      const gap = share - car.steering.hands;
      const wanted = key !== 0 && gap * key > person.fingers.release ? key : Math.abs(gap) > person.fingers.press && share * gap > 0 ? Math.sign(gap) : Math.abs(gap) > 0.3 ? Math.sign(gap) : 0;
      if (wanted !== key) {
        if (key) page.key(key < 0 ? 'KeyA' : 'KeyD', false);
        if (wanted) { page.key(wanted < 0 ? 'KeyA' : 'KeyD', true); moved++; }
        if (wanted && wanted === -wayBefore) turns++;
        if (wanted) wayBefore = wanted;
        key = wanted;
      }
    }
    const place = hands === 'stick' ? pad.x : wheel.angle / 450;
    if (hands !== 'keys') {
      moved += Math.abs(place - before);
      before = place;
      if ((place - furthest) * wayBefore > 0) furthest = place;
      else if (Math.abs(place - furthest) > BACK[hands]) { turns++; wayBefore = Math.sign(place - furthest); furthest = place; }
    }

    const input = page.frame(dt);
    const wish = Math.min(top, speeds[Math.round(s / section.road.spacing)]!, speeds[Math.min(speeds.length - 1, Math.round((s + car.speed) / section.road.spacing))]!) - car.speed;
    const grade = section.road.at(s).grade;
    Object.assign(input, { pedals: 'real', throttle: clamp(0.12 + 5 * Math.max(0, grade) + 0.25 * wish, 0, 1), brake: clamp(-0.4 - wish, 0, 2) * 0.35, retarder: car.dash.truck && wish < 0 ? clamp(-wish, 0, 1) : 0 });
    const g = car.chassis.cornering;
    rig.frame(dt, input);
    const at = section.road.locate(rig.x, rig.z, 100);
    if (!at) { r.upset = true; break; }
    s = at.s;
    r.upset ||= car.upset;
    if (r.upset) break;
    if (t < 4) continue;
    const here = section.road.at(s);
    const off = Math.abs(at.d - LANE + Math.sign(here.curvature) * car.handling.wide(here.curvature));
    n++;
    r.rms += off ** 2;
    if (off > r.worst) [r.worst, r.at] = [off, s];
    if (Math.abs(at.d - LANE) + width / 2 > 1.8) r.over++;
    r.rough += (((car.chassis.cornering - g) / PHYSICS.world.gravity) * 60) ** 2;
    r.pull = Math.max(r.pull, Math.abs(car.chassis.cornering) / PHYSICS.world.gravity);
    r.turned = Math.max(r.turned, Math.abs(car.steeringWheel) * (180 / Math.PI));
    r.mph += car.speed * 2.23694;
  }
  const seconds = n / 60;
  return { ...r, metres: s - from, mph: r.mph / n, rms: Math.sqrt(r.rms / n), over: r.over / n, busy: (moved / seconds) * 60, turns: (turns / seconds) * 60, rough: Math.sqrt(r.rough / n) };
}

/** Where a way has to be, 0 to 1, for `f` of it to be this much. */
function inverse(f: (way: number) => number, wanted: number): number {
  let [low, high] = [0, 1];
  for (let k = 0; k < 24; k++) { const mid = (low + high) / 2; if (f(mid) < wanted) low = mid; else high = mid; }
  return (low + high) / 2;
}

export const describeDrive = (name: string, r: Drive): string => `${name.padEnd(28)} ${(r.metres / 1609).toFixed(1)} mi at ${r.mph.toFixed(0)} mph: off the middle ${(r.rms * 100).toFixed(0).padStart(3)} cm rms, ${(r.worst * 100).toFixed(0).padStart(3)} cm at most (s ${r.at.toFixed(0)}), `
  + `over a line ${(r.over * 100).toFixed(1).padStart(4)}%; hand ${r.busy.toFixed(0).padStart(3)}/min, ${r.turns.toFixed(0).padStart(3)} turns/min; rough ${r.rough.toFixed(2)} g/s, most ${r.pull.toFixed(2)} g${r.upset ? '  LOST IT' : ''}`;

export const plainModels = () => ({ tractor: new THREE.Group(), trailer: new THREE.Group() });

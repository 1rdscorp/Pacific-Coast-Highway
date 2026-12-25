/** What rails and railings do to a car with the size of the one that came with the game. A much smaller one would get through at the highest speeds here. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { addRail, allRails, parallelRail, railDistance, type Rail } from '../../src/physics/solidGround';
import { idle, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

const { width, length } = PHYSICS.sedan.size;
const RIDE = PHYSICS.sedan.centerOfMassHeight;
let rig: Rig;
let rails: Rail[];
beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll());
  rails = allRails(rig.road, rig.section.features);
}, SETUP_MS);

/** Runs into a rail with nobody at the wheel and measures what happens while the car is alongside it. */
function crash(rail: Rail, mph: number, degrees: number, way: 1 | -1, further = 0) {
  const { road } = rig;
  const angle = (degrees * Math.PI) / 180;
  const speed = mph * MPH;
  const span = rail.s1 - rail.s0;
  const start = (way > 0 ? rail.s0 : rail.s1) + way * (Math.min(span * 0.3, 20) + further);
  const face = (s: number) => railDistance(rail, s);
  // start with the front corner a little way off the rail
  const d = Math.max(0, face(start) - ((width / 2) * Math.cos(angle) + (length / 2) * Math.sin(angle) + 0.35));
  rig.put(start, rail.side * d, (way > 0 ? 0 : Math.PI) + angle * rail.side * way, speed);
  const r = { through: -Infinity, kept: 1, lift: 0, touched: false, rolled: false };
  const input = idle();
  for (let k = 0; k < 90; k++) {
    rig.frame(1 / 60, input);
    const at = road.locate(rig.x, rig.z, 60);
    if (!at || at.s < rail.s0 + 1 || at.s > rail.s1 - 1) break;
    const p = road.at(at.s);
    const v = rig.body.linvel();
    const beyond = at.d * rail.side - face(at.s); // of the middle of the car
    r.through = Math.max(r.through, beyond);
    r.touched ||= beyond > -width / 2 - 0.15;
    r.kept = Math.min(r.kept, ((v.x * p.tx + v.z * p.tz) * way) / (speed * Math.cos(angle)));
    r.lift = Math.max(r.lift, Math.abs(rig.y - RIDE - road.height(at.s, at.d)));
    r.rolled ||= rig.car.upset;
  }
  return r;
}

describe('guardrails and bridge railings', () => {
  it('stop the car everywhere on the route, at 25 to 60 mph and 5 to 25 degrees, without catching it', () => {
    let touched = 0;
    let runs = 0;
    const worst = { through: -Infinity, kept: 1, lift: 0 };
    rails.forEach((rail, k) => {
      for (const [n, mph] of [25, 45, 60].entries()) {
        const degrees = [5, 15, 25][(n + k) % 3]!;
        const r = crash(rail, mph, degrees, (n + k) % 2 ? 1 : -1);
        const what = `${rail.side < 0 ? 'left' : 'right'} rail ${rail.s0}-${rail.s1} at ${mph} mph, ${degrees} degrees`;
        runs++;
        if (r.touched) touched++;
        expect(r.through, `${what}: went through`).toBeLessThan(-width / 2 + 0.3);
        expect(r.kept, `${what}: caught on it`).toBeGreaterThan(0.45);
        expect(r.lift, `${what}: thrown up`).toBeLessThan(0.6);
        expect(r.rolled, `${what}: rolled over`).toBe(false);
        worst.through = Math.max(worst.through, r.through);
        worst.kept = Math.min(worst.kept, r.kept);
        worst.lift = Math.max(worst.lift, r.lift);
      }
    });
    report(`${runs} crashes into ${rails.length} rails, ${touched} hit: side of the car at most ${(worst.through + width / 2).toFixed(2)} m past the face, `
      + `at least ${(worst.kept * 100).toFixed(0)}% of forward speed kept, at most ${worst.lift.toFixed(2)} m of hop`);
    expect(touched / runs).toBeGreaterThan(0.85);
  }, LONG_MS);

  it('hold when the nose hits hard and the tail swings round into them', () => {
    let runs = 0;
    for (const [k, rail] of rails.entries()) {
      if (rail.s1 - rail.s0 < 40) continue;
      for (const way of [1, -1] as const) {
        for (const mph of [60, 80]) {
          runs++;
          const r = crash(rail, mph, 25, way, (k * 37 + mph) % 10);
          expect(r.through, `rail ${rail.s0}-${rail.s1} at ${mph} mph, way ${way}: went through`).toBeLessThan(-width / 2 + 0.45);
        }
      }
    }
    expect(runs).toBeGreaterThan(200);
  }, LONG_MS);

  it('stop a car that meets their open end head-on, and let it pass beside them', () => {
    const { ground } = rig.ctx;
    const run = 9;
    let [stopped, passed] = [0, 0];
    for (const rail of rails) {
      const { line } = rail;
      for (const [end, next, open] of [[line[0]!, line[1]!, rail.open[0]], [line.at(-1)!, line.at(-2)!, rail.open[1]]] as const) {
        if (!open) continue;
        const far = Math.hypot(next.x - end.x, next.z - end.z);
        const [tx, tz] = [(next.x - end.x) / far, (next.z - end.z) / far]; // along the rail, away from its open end
        const toRoad = next === line[1] ? -rail.side : rail.side;
        const [rx, rz] = [-tz * toRoad, tx * toRoad];
        for (const [mph, aside] of [[30, 0], [60, 0], [60, 0.7], [60, -0.7], [45, 1.35]] as const) {
          const place = (ahead: number, w: number): [number, number] => [end.x + tx * (ahead - run) + rx * (aside + w), end.z + tz * (ahead - run) + rz * (aside + w)];
          const [x, z] = place(0, 0);
          const foot = ground.height(x, z);
          const climb = (end.y - foot) / run;
          // some rails begin in a bank, where no car can come from
          let bank = 0;
          for (let u = -3; u < run; u++) for (const w of [-1, 0, 1]) bank = Math.max(bank, ground.height(...place(u, w)) - foot - climb * Math.max(0, u));
          if (bank > 0.22) continue;
          rig.putAt(x, foot, z, Math.atan2(tx, -tz), mph * MPH);
          const level = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan(climb), Math.atan2(tx, tz), 0, 'YXZ'));
          rig.body.setRotation(level, true);
          rig.body.setTranslation({ x: rig.body.translation().x, y: foot + RIDE + 0.02, z: rig.body.translation().z }, true);
          rig.body.setLinvel({ x: tx * mph * MPH, y: climb * mph * MPH, z: tz * mph * MPH }, true);
          let [inside, last] = [-Infinity, 0];
          for (let k = 0; k < 70; k++) {
            rig.frame(1 / 60, idle());
            const [dx, dz] = [rig.x - end.x, rig.z - end.z];
            last = dx * tx + dz * tz + length / 2;
            if (Math.abs(dx * rx + dz * rz) < width / 2 - 0.03) inside = Math.max(inside, last);
          }
          const what = `end at ${end.s.toFixed(0)}, ${mph} mph, ${aside} m from its middle`;
          if (aside > 1) {
            passed++;
            expect(last, `${what}: gets past`).toBeGreaterThan(6);
          } else {
            stopped++;
            expect(inside, `${what}: gets inside`).toBeLessThan(1.4);
          }
        }
      }
    }
    report(`${stopped} runs at the open ends of rails stopped, ${passed} passed beside them`);
    expect(stopped).toBeGreaterThan(300);
    expect(passed).toBeGreaterThan(80);
  }, LONG_MS);

  it('keep the wheels on the deck while the car is steered hard into the railing of a bridge', () => {
    const { road, section } = rig;
    for (const b of section.features.bridges) {
      for (const side of [-1, 1] as const) {
        const way = side; // keep right, so the railing is on the passenger's side
        rig.put(way > 0 ? b.s0 + 8 : b.s1 - 8, side * 2.2, way > 0 ? 0 : Math.PI, 12);
        const input = { ...idle(), steer: 0.6, throttle: 0.4 };
        let height = 0;
        let seconds = 0;
        let ticks = 0;
        let hanging = 0;
        rig.onTick = () => {
          ticks++;
          if (rig.car.wheelsDown < 4) hanging++;
        };
        for (; seconds < 8; seconds += 1 / 60) {
          rig.frame(1 / 60, input);
          const at = road.locate(rig.x, rig.z)!;
          if (way > 0 ? at.s > b.s1 - 8 : at.s < b.s0 + 8) break;
          height = Math.max(height, Math.abs(rig.y - RIDE - road.height(at.s, at.d)));
        }
        rig.onTick = null;
        expect(seconds, `${b.name}: gets along`).toBeGreaterThan(1);
        expect(height, b.name).toBeLessThan(0.06);
        expect(hanging / ticks, `${b.name}: a wheel over the edge`).toBeLessThan(0.01);
      }
    }
  });

  it('are solid from the road side only, so nobody gets stuck behind one', () => {
    const { road, physics } = rig;
    // a trial rail down the middle of a wide, flat pullout
    const trial = parallelRail(road, 1, 10140, 10220, -8, PHYSICS.scenery.guardrailHeight);
    const middle = 10180;
    const face = railDistance(trial, middle);
    const input = { ...idle(), throttle: 0.5 };
    rig.put(middle, face - 5, Math.PI / 3, 5);
    const body = addRail(physics, trial);
    physics.step();
    rig.run(3, input);
    expect(road.locate(rig.x, rig.z)!.d, 'from the road').toBeLessThan(face);
    rig.put(middle, face + 4, -Math.PI / 3, 5);
    rig.run(3, input);
    expect(road.locate(rig.x, rig.z)!.d, 'from behind').toBeLessThan(face - 3);
    physics.removeAtNextStep(body);
  });
});

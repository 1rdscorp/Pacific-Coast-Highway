import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { repeat } from './helpers';
import { idle, LANE, LONG_MS, report, Rig, SETUP_MS, TestSection } from './physicsRig';

const RIDE = PHYSICS.sedan.centerOfMassHeight;
let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

describe('bridges', () => {
  it('every deck carries the car, parked and driving, in both lanes', () => {
    const { road, section } = rig;
    expect(section.features.bridges.length).toBe(5);
    for (const b of section.features.bridges) {
      for (const way of [1, -1] as const) {
        const middle = (b.s0 + b.s1) / 2;
        rig.put(middle, LANE * way, way > 0 ? 0 : Math.PI);
        rig.run(2, idle());
        expect(Math.abs(rig.y - RIDE - road.height(middle, LANE * way)), `${b.name}, parked`).toBeLessThan(0.03);

        rig.put(way > 0 ? b.s0 - 40 : b.s1 + 40, LANE * way, way > 0 ? 0 : Math.PI, 18);
        rig.autopilot.direction = way;
        const input = idle();
        let height = 0;
        let jolt = 0;
        let climb = 0;
        let ticks = 0;
        rig.onTick = () => {
          const v = rig.body.linvel().y;
          if (++ticks > 30) jolt = Math.max(jolt, (Math.abs(v - climb) * PHYSICS.world.ticksPerSecond) / PHYSICS.world.gravity);
          climb = v;
          expect(rig.car.wheelsDown).toBe(4);
        };
        repeat(() => {
          rig.autodrive(1 / 60, input);
          const at = road.locate(rig.x, rig.z)!;
          height = Math.max(height, Math.abs(rig.y - RIDE - road.height(at.s, at.d)));
        }, () => {
          const { s } = road.locate(rig.x, rig.z)!;
          return way > 0 ? s > b.s1 + 30 : s < b.s0 - 30;
        }, 10000);
        rig.onTick = null;
        expect(height, `${b.name}, driving`).toBeLessThan(0.05);
        expect(jolt, `${b.name}, joints at the ends`).toBeLessThan(0.3);
      }
    }
  }, LONG_MS);

  it('no ground sticks up through a deck, right up to the railings', () => {
    const { road, section } = rig;
    for (const b of section.features.bridges) {
      for (const end of [b.s0, b.s1]) {
        rig.put(end, 0);
        for (let s = b.s0 + 0.31; s < b.s1; s += 0.77) {
          if (Math.abs(s - end) > 25) continue;
          for (let d = -3.6; d <= 3.6; d += 0.4) {
            const p = road.offset(s, d);
            const top = rig.solidHeight(p.x, p.z, p.y + 3)!;
            expect(Math.abs(top - p.y), `${b.name} at s ${s.toFixed(1)}, d ${d.toFixed(1)}`).toBeLessThan(0.02);
          }
        }
      }
    }
  });

  it('the canyon below is ground you can stand on', () => {
    const { road, section, ctx } = rig;
    for (const b of section.features.bridges) {
      // the flattest spot well below the deck, on or beside its line
      let best = { slope: Infinity, x: 0, z: 0, y: 0, drop: 0, heading: 0 };
      for (let s = b.s0; s <= b.s1; s += 4) {
        for (const d of [0, 15, 30]) {
          const p = road.offset(s, d);
          const g = ctx.ground.terrain(p.x, p.z)!;
          const drop = road.at(s).y - g.height;
          const slope = Math.hypot(g.gx, g.gz);
          if (drop > 4 && g.height > 0.5 && slope < best.slope) best = { slope, x: p.x, z: p.z, y: g.height, drop, heading: road.at(s).heading };
        }
      }
      expect(best.slope, `${b.name}: somewhere to stand`).toBeLessThan(0.6);
      rig.putAt(best.x, best.y, best.z, best.heading);
      rig.run(1.5, idle());
      const ground = ctx.ground.terrain(rig.x, rig.z)!.height;
      report(`${b.name}: stood on the ground ${best.drop.toFixed(0)} m below the deck`);
      expect(rig.car.wheelsDown, b.name).toBeGreaterThanOrEqual(3);
      expect(Math.abs(rig.y - RIDE - ground), b.name).toBeLessThan(0.45);
    }
  });
});

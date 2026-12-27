/** Whoever runs into something that stands fast is hardly thrown back: car, tractor alone, empty and loaded truck, at a wall, at a tree and at the open end of a guardrail. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { allRails } from '../../src/physics/solidGround';
import { TreeColliders } from '../../src/physics/TreeColliders';
import { createSedan } from '../../src/vehicles/Sedan';
import { Truck } from '../../src/vehicles/Truck';
import { roadClosures } from '../../src/world/structures/RoadsideClosures';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

type Who = 'car' | 'empty' | 'full';

let section: TestSection;
beforeAll(async () => { section = (await TestSection.read()).loadAll(); }, SETUP_MS);

const create = (who: Who): Promise<Rig> => Rig.create(section, who === 'car' ? createSedan : (physics, ctx) => (
  new Truck(physics, ctx, who, { tractor: new THREE.Group(), trailer: new THREE.Group() })));

/** Drives on for some seconds with the foot off the pedals. Tells how fast the driver is thrown back at most, mph, how far, metres, and how much slower than at the start he was at least, mph. */
function thrown(rig: Rig, seconds = 4): { speed: number; far: number; lost: number } {
  const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.car.object.quaternion);
  const [x, z] = [rig.x, rig.z];
  const along = (): number => { const v = rig.body.linvel(); return (v.x * ahead.x + v.z * ahead.z) / MPH; };
  const start = along();
  let [slowest, furthest, far] = [start, 0, 0];
  rig.onTick = () => { slowest = Math.min(slowest, along()); };
  for (let k = 0; k < seconds * 60; k++) {
    rig.frame(1 / 60, idle());
    const at = (rig.x - x) * ahead.x + (rig.z - z) * ahead.z;
    furthest = Math.max(furthest, at);
    far = Math.max(far, furthest - at);
  }
  rig.onTick = null;
  return { speed: Math.max(0, -slowest), far, lost: start - slowest };
}

describe.each<Who>(['car', 'empty', 'full'])('%s', (who) => {
  it('stays where it hits a wall, a tree or the end of a guardrail', async () => {
    const rig = await create(who);
    const { road } = rig;
    const all: string[] = [];
    const check = (what: string, stops = true): void => {
      const { speed, far, lost } = thrown(rig);
      all.push(`${what}: ${speed.toFixed(0)} mph, ${far.toFixed(0)} m`);
      if (stops) expect(lost, what).toBeGreaterThan(9); // it has hit it
      expect(speed, what).toBeLessThan(7);
      expect(far, what).toBeLessThan(6);
    };
    const wall = roadClosures(road).at(-1)!.barrier;
    for (const mph of [10, 30, 40, 50, 60, 75]) for (const before of [14, 14.09]) {
      rig.put(wall - before, 0, 0, mph * MPH);
      check(`wall at ${mph} mph`);
    }
    for (const mph of [30, 45, 60]) for (const aside of [0, 0.4]) {
      const s = 3920;
      const [from, p] = [road.offset(s, LANE), road.offset(s + 14, LANE + aside)];
      const trees = new TreeColliders(rig.physics, () => [{ key: 'tree', x: p.x, y: p.y, z: p.z, radius: 0.3, height: 4 }]);
      rig.put(s, LANE);
      trees.update(rig.x, rig.z);
      rig.putAt(from.x, from.y, from.z, road.at(s).heading, mph * MPH, (m) => road.offset(s - m, LANE));
      check(`tree at ${mph} mph, ${aside} m off its middle`);
      trees.dispose();
    }
    // somebody may also drive on beside the rail
    const ends = allRails(road, section.features).filter((r) => r.open[0] && r.side > 0 && r.s0 > 60).filter((_, k) => k % 4 === 0);
    for (const { line: [end] } of ends) {
      rig.put(end!.s - 14, end!.d, 0, 50 * MPH);
      check(`end of the rail at ${end!.s.toFixed(0)} m`, false);
    }
    report(`${who}: ${all.join('; ')}`);
  }, LONG_MS);
});

it('so does the tractor alone', async () => {
  const rig = await create('full');
  const wall = roadClosures(rig.road).at(-1)!.barrier;
  rig.put(wall - 170, 0);
  rig.run(1, { ...idle(), brake: 1 });
  rig.car.command('trailer');
  rig.run(4, { ...idle(), brake: 1 });
  expect(rig.car.joined).toHaveLength(1);
  const input = idle();
  while (rig.road.nearest(rig.x, rig.z).s < wall - 8) {
    rig.plan(1 / 60, input); // auto-drive steers, and would stop before the wall
    rig.frame(1 / 60, Object.assign(input, { throttle: 1, brake: 0 }));
  }
  const mph = rig.car.speed / MPH;
  expect(mph).toBeGreaterThan(20);
  const { speed, far, lost } = thrown(rig);
  report(`tractor alone at ${mph.toFixed(0)} mph: ${speed.toFixed(0)} mph, ${far.toFixed(0)} m`);
  expect(lost).toBeGreaterThan(mph - 1);
  expect(speed).toBeLessThan(5);
  expect(far).toBeLessThan(4);
}, LONG_MS);

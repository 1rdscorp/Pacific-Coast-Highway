/** A vehicle that has got through the ground beside the road is back on top at once. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { catchFallen } from '../../src/physics/catchFallen';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
beforeAll(async () => { section = (await TestSection.read()).loadAll(); }, SETUP_MS);

/** How far the middle of a body is above the ground, metres. */
const over = ({ ctx: { ground }, physics }: Rig, body: Rig['body']): number => {
  const { x, y, z } = body.translation();
  return y - ground.height(physics.toMapX(x), physics.toMapZ(z), 1e4);
};

/** From now on the physics of this rig catches the vehicle as the game does. Counts how often it had to. */
function withNet(rig: Rig): { caught: number } {
  const count = { caught: 0 };
  const step = rig.physics.step.bind(rig.physics);
  rig.physics.step = () => {
    step();
    if (catchFallen(rig.car.joined, rig.physics, rig.ctx.ground)) count.caught++;
  };
  return count;
}

describe('through the ground', () => {
  it.each(['car', 'truck'])('%s: put under it by hand beside the road, it is on top one tick later, does not fall any more, and nothing is torn apart', async (who) => {
    const rig = await Rig.create(section, who === 'car' ? undefined : (physics, ctx) => new Truck(physics, ctx, 'full', { tractor: new THREE.Group(), trailer: new THREE.Group() }));
    rig.put(3600, 40);
    const bodies = rig.car.joined.map(({ rigid }) => rigid);
    for (const body of bodies) {
      const at = body.translation();
      body.setTranslation({ ...at, y: at.y - 5 }, true);
      body.setLinvel({ x: 3, y: -30, z: 0 }, true);
    }
    const count = withNet(rig);
    rig.physics.step();
    expect(count.caught).toBe(1);
    for (const body of bodies) expect(over(rig, body)).toBeGreaterThan(0.3);
    expect(bodies[0]!.linvel().y).toBeGreaterThan(-15); // it slides down a slope
    rig.run(3, { ...idle(), brake: 1 });
    expect(count.caught).toBe(1);
    for (const body of bodies) expect(over(rig, body)).toBeGreaterThan(0.2);
    if (rig.car instanceof Truck) expect(rig.car.hitch.apart(new THREE.Vector3()).length()).toBeLessThan(0.05);
  }, LONG_MS);

  it('on a trail as well, whose net is solid from above only: it is on top again, in a rut and on a side slope', async () => {
    const rig = await Rig.create(section);
    const count = withNet(rig);
    for (const byway of section.byways.filter(({ kind }) => kind === 'trail')) for (const share of [0.13, 0.48]) {
      const s = byway.length * share;
      const p = byway.at(s);
      rig.putAt(p.x, byway.height(s, 0), p.z, p.heading);
      count.caught = 0;
      const at = rig.body.translation();
      rig.body.setTranslation({ ...at, y: at.y - 2.5 }, true);
      rig.physics.step();
      expect(count.caught, `${byway.id} at ${s.toFixed(0)}`).toBe(1);
      expect(over(rig, rig.body)).toBeGreaterThan(0.3);
      rig.run(1.5, { ...idle(), brake: 1 });
      expect(over(rig, rig.body), `${byway.id} at ${s.toFixed(0)}`).toBeGreaterThan(0.15);
    }
  }, LONG_MS);

  it('nothing happens on the road, on a bridge, and under one', async () => {
    const rig = await Rig.create(section);
    const { road } = rig;
    const bridge = Array.from({ length: Math.floor(road.length) }, (_, s) => s).find((s) => road.isBridge(s) && road.isBridge(s + 30))! + 15;
    for (const [s, under] of [[3920, 0], [3920, 1], [bridge, 0], [bridge, 1], [bridge, 4]] as const) {
      rig.put(s, 1.8);
      const at = rig.body.translation();
      rig.body.setTranslation({ ...at, y: at.y - under }, true);
      expect(catchFallen(rig.car.joined, rig.physics, rig.ctx.ground), `${under} m under the road at ${s} m`).toBe(false);
    }
  }, LONG_MS);

  // places where a car without this gets through, up to 29 m deep
  it('a car that falls down a cliff stays on top', async () => {
    const rig = await Rig.create(section);
    const { road, ctx: { ground } } = rig;
    const count = withNet(rig);
    let deepest = Infinity;
    for (const [s, mph, turn] of [[17300, 110, 35], [17300, 90, 80], [19170, 90, 80], [19180, 110, 35], [15250, 100, 35], [6050, 75, 35]] as const) {
      const p = road.offset(s, road.edge(s, 1) + 3.5); // beyond the rail
      rig.putAt(p.x, Math.max(p.y, ground.height(p.x, p.z, p.y + 2)) + 0.6, p.z, road.at(s).heading + (turn * Math.PI) / 180, mph * MPH);
      for (let k = 0; k < 8 * 60 && rig.y > -1; k++) {
        rig.frame(1 / 60, { ...idle(), brake: 0.6 });
        if (Math.abs(road.nearest(rig.x, rig.z).d) > 12) deepest = Math.min(deepest, over(rig, rig.body));
      }
    }
    report(`put back on top ${count.caught} times in 6 falls, deepest ${deepest.toFixed(1)} m`);
    expect(deepest).toBeGreaterThan(-1);
  }, LONG_MS);
});

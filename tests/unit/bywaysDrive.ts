/** A driver who takes a vehicle along one of the smaller roads, and what the ride was like. */
import type { WorldContext } from '../../src/world/context';
import { PHYSICS } from '../../src/config/physics';
import { fordsOf } from '../../src/game/byways';
import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Autopilot } from '../../src/vehicles/Autopilot';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { createSedan } from '../../src/vehicles/Sedan';
import { idle, Rig, TestSection } from './physicsRig';

export async function driveByway(id: string, way: 1 | -1, make: (physics: PhysicsWorld, ctx: WorldContext) => Promise<Vehicle> | Vehicle = createSedan, { from = 0, to = Infinity } = {}) {
  const section = await TestSection.read();
  const byway = section.byways.find((b) => b.id === id)!;
  const [first, last] = [Math.max(9, from), Math.min(byway.length - 9, to)];
  const start = way > 0 ? first : last;
  const p = byway.at(start);
  section.stream(p.x, p.z);
  const rig = await Rig.create(section, make);
  rig.putAt(p.x, byway.height(start, 0), p.z, p.heading + (way > 0 ? 0 : Math.PI), 0, (m) => byway.offset(Math.min(Math.max(start - way * m, 0), byway.length), 0));
  const { handling } = rig.car;
  const trail = section.trails[id];
  const pilot = new Autopilot(byway, { ...handling, manner: { ...handling.manner, ...PHYSICS.byways.autopilot } }, [], trail && fordsOf(trail));
  pilot.begin(way);
  const r = { minutes: 0, aside: 0, asideAt: 0, height: 0, heightAt: 0, jolt: 0, joltAt: 0, wheels: rig.car.wheelsDown, over: 0, left: 0, arrived: false, mean: 0 };
  let [s, climb, ticks] = [start, 0, 0];
  const rest = rig.y - byway.height(start, 0);
  rig.onTick = () => {
    const v = rig.body.linvel().y;
    const jolt = (Math.abs(v - climb) * PHYSICS.world.ticksPerSecond) / PHYSICS.world.gravity;
    climb = v;
    if (++ticks > 90 && jolt > r.jolt) [r.jolt, r.joltAt] = [jolt, s];
    if (ticks > 90) r.wheels = Math.min(r.wheels, rig.car.wheelsDown);
  };
  const input = idle();
  let seconds = 0;
  for (let k = 0; seconds < 2700; k++, seconds += 1 / 60) {
    pilot.drive(rig.x, rig.z, rig.heading, rig.car.speed, input);
    rig.frame(1 / 60, input);
    if (k % 20 === 0) section.stream(rig.x, rig.z);
    const at = byway.locate(rig.x, rig.z, 60);
    if (!at) break;
    s = at.s;
    if (Math.abs(at.d) > r.aside) [r.aside, r.asideAt] = [Math.abs(at.d), s];
    const height = Math.abs(rig.y - rest - byway.height(s, at.d));
    if (height > r.height) [r.height, r.heightAt] = [height, s];
    r.over = Math.max(r.over, rig.car.speed / 0.44704 - byway.value('limit', s));
    if ((s - (way > 0 ? last : first)) * way >= 0 || (seconds > 10 && Math.abs(rig.car.speed) < 0.05)) { r.arrived = true; break; }
  }
  r.minutes = seconds / 60;
  r.left = Math.abs((way > 0 ? last : first) - s);
  r.mean = Math.abs(s - start) / seconds / 0.44704;
  return r;
}

/** Tires that feel the ground all round: is the outline of a ledge right, is level ground what it was for a single ray, and do rocks neither throw a vehicle nor shake it? */
import { Session } from 'node:inspector/promises';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Envelope } from '../../src/vehicles/parts/Envelope';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import { Bench } from '../../tools/offroad/Bench';
import { fixed, ledge, net, outline, range, rocks, skin, type Height } from '../../tools/offroad/shapes';

const { rocks: NUMBERS, wheels: { radius: R, width: WIDTH } } = PHYSICS.suv;
const LEFT = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const ZERO = new Vector3();
const G = PHYSICS.world.gravity;

async function ground(build: (physics: PhysicsWorld) => void) {
  const physics = await PhysicsWorld.create(new FloatingOrigin());
  build(physics);
  const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 50, 0));
  physics.step();
  const tire = new Envelope(NUMBERS, R, WIDTH);
  const at = (hub: Vector3, left = LEFT): Envelope => {
    tire.look(physics, body, ZERO, hub, left, UP);
    tire.press(hub);
    return tire;
  };
  return { physics, at, finds: (hub: Vector3) => tire.look(physics, body, ZERO, hub, LEFT, UP) };
}

/** Area of the ground inside the round of a wheel times the way from its middle to the hub, point by point: ahead and up. */
function byHand(top: Height, z: number, y: number): { ahead: number; up: number } {
  const n = 360;
  let [ahead, up] = [0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
    const [a, b] = [(((i + 0.5) / n) * 2 - 1) * R, (((k + 0.5) / n) * 2 - 1) * R];
    if (a * a + b * b > R * R || y + b > top(0, z + a)) continue;
    ahead -= a;
    up -= b;
  }
  const cell = ((2 * R) / n) ** 2;
  return { ahead: ahead * cell, up: up * cell };
}
/** On level ground a push as large as that means so much squash. */
const squashOf = (push: number): number => R - Math.sqrt(R * R - Math.cbrt(1.5 * push) ** 2);

describe('one tire', () => {
  it('finds the outline of a ledge as exactly as if somebody had counted points, wherever its spokes happen to stand', async () => {
    for (const [height, degrees] of [[0.15, 90], [0.3, 90], [0.3, 60]] as const) {
      let top: Height = () => 0;
      const { at } = await ground((p) => { top = ledge(p, { at: 0, height, degrees }); });
      for (let z = -0.42; z < 0.4; z += 0.043) for (const sink of [0.02, 0.05]) {
        // as high as a round wheel rolls over it, and then a little too low
        let y = 0;
        for (let a = -R; a <= R; a += 0.002) y = Math.max(y, top(0, z + a) + Math.sqrt(Math.max(0, R * R - a * a)));
        const hub = new Vector3(0, y - sink, z);
        const tire = at(hub);
        const real = byHand(top, hub.z, hub.y);
        const size = Math.hypot(real.ahead, real.up);
        const where = `${height} m, ${degrees} degrees, hub ${z.toFixed(2)} m from it`;
        expect(Math.abs(tire.squash - squashOf(size)), where).toBeLessThan(0.0045);
        const off = Math.acos(Math.min(1, (tire.normal.z * real.ahead + tire.normal.y * real.up) / size));
        expect(off, where).toBeLessThan(0.05);
      }
    }
  });

  it('is squashed on a plane by as much as a single ray says, level or sloping, rolled over or turned', async () => {
    for (const [grade, bank] of [[0, 0], [0.3, 0], [0, 0.25], [0.2, -0.2]] as const) {
      const normal = new Vector3(-bank, 1, -grade).normalize();
      const { at } = await ground((p) => net(p, range(-3, 3), range(-3, 3), (x, z) => grade * z + bank * x));
      for (const turn of [0, bank ? 0.5 : 0]) for (const deep of [0.01, 0.03]) {
        const left = new Vector3(Math.cos(turn), 0, -Math.sin(turn));
        // in the plane of the wheel it is so much further to the ground
        const facing = Math.sqrt(1 - normal.dot(left) ** 2);
        const tire = at(new Vector3().copy(normal).multiplyScalar((R - deep) * facing), left);
        if (!bank) expect(tire.squash, `${grade}`).toBeCloseTo(deep, 4);
        else { // one shoulder carries more then, and a tire answers that by more than in proportion
          expect(tire.squash, `${grade} ${bank} ${turn}`).toBeGreaterThan(deep);
          expect(tire.squash, `${grade} ${bank} ${turn}`).toBeLessThan(deep + 0.01);
          expect(Math.sign(tire.shift), `${grade} ${bank} ${turn}`).toBe(-Math.sign(normal.dot(left)));
        }
        expect(tire.normal.dot(normal), `${grade} ${bank} ${turn}`).toBeGreaterThan(0.9999);
        expect(tire.bang).toBe(0);
      }
    }
  });

  it('does not feel what is above it, and a wall beside it pushes to the side', async () => {
    // a slab whose underside is 5 cm above the tire, and a wall 2 cm inside its left side
    const block = (x0: number, x1: number, y0: number, y1: number): RAPIER.ColliderDesc => skin(new Float32Array([x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [-2, 2].flatMap((z) => [x, y, z])))));
    const above = await ground((p) => { net(p, range(-3, 3), range(-3, 3), () => 0); fixed(p, block(-1, 1, 2 * R + 0.03, 2 * R + 0.3)); });
    const tire = above.at(new Vector3(0, R - 0.02, 0));
    expect(tire.squash).toBeCloseTo(0.02, 4);
    expect(tire.aside).toBe(0);
    // whose hub is under a hillside sees that from below, and has to say that it sees nothing: then one ray from above decides
    const under = await ground((p) => net(p, range(-3, 3), range(-3, 3), (_, z) => -0.6 * z));
    expect(under.finds(new Vector3(0, -0.15, 0))).toBe(false);
    expect(under.finds(new Vector3(0, 0.2, 0))).toBe(true);
    const beside = await ground((p) => { net(p, range(-3, 3), range(-3, 3), () => 0); fixed(p, block(WIDTH / 2 - 0.02, 1, -0.5, 2)); });
    const pressed = beside.at(new Vector3(0, R - 0.02, 0));
    expect(pressed.aside).toBeGreaterThan(0.005);
    expect(pressed.nudge.x).toBeLessThan(-0.99);
  });
});

describe('a vehicle on them', () => {
  it('leaves next to nothing for the garbage collector in the small steps, of which there are a thousand a second', async () => {
    const { at } = await ground((p) => void ledge(p, { at: 0, height: 0.3, degrees: 60 }));
    const hub = new Vector3(0, R - 0.02, -0.3);
    const tire = at(hub);
    expect(tire.squash).toBeGreaterThan(0.01);
    const session = new Session();
    session.connect();
    const press = (times: number): void => { for (let k = 0; k < times; k++) tire.press(hub); };
    press(20000); // or it would be measured how the language gets going
    await session.post('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    press(20000);
    const { profile } = await session.post('HeapProfiler.stopSampling');
    session.disconnect();
    const sum = (node: typeof profile.head): number => node.selfSize + node.children.reduce((all, child) => all + sum(child), 0);
    expect(sum(profile.head) / 20000 / tire.n, 'bytes for each piece of outline').toBeLessThan(90);
  });

  it('cannot gain speed from a ledge: what comes back out of the ground is next to nothing of its motion', async () => {
    // joules, of the 71,500 with which it comes
    for (const [height, most] of [[0.1, 50], [0.15, 90], [0.25, 650]] as const) {
      let top: Height = () => 0;
      const b = await Bench.create(SUV, { build: (p) => { top = ledge(p, { at: 3, height }); }, height: (x, z) => top(x, z) });
      b.put(0, -4, { speed: 8, drive: '2H' });
      b.car.gearbox.select('N');
      b.run(0.15);
      let [least, back] = [Infinity, 0];
      b.run(2.5, () => {
        const now = b.energy;
        back = Math.max(back, now - least);
        least = Math.min(least, now);
      });
      expect(b.z, `${height} m`).toBeGreaterThan(4);
      expect(back, `${height} m`).toBeLessThan(most);
    }
  });

  it('crawls over rocks without blows that do not come from them', async () => {
    for (const kind of [SUV, OPEN_4X4]) {
      const b = await Bench.create(kind, { build: (p) => rocks(p, { many: 70, length: 14, sizes: [0.1, 0.28], seed: 3 }) });
      b.put(0, 0, { lockers: 2, tires: 'trail' });
      b.run(0.5);
      b.car.gearbox.select('D');
      const { wheels } = b.car.chassis;
      const before = wheels.map((w) => w.load);
      let [jump, most] = [0, 0];
      const through = b.run(18, () => {
        b.creep(0.9);
        wheels.forEach((w, i) => {
          jump = Math.max(jump, Math.abs(w.load - before[i]!));
          most = Math.max(most, w.load);
          before[i] = w.load;
        });
        return b.z > 11;
      });
      expect(through, kind.id).toBe(true);
      expect(most / (kind.numbers.mass * G), kind.id).toBeLessThan(0.65); // of its whole weight on one wheel
      expect(jump, kind.id).toBeLessThan(6000); // newtons in one tick
    }
  });

  it('stands still on uneven ground, parked, and with a wheel wedged between two blocks', async () => {
    const wheel = SUV.numbers.wheelbase / 2;
    const gap = 0.25;
    const places: [string, (p: PhysicsWorld) => void, Height][] = [
      ['rocks on a side slope', (p) => rocks(p, { many: 40, length: 12, sizes: [0.1, 0.25], seed: 5, ground: (x) => 0.3 * x }), (x) => 0.3 * x],
      ['wedged', (p) => outline(p, [[-6, 0], [wheel - gap - 0.5, 0], [wheel - gap - 0.5, 0.25], [wheel - gap, 0.25], [wheel - gap, 0], [wheel + gap, 0], [wheel + gap, 0.25], [wheel + gap + 0.5, 0.25], [wheel + gap + 0.5, 0], [6, 0]]), () => 0],
    ];
    for (const [name, build, height] of places) {
      const b = await Bench.create(SUV, { build, height });
      b.put(0, name === 'wedged' ? 0 : 6);
      b.input.handbrake = true;
      b.run(7);
      const [x, y, z] = [b.x, b.y, b.z];
      let shakes = 0;
      const last = b.body.linvel();
      b.run(2, () => {
        const v = b.body.linvel();
        shakes = Math.max(shakes, Math.hypot(v.x - last.x, v.y - last.y, v.z - last.z) / b.physics.dt / G);
        Object.assign(last, { x: v.x, y: v.y, z: v.z });
      });
      expect(Math.hypot(b.x - x, b.y - y, b.z - z), name).toBeLessThan(0.002);
      expect(shakes, name).toBeLessThan(0.001);
      b.run(2);
      expect(b.body.isSleeping(), name).toBe(true);
    }
  });
});

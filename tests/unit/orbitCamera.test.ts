/** The camera that goes round the vehicle, on the real road: where it can get to, what it shows there, and what it keeps clear of. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Glide } from '../../src/cameras/Glide';
import { random, wrapAngle } from '../../src/core/math';
import type { Look } from '../../src/input/Input';
import { createTruck } from '../../src/vehicles/Truck';
import type { VehicleBody } from '../../src/vehicles/Vehicle';
import { LANE, LONG_MS, Rig, SETUP_MS, TestSection } from './physicsRig';
import { DEGREES, FRAME, fromBody, Visitor } from './visitor';

const V = THREE.Vector3;

let car: Rig;
let truck: Rig;
beforeAll(async () => {
  const section = (await TestSection.read()).loadAll();
  car = await Rig.create(section);
  truck = await Rig.create(section, (physics, ctx) => createTruck(physics, ctx, 'full'));
}, SETUP_MS);

describe.each(['car', 'truck'] as const)('all round the %s', (kind) => {
  const rig = (): Rig => (kind === 'car' ? car : truck);

  it('begins with a picture of the whole vehicle from the front corner on the driver\'s side', () => {
    rig().put(16250, LANE);
    for (const aspect of [16 / 9, 3 / 2, 4 / 3, 1, 0.6, 3.5]) {
      const v = new Visitor(rig(), aspect);
      expect(v.round * DEGREES).toBeGreaterThan(20);
      expect(v.round * DEGREES).toBeLessThan(45);
      expect(v.furthestCorner, `${aspect.toFixed(2)} times as wide as high`).toBeLessThan(0.98);
      expect(v.furthestCorner).toBeGreaterThan(0.4);
    }
  });

  it('has the vehicle right of the middle there, where no gauges lie on it, and in the middle from every side once a player has moved the camera', () => {
    rig().put(5000, LANE);
    const far = kind === 'car' ? 6 : 14;
    for (const left of [0, 90, 180, -90]) {
      expect(Math.abs(new Visitor(rig()).goTo({ left, down: 10, near: far }).aside), `${left} degrees to the left`).toBeLessThan(0.03);
    }
    // on the way there it does not jump. Somebody else goes the same way, who has moved the camera before
    const ways: Record<string, Partial<Look>[]> = {
      'dragged aside': Array(30).fill({ dx: 5 }), 'dragged up': Array(30).fill({ dy: 5 }), 'by the stick': Array(30).fill({ x: 1 }),
      'by a key': Array(50).fill({ zoom: 1 }), 'by the mouse wheel': Array.from({ length: 50 }, (_, k) => ({ wheel: k % 10 ? 0 : -1 })),
    };
    for (const [name, wishes] of Object.entries(ways)) {
      const [first, other] = [new Visitor(rig()), new Visitor(rig()).centre()];
      const shift = () => (first.camera.quaternion.angleTo(other.camera.quaternion) * 640) / Math.tan(first.camera.fov / 2 / DEGREES) / first.camera.aspect;
      let last = shift();
      expect(last, 'pixels of 1280').toBeGreaterThan(60);
      expect(first.wait(60) && shift(), 'nothing changes by itself').toBeCloseTo(last, 6);
      for (const wish of [...wishes, ...Array(30).fill({ x: 0, zoom: 0 })]) {
        for (const v of [first, other]) { Object.assign(v.look, wish); v.wait(1); }
        expect(Math.abs(last - shift()), `${name}: pixels from one picture to the next`).toBeLessThan(6);
        last = shift();
      }
      expect(last, name).toBeLessThan(1);
    }
  });

  it('gets close to every wheel and to the handle of the door, and never touches the bodywork on the way', () => {
    rig().put(5000, LANE);
    const { bodies } = rig().car;
    const front = bodies[0]!;
    /** The hubs of the wheels, and the door beside the driver. */
    const places = [...bodies.flatMap((b) => (b.wheels ?? wheelsOfCar(b)).map((w) => ({ b, x: Math.sign(w.x) * b.width / 2, y: w.y, z: w.z }))),
      { b: front, x: front.width / 2, y: rig().car.views.driver.y - 0.35, z: rig().car.views.driver.z }];
    for (const { b, x, y, z } of places) {
      const v = new Visitor(rig());
      let nearest = Infinity;
      // a player who wants to see it goes near, drags to and fro until it is ahead, and up and down
      v.goTo({ left: 90 * Math.sign(x), down: 10, near: 1.2 });
      for (let k = 0; k < 2000; k++) {
        const [from, way] = [b.object.worldToLocal(v.camera.position.clone()), v.way.transformDirection(b.object.matrixWorld.clone().invert())];
        const hit = from.addScaledVector(way, (x - from.x) / way.x); // where the camera looks at the side of the vehicle
        if (Math.abs(hit.z - z) < 0.1 && Math.abs(hit.y - y) < 0.3) break;
        v.look.dx = THREE.MathUtils.clamp((z - hit.z) * Math.sign(x) * 10, -20, 20);
        v.look.dy = THREE.MathUtils.clamp((y - hit.y) * 6, -8, 8);
        v.wait(1, () => { nearest = Math.min(nearest, v.away); });
      }
      v.wait(20);
      const at = v.sees(b, x, y, z);
      const name = `${kind}: ${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`;
      expect(Math.abs(at.x), name).toBeLessThan(0.3);
      expect(Math.abs(at.y), name).toBeLessThan(0.55);
      expect(b.object.localToWorld(new V(x, y, z)).distanceTo(v.camera.position), name).toBeLessThan(2.6);
      expect(nearest, `${name}: metres to the bodywork`).toBeGreaterThan(0.25);
      expect(v.overGround).toBeGreaterThan(0.25);
    }
  }, LONG_MS);

  it('goes from just above the road to straight above, and from there to where all of it is small in the landscape', () => {
    rig().put(5000, LANE);
    const v = new Visitor(rig()).goTo({ left: 20, near: 3 });
    for (let k = 0; k < 60; k++) { v.look.dy = -30; v.wait(1); }
    expect(v.wait(60).overGround).toBeLessThan(0.75);
    expect(v.overGround).toBeGreaterThan(0.25);
    v.look.dy = 60; // and it comes up again at once, however far down it was dragged
    expect(v.wait(30).overGround).toBeGreaterThan(0.9);
    for (let k = 0; k < 60; k++) { v.look.dy = 30; v.wait(1); }
    expect(v.wait(40).over * DEGREES).toBeGreaterThan(88);
    v.goTo({ left: 60, down: 12 });
    const long = rig().car.bodies.reduce((sum, b) => sum + b.length, 0);
    for (let k = 0; k < 60; k++) { v.look.wheel = 1; v.wait(1); }
    v.wait(60);
    expect(v.away).toBeGreaterThan(55);
    expect(v.away).toBeLessThan(60 + 2.5 * long);
    expect(v.furthestCorner).toBeLessThan(0.45);
  });

  it('answers to stick and keys at a steady speed, the same at every frame rate, and turns the way the view of the mouse turns', () => {
    rig().put(5000, LANE);
    const after = (fps: number, wish: Partial<Look>, quick = 1): number[] => {
      const v = new Visitor(rig());
      v.cameras.input.controls.turn('stickLook', quick);
      const before = [v.round, v.over, v.away];
      Object.assign(v.look, wish);
      for (let k = 0; k < fps / 2; k++) v.cameras.update(1 / fps, rig().car);
      Object.assign(v.look, { x: 0, y: 0, zoom: 0 });
      for (let k = 0; k < fps / 2; k++) v.cameras.update(1 / fps, rig().car);
      return [wrapAngle(v.round - before[0]!), v.over - before[1]!, v.away / before[2]!];
    };
    const [right] = after(60, { x: 1 });
    expect(right! * DEGREES).toBeLessThan(-20); // looking to the right, the camera goes round to the left
    expect(after(60, { x: 1 }, 2)[0]! / right!).toBeCloseTo(2, 0);
    expect(after(60, { y: 1 })[1]).toBeLessThan(-0.03); // looking up, it goes down
    expect(after(60, { y: -1 })[1]! * DEGREES).toBeGreaterThan(20);
    expect(after(60, { zoom: 1 })[2]).toBeLessThan(0.85);
    expect(after(60, { zoom: -1 })[2]).toBeGreaterThan(1.3);
    for (const wish of [{ x: 1 }, { y: -1 }, { zoom: -1 }] as Partial<Look>[]) {
      const [slow, fast] = [after(20, wish), after(144, wish)];
      slow.forEach((value, i) => expect(Math.abs(value - fast[i]!), JSON.stringify(wish)).toBeLessThan(0.03));
    }
  });

  it('stays where the player has left it, as seen from the vehicle, while that takes bends and other views are used', () => {
    const r = rig();
    r.put(14700, LANE, 0, 9);
    r.autopilot.direction = 1;
    const v = new Visitor(r);
    for (let k = 0; k < 8; k++) { v.look.dx = 30; v.look.dy = 12; v.ride(FRAME); }
    v.ride(1);
    const [round, over, away] = [v.round, v.over, v.away];
    let [furthest, fastest] = [0, 0];
    let last = v.camera.getWorldDirection(new V());
    v.ride(25, () => {
      const way = v.camera.getWorldDirection(new V());
      fastest = Math.max(fastest, (way.angleTo(last) / FRAME) * DEGREES);
      last = way;
      furthest = Math.max(furthest, Math.abs(wrapAngle(v.round - round)) * DEGREES);
    });
    expect(furthest, 'degrees behind the vehicle in the bends').toBeLessThan(kind === 'car' ? 15 : 40); // in a bend the trailer, which it follows, points another way than the tractor
    expect(furthest, 'softly').toBeGreaterThan(1);
    expect(fastest, 'degrees per second').toBeLessThan(60);
    r.put(2300, LANE);
    v.cameras.snap();
    v.wait(30);
    expect(v.round).toBeCloseTo(round, 1);
    for (const mode of ['chase', 'seat', 'hood', 'fly', 'orbit'] as const) {
      v.cameras.mode = mode;
      v.wait(20);
    }
    expect(v.round).toBeCloseTo(round, 1);
    expect(v.over).toBeCloseTo(over, 0);
    expect(v.away / away).toBeCloseTo(1, 0);
  }, LONG_MS);

  it('comes to rest when nobody touches it, wherever that is, and hills are in the way or not', () => {
    const rnd = random(4);
    for (const s of [2300, 8800, 13150, 16250, 18600]) {
      rig().put(s, LANE);
      const v = new Visitor(rig());
      for (let k = 0; k < 8; k++) {
        v.goTo({ left: rnd() * 360 - 180, down: rnd() * 40 - 5, near: 1 + 50 * rnd() ** 2 });
        v.wait(240);
        const at = v.camera.position.clone();
        v.wait(60);
        expect(at.distanceTo(v.camera.position), `at ${s}, the ${k + 1}. time: metres in a second`).toBeLessThan(0.02);
      }
    }
  }, LONG_MS);

  it('never gets into the ground, a hillside, the sea or the vehicle, and no hill hides that, wherever the mouse drags it', () => {
    const r = rig();
    const rnd = random(11);
    let [hidden, n] = [0, 0];
    for (const [s, way] of [[14400, 1], [18600, -1], [13000, 1], [8800, 1]] as const) {
      r.put(s, LANE * way, way > 0 ? 0 : Math.PI, 11);
      r.autopilot.direction = way;
      const v = new Visitor(r);
      let wheel = 0;
      v.ride(30, (t) => { // every 2.5 seconds it is dragged for one second
        const k = Math.round(t / FRAME) % 150;
        if (k === 0) wheel = rnd() < 0.5 ? 1 : -1;
        Object.assign(v.look, { dx: k < 60 ? (rnd() - 0.4) * 50 : 0, dy: k < 60 ? (rnd() - 0.6) * 25 : 0, wheel: k < 24 && k % 2 ? wheel : 0 });
        n++;
        const name = `at ${s}, ${t.toFixed(1)} s`;
        expect(v.overGround, name).toBeGreaterThan(0.25);
        expect(v.away, name).toBeGreaterThan(0.14);
        if (v.hidden) hidden++;
      });
    }
    expect(hidden / n).toBeLessThan(0.02);
  }, LONG_MS);
});

/** The settings say where the wheels of the car are; its body does not. */
function wheelsOfCar(b: VehicleBody): { x: number; y: number; z: number }[] {
  return [1.4, -1.4].flatMap((z) => [1, -1].map((side) => ({ x: side, y: 0.33 - b.restHeight, z: z + b.middle.z })));
}

describe('all round a vehicle that has come to grief, or a truck that leaves its trailer behind', () => {
  /** Puts the truck down with its tractor turned by so many degrees against the trailer. */
  function fold(degrees: number): void {
    truck.put(5000, LANE);
    const [tractor, trailer] = truck.car.bodies as [VehicleBody, VehicleBody];
    const pin = 0.914;
    const at = trailer.object.localToWorld(new V(0, 0, trailer.middle.z + trailer.length / 2 - pin));
    const turn = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), degrees / DEGREES);
    tractor.object.position.sub(at).applyQuaternion(turn).add(at);
    tractor.object.quaternion.premultiply(turn);
    for (const b of [tractor, trailer]) b.object.updateMatrixWorld(true);
  }

  it('stays outside when the truck lies on its side, or the car on its roof', () => {
    for (const [rig, angle] of [[truck, Math.PI / 2], [truck, -Math.PI / 2], [car, Math.PI], [car, Math.PI / 2]] as const) {
      rig.put(5000, LANE);
      for (const { object, width, height, middle, restHeight } of rig.car.bodies) {
        object.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new V(0, 0, 1), angle));
        object.position.y += (Math.abs(angle) < 2 ? width / 2 : middle.y + height / 2) - restHeight; // it lies on the road
        object.updateMatrixWorld(true);
      }
      for (const near of [0.6, 4]) {
        const v = new Visitor(rig).goTo({ near });
        for (let k = 0; k < 900; k++) {
          Object.assign(v.look, { dx: 25, dy: 12 * Math.sin(k / 40) });
          v.wait(1);
          expect(Math.min(...rig.car.bodies.map((b) => fromBody(b, v.camera.position)))).toBeGreaterThan(0.14);
          expect(v.overGround).toBeGreaterThan(0.25);
        }
      }
    }
  }, LONG_MS);

  it.each([30, 60, 85, -45, -85])('walks round it when it is folded by %i degrees, without a jump and without touching it', (degrees) => {
    fold(degrees);
    for (const near of [0.6, 2.5, 8, 25]) {
      const v = new Visitor(truck);
      v.goTo({ down: 10, near });
      const start = v.round;
      let [turned, last] = [0, v.round];
      let before = v.camera.position.clone();
      let longest = 0;
      for (let k = 0; k < 12000 && Math.abs(turned) < 2 * Math.PI; k++) {
        v.look.dx = 14;
        v.wait(1);
        turned += wrapAngle(v.round - last);
        last = v.round;
        longest = Math.max(longest, before.distanceTo(v.camera.position));
        before = v.camera.position.clone();
        expect(v.away, `${near} m away, ${(turned * DEGREES).toFixed(0)} degrees round`).toBeGreaterThan(0.14);
      }
      expect(Math.abs(turned), `all the way round, from ${start}`).toBeGreaterThan(6.2);
      expect(longest, `${near} m away: the longest step in one frame, metres`).toBeLessThan(0.35 + 0.12 * near);
    }
  }, LONG_MS);

  it('draws back to the tractor when the trailer comes off, looks over the trailer, and never gets into it', () => {
    truck.put(2300, LANE);
    const v = new Visitor(truck);
    v.goTo({ left: 180, down: 8, near: 5 }); // right behind: where the trailer will stand between the tractor and the camera
    truck.car.command('trailer');
    const [tractor, trailer] = truck.car.bodies as [VehicleBody, VehicleBody];
    const rnd = random(3);
    const isClear = (when: string): void => {
      expect(fromBody(trailer, v.camera.position), `inside the trailer ${when}`).toBeGreaterThan(0.14);
      expect(fromBody(tractor, v.camera.position), `inside the tractor ${when}`).toBeGreaterThan(0.14);
      expect(v.overGround, `over the ground ${when}`).toBeGreaterThan(0.25);
    };
    let longest = 0;
    let before = v.camera.position.clone();
    const keepsClear = (t: number): void => {
      isClear(`after ${t.toFixed(1)} s`);
      longest = Math.max(longest, before.distanceTo(v.camera.position));
      before = v.camera.position.clone();
    };
    v.ride(9, keepsClear, () => ({}));
    expect(truck.car.dash.truck!.trailer).toBe('off');
    for (const left of [180, 165, 150, -170, -140]) { // it only just gets past the trailer here, and must not go to and fro
      v.goTo({ left }).wait(240);
      const still = v.camera.position.clone();
      v.wait(60);
      expect(still.distanceTo(v.camera.position), `${left} degrees round, metres in a second`).toBeLessThan(0.02);
      isClear(`${left} degrees round`);
    }
    before = v.camera.position.clone();
    v.ride(24, (t) => {
      if (t > 14) Object.assign(v.look, { dx: (rnd() - 0.3) * 30, dy: (rnd() - 0.7) * 12 });
      keepsClear(9 + t);
    }, (t) => ({ throttle: t > 1 && t < 8 ? 0.35 : 0, brake: t > 10 ? 1 : 0 }));
    expect(longest, 'metres in one frame').toBeLessThan(1.2);
    v.goTo({ left: 90, down: 10, near: 3 });
    const cab = v.sees(tractor, 0, tractor.middle.y, tractor.middle.z);
    expect(Math.abs(cab.x), 'it goes round the tractor alone now').toBeLessThan(0.3);
  }, LONG_MS);
});

describe('Glide', () => {
  it('sets off and stops softly, and has got equally far at any frame rate, also on the way', () => {
    const after = (fps: number, seconds: number): number => {
      const glide = new Glide();
      let far = 0;
      for (let k = 0; k < fps * seconds; k++) far += glide.move(k < fps * 0.2 ? 2 : 0, 1 / fps);
      return far;
    };
    expect(after(240, 0.05)).toBeLessThan(0.6 * 2 * 0.05);
    for (const seconds of [0.05, 0.1, 0.2, 0.25, 1]) expect(after(20, seconds), `${seconds} s`).toBeCloseTo(after(240, seconds), 6);
    expect(after(60, 1)).toBeCloseTo(0.4, 4);
  });
});

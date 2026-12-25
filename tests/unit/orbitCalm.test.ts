/**
 * The view from all around has to be a calm picture that one can leave alone: past every hill beside the real road, when a trailer comes off or on, and
 * when the vehicle spins. And the player's hand has to be felt at once all the same.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DriveInput } from '../../src/input/Input';
import { createTruck } from '../../src/vehicles/Truck';
import type { Vehicle, VehicleBody } from '../../src/vehicles/Vehicle';
import { repeat } from './helpers';
import { idle, LANE, LONG_MS, Rig, SETUP_MS, TestSection } from './physicsRig';
import { DEGREES, FRAME, fromBody, Visitor } from './visitor';

const V = THREE.Vector3;
/** So many pixels of a picture that is 720 high make one radian in its middle. */
const PIXELS = 360 / Math.tan((22.5 * Math.PI) / 180);

let car: Rig;
let truck: Rig;
beforeAll(async () => {
  const section = (await TestSection.read()).loadAll();
  car = await Rig.create(section);
  truck = await Rig.create(section, (physics, ctx) => createTruck(physics, ctx, 'full'));
}, SETUP_MS);

/** The quickest that a picture has changed from one frame to the next. */
class Pulse {
  /** The view goes up or down, degrees per second, and round, against the way the vehicle points. */
  tip = 0;
  turn = 0;
  /** The camera comes closer or goes away, percent per second, and moves against the vehicle, metres per second. */
  zoom = 0;
  speed = 0;
  /** A jolt: how much further the view turns up or down than in the frame before, pixels. */
  jolt = 0;
  /** A hop: how much further the camera moves than in the frame before, in pixels that the vehicle jumps by. */
  hop = 0;
  /** Share of the time that a hill hides the vehicle, and the least that was below the camera, metres. */
  hidden = 0;
  low = Infinity;
  private frames = 0;
  private before: { over: number; round: number; at: THREE.Vector3; tips: number; moves: THREE.Vector3 } | null = null;

  constructor(readonly visitor: Visitor) {}

  note(dt: number): void {
    const { visitor: v, before } = this;
    const now = { over: v.over, round: v.round, at: v.camera.position.clone().sub(v.rig.car.object.position), tips: 0, moves: new V() };
    this.low = Math.min(this.low, v.overGround);
    this.hidden += (Number(v.hidden) - this.hidden) / ++this.frames;
    if (before) {
      now.tips = now.over - before.over;
      now.moves.copy(now.at).sub(before.at);
      const rate = (a: number, b: number) => (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * DEGREES) / dt;
      this.tip = Math.max(this.tip, rate(now.over, before.over));
      this.turn = Math.max(this.turn, rate(now.round, before.round));
      this.zoom = Math.max(this.zoom, (Math.abs(Math.log(now.at.length() / before.at.length())) * 100) / dt);
      this.speed = Math.max(this.speed, now.at.distanceTo(before.at) / dt);
      if (this.frames > 2) {
        this.jolt = Math.max(this.jolt, Math.abs(now.tips - before.tips) * PIXELS);
        this.hop = Math.max(this.hop, (now.moves.distanceTo(before.moves) / v.away) * PIXELS);
      }
    }
    this.before = now;
  }
}

/** Where players have left the camera: degrees to the left of straight ahead, degrees down, metres from the bodywork. */
type Place = readonly [left: number, down: number, near: number];
const watching = (rig: Rig, places: readonly Place[]): Pulse[] => places.map((p) => new Pulse(new Visitor(rig).leaveAt(...p)));
const nameOf = ([left, down, near]: Place): string => `${left} degrees to the left, ${down} down, ${near} m away`;

describe('while auto-drive takes the bends', () => {
  /** From, to, metres along the road: where cuts and spurs follow each other most closely, on either side of it. The truck takes longer to work out. */
  const STRETCHES = { car: [[16480, 16150], [14900, 14680], [14700, 14950], [11050, 11340]], truck: [[16480, 16150], [14700, 14950]] } as const;
  const PLACES = {
    car: [[-90, 7, 4], [-90, 7, 8], [-70, 5, 14], [-125, 9, 45], [70, 17, 60], [-70, 17, 60]],
    truck: [[-90, 7, 6], [90, 7, 15], [-90, 7, 15], [-70, 12, 40], [-70, 17, 100]],
  } as const satisfies Record<string, readonly Place[]>;

  function drive(kind: 'car' | 'truck', from: number, to: number, places: readonly Place[]): Pulse[] {
    const rig = kind === 'car' ? car : truck;
    const dt = 1 / 30;
    const way = to > from ? 1 : -1;
    rig.put(from, LANE * way, way > 0 ? 0 : Math.PI, kind === 'car' ? 14 : 10);
    rig.autopilot.direction = way;
    const input = idle();
    const pulses = watching(rig, places);
    repeat(() => {
      rig.autodrive(dt, input);
      for (const p of pulses) {
        p.visitor.cameras.update(dt, rig.car);
        p.note(dt);
      }
    }, () => (to - rig.road.nearest(rig.x, rig.z).s) * way <= 0, 10000);
    return pulses;
  }

  it.each(['car', 'truck'] as const)('it goes over the hills beside the road in good time, and the %s is never out of sight', (kind) => {
    for (const [from, to] of STRETCHES[kind]) {
      drive(kind, from, to, PLACES[kind]).forEach((p, i) => {
        const name = `from ${from} to ${to}, ${nameOf(PLACES[kind][i]!)}`;
        expect(p.tip, `${name}: goes up or down, degrees per second`).toBeLessThan(25);
        expect(p.zoom, `${name}: comes closer or goes away, percent per second`).toBeLessThan(12);
        expect(p.jolt, `${name}: a jolt, pixels`).toBeLessThan(3);
        expect(p.hidden, `${name}: hidden, share of the time`).toBeLessThan(0.02);
        expect(p.low, `${name}: over the ground, metres`).toBeGreaterThan(0.25);
      });
    }
  }, LONG_MS);

  it('it does not hop over a bank that is only two metres long', () => {
    for (const from of [13480.5, 13481, 13481.5, 13482]) { // just before Bixby Bridge, on the landward side
      const [p] = drive('car', from, 13415, [[-90, 7, 3.5]]);
      expect(p!.jolt, `from ${from}: a jolt, pixels`).toBeLessThan(2.5);
    }
  });
});

describe('when the car is beside the road', () => {
  it('that is no hill in the way of a camera close by, however far the car is below it', () => {
    for (const d of [-8, -10, -12]) { // on a slope that falls away from the road
      const { x, z } = car.road.offset(14886, d);
      const y = car.ctx.ground.height(x, z);
      car.putAt(x, y, z, car.road.at(14886).heading, -9);
      expect(new Visitor(car).leaveAt(90, 7, 1).over * DEGREES, `${(car.road.height(14886, 0) - y).toFixed(1)} metres below the road`).toBeLessThan(12);
    }
  });
});

describe('when the trailer comes off', () => {
  const PLACES: readonly Place[] = [
    [30, 6, 4], [30, 6, 16], [30, 6, 30], [90, 7, 2], [143, 11, 10], [180, 2, 1], [150, 2, 1.5], [172, 11, 2], [172, 11, 5], [172, 11, 12], [172, 17, 35],
    [-126, 9, 8], [-90, 6, 20],
  ];

  /** While tractor and trailer stand there, or somebody drives. */
  function goesOn(vehicle: Vehicle, pulses: Pulse[], seconds: number, input: Partial<DriveInput> = {}): void {
    for (let k = 0; k < seconds / FRAME; k++) {
      truck.frame(FRAME, { ...idle(), ...input });
      for (const p of pulses) {
        p.visitor.cameras.update(FRAME, vehicle);
        p.note(FRAME);
      }
    }
  }
  /** Whether the trailer is between a camera and the roof of the cab. */
  function hides({ camera }: Visitor, { object, middle, height, length }: VehicleBody, trailer: VehicleBody): boolean {
    const { x, y, z } = trailer.middle;
    const box = new THREE.Box3().setFromCenterAndSize(new V(x, y, z), new V(trailer.width, trailer.height, trailer.length));
    const from = trailer.object.worldToLocal(camera.position.clone());
    const way = trailer.object.worldToLocal(object.localToWorld(new V(0, middle.y + 0.45 * height, middle.z + 0.1 * length))).sub(from);
    const hit = new THREE.Ray(from, way.clone().normalize()).intersectBox(box, new V());
    return !!hit && hit.distanceTo(from) < way.length();
  }
  function isCalm(pulses: Pulse[]): void {
    pulses.forEach((p, i) => {
      const [, , near] = PLACES[i]!;
      const name = nameOf(PLACES[i]!);
      expect(p.speed, `${name}: metres per second`).toBeLessThan(near < 20 ? 14 : 0.75 * near);
      expect(p.tip, `${name}: goes up or down, degrees per second`).toBeLessThan(60);
      expect(p.jolt, `${name}: a jolt, pixels`).toBeLessThan(2.5);
      expect(p.hop, `${name}: a hop, pixels`).toBeLessThan(5);
    });
  }

  it('it rises over the trailer and goes on to the tractor in one calm move, and back again when the trailer comes on', () => {
    truck.put(20600, LANE);
    const [tractor, trailer] = truck.car.bodies;
    let pulses = watching(truck, PLACES);
    const over = pulses.map((p) => p.visitor.wait(60).over * DEGREES);
    truck.car.command('trailer');
    goesOn(truck.car, pulses, 10);
    expect(truck.car.dash.truck!.trailer).toBe('off');
    isCalm(pulses);
    pulses.forEach(({ visitor }, i) => {
      const { camera, rig } = visitor;
      expect(rig.car).toBe(truck.car);
      expect(Math.min(fromBody(tractor!, camera.position), fromBody(trailer!, camera.position)), nameOf(PLACES[i]!)).toBeGreaterThan(0.5);
      expect(hides(visitor, tractor!, trailer!), `${nameOf(PLACES[i]!)}: the trailer hides the tractor`).toBe(false);
    });

    // as if the tractor had backed up to it again
    const on: Vehicle = Object.create(truck.car, { dash: { value: { ...truck.car.dash, truck: { ...truck.car.dash.truck, trailer: 'on' } } } });
    pulses = pulses.map((p) => new Pulse(p.visitor));
    goesOn(on, pulses, 7);
    isCalm(pulses);
    pulses.forEach((p, i) => expect(p.visitor.over * DEGREES, nameOf(PLACES[i]!)).toBeCloseTo(over[i]!, 0));
  }, LONG_MS);

  it('it comes down gently behind a tractor that drives away, and climbs evenly when that backs up to the trailer again', () => {
    truck.put(7470, LANE);
    const places: readonly Place[] = [[180, 2, 1], [150, 8, 1.5], [172, 11, 2], [180, 10, 9.5], [180, 7, 20], [172, 10, 16], [-150, 15, 60]];
    const cameras = watching(truck, places).map((p) => p.visitor);
    const elsewhere = new Visitor(truck).leaveAt(180, 2, 1);
    elsewhere.cameras.mode = 'chase';
    elsewhere.wait(1);
    truck.car.command('trailer');
    goesOn(truck.car, cameras.map((v) => new Pulse(v)), 9);
    elsewhere.cameras.mode = 'orbit'; // somebody who comes from another view has the right picture at once
    const first = elsewhere.wait(1).camera.position.clone();
    expect(elsewhere.wait(60).camera.position.distanceTo(first), 'metres that it moves after the first picture').toBeLessThan(0.05);
    const watch = (seconds: number, input: Partial<DriveInput>): Pulse[] => {
      const pulses = cameras.map((v) => new Pulse(v));
      goesOn(truck.car, pulses, seconds, input);
      return pulses;
    };
    const behind = cameras.map((v) => v.over * DEGREES);
    for (const pulses of [watch(3, { throttle: 1 }), watch(3, { brake: 1 })]) {
      pulses.forEach((p, i) => {
        expect(p.tip, `${nameOf(places[i]!)}: goes up or down, degrees per second`).toBeLessThan(25);
        expect(p.hop, `${nameOf(places[i]!)}: a hop, pixels`).toBeLessThan(8);
      });
    }
    watch(0.5, {});
    const before = cameras.map((v) => v.over * DEGREES);
    before.forEach((over, i) => { if (i < 6) expect(over, `${nameOf(places[i]!)}: degrees down`).toBeLessThan(behind[i]! - 15); });
    watch(9, { brake: 1 }).forEach((p, i) => { // it backs up
      const [, , near] = places[i]!;
      if (i < 6) expect(p.visitor.over * DEGREES - before[i]!, `${nameOf(places[i]!)}: degrees higher`).toBeGreaterThan(15);
      else expect(p.visitor.over * DEGREES, 'from there the trailer is not in the way').toBeCloseTo(before[i]!, 0);
      expect(p.tip, `${nameOf(places[i]!)}: climbs, degrees per second`).toBeLessThan(near < 9 ? 45 : 12);
      expect(p.jolt, `${nameOf(places[i]!)}: a jolt, pixels`).toBeLessThan(2.5);
    });
    expect(truck.car.dash.truck!.trailer).toBe('off');

    // close behind the tractor it keeps more distance now than the player wanted, but the hand is felt at once
    const near = cameras[0]!;
    const away = (): number => near.camera.position.distanceTo(truck.car.object.position);
    const from = away();
    near.look.wheel = 3;
    expect(near.wait(30) && away() / from, 'three notches').toBeGreaterThan(1.2);
    for (let k = 0; k < 10; k++) { near.look.dx = 40; near.wait(1); }
    expect(near.wait(20).over * DEGREES, 'degrees down a third of a second after dragging it to the side').toBeLessThan(5);
  }, LONG_MS);

  it('it is above the trailer in good time when the tractor drives past that in the other lane', () => {
    truck.put(7480, LANE);
    truck.car.command('trailer');
    goesOn(truck.car, [], 6);
    expect(truck.car.dash.truck!.trailer).toBe('off');
    const real = truck.car;
    const [tractor, trailer] = real.bodies as [VehicleBody, VehicleBody];
    // the tractor is moved by hand here, because it would have to go a long way to turn round
    const [object, velocity] = [new THREE.Object3D(), new V()];
    const alone: VehicleBody = Object.create(tractor, { object: { value: object }, rigid: { value: { linvel: () => velocity } } });
    const moveTo = (s: number): void => {
      const [{ x, y, z }, { heading, grade }] = [truck.road.offset(s, -LANE), truck.road.at(s)];
      object.position.set(truck.origin.toLocalX(x), y + tractor.restHeight, truck.origin.toLocalZ(z));
      object.rotation.set(-Math.atan(grade), Math.PI - heading, 0, 'YXZ');
      object.updateMatrixWorld(true);
      velocity.set(0, 0, 8).applyQuaternion(object.quaternion);
    };
    truck.car = Object.create(real, { object: { value: object }, bodies: { value: [alone, trailer] } });
    try {
      const places: readonly Place[] = [[-90, 5, 4], [-90, 7, 14], [-90, 7, 30], [-30, 6, 9.5], [-120, 12, 12]]; // on the side of the trailer
      moveTo(7430);
      const pulses = watching(truck, places);
      const highest = places.map(() => 0);
      for (let s = 7430; s < 7530; s += 8 * FRAME) {
        moveTo(s);
        pulses.forEach((p, i) => {
          p.visitor.cameras.update(FRAME, truck.car);
          p.note(FRAME);
          highest[i] = Math.max(highest[i]!, p.visitor.over * DEGREES);
          expect(hides(p.visitor, alone, trailer), `${nameOf(places[i]!)}, at ${s.toFixed(0)}: the trailer hides the tractor`).toBe(false);
        });
      }
      pulses.forEach((p, i) => {
        expect(highest[i], `${nameOf(places[i]!)}: degrees down`).toBeGreaterThan(places[i]![1] + 15);
        expect(p.tip, `${nameOf(places[i]!)}: goes up or down, degrees per second`).toBeLessThan(30);
        expect(p.jolt, `${nameOf(places[i]!)}: a jolt, pixels`).toBeLessThan(2.5);
      });
    } finally { truck.car = real; }
  });
});

describe('from far away', () => {
  it('no hill and no house hides a vehicle that stands there, however narrow the brow is', () => {
    for (const [s, way, left, down] of [[12850, 1, 90, 20], [2350, 1, 135, 3], [10150, -1, -135, 3]] as const) {
      car.put(s, LANE * way, way > 0 ? 0 : Math.PI);
      expect(new Visitor(car).leaveAt(left, down, 55).wait(30).covered, `at ${s}`).toBeLessThan(0.4);
    }
  });
});

describe('when the vehicle spins', () => {
  it('it does not whirl round with it, and is on the same side again afterwards', () => {
    for (const [near, most] of [[1, 340], [4.2, 110], [14, 60], [60, 45]] as const) {
      car.put(5000, LANE);
      const v = new Visitor(car).leaveAt(60, 12, near);
      const start = car.car.object.quaternion.clone();
      const [round, place] = [v.round, v.camera.position.clone()];
      let [fastest, last] = [0, v.camera.getWorldDirection(new V())];
      for (let k = 0; k < 8 / FRAME; k++) { // once round in a second
        car.car.object.quaternion.setFromAxisAngle(new V(0, 1, 0), 2 * Math.PI * Math.min(1, k * FRAME)).multiply(start);
        v.wait(1);
        const way = v.camera.getWorldDirection(new V());
        fastest = Math.max(fastest, (way.angleTo(last) * DEGREES) / FRAME);
        last = way;
      }
      expect(fastest, `${near} m away, degrees per second`).toBeLessThan(most);
      expect(v.round).toBeCloseTo(round, 2);
      expect(v.camera.position.distanceTo(place)).toBeLessThan(0.05);
    }
  });
});

describe('the hand of the player', () => {
  /** Drags it up by so many pixels, or down, in a sixth of a second. */
  const drag = (v: Visitor, up: number) => { for (let k = 0; k < 10; k++) { v.look.dy = up / 10; v.wait(1); } };

  it('moves it at once, also where a hill holds it up, and it does not go on by itself', () => {
    car.put(14850, -LANE, Math.PI);
    const v = new Visitor(car).leaveAt(-90, 7, 30); // on the landward side
    v.wait(60);
    const held = v.over * DEGREES;
    expect(held, 'the hill holds it up').toBeGreaterThan(25);
    drag(v, 40);
    v.wait(6);
    const higher = v.over * DEGREES;
    expect(higher, 'a tenth of a second after dragging it up by 10 degrees').toBeGreaterThan(held + 7);
    expect(v.wait(120).over * DEGREES).toBeCloseTo(higher, -1);
    drag(v, -40);
    expect(v.wait(60).over * DEGREES, 'and back').toBeCloseTo(held, 0);
    // over the sea nothing holds it up, so it is where it was before
    v.goTo({ left: 90 });
    expect(v.wait(60).over * DEGREES).toBeCloseTo(7, 0);
  });

  it('may take it down to the road and up again, and later it goes no higher over hills because of that', () => {
    car.put(5000, LANE);
    const v = new Visitor(car).leaveAt(-90, 7, 8);
    drag(v, -200);
    expect(v.wait(30).over * DEGREES).toBeLessThan(2);
    drag(v, 80);
    const left = v.wait(30).over * DEGREES;
    expect(left).toBeGreaterThan(15);
    car.put(14850, -LANE, Math.PI);
    v.cameras.snap();
    const high = v.wait(1).over * DEGREES;
    expect(high, 'a hill').toBeGreaterThan(left + 5);
    expect(high).toBeLessThan(new Visitor(car).leaveAt(-90, left, 8).over * DEGREES + 3);
  });

  it('moves it behind a menu as well, and nothing else does', () => {
    truck.put(14900, LANE, 0, 10);
    truck.autopilot.direction = 1;
    const v = new Visitor(truck).leaveAt(90, 10, 15);
    v.ride(2);
    const stands = (frames: number): THREE.Vector3 => {
      const at = v.camera.position.clone();
      for (let k = 0; k < frames; k++) v.cameras.update(0, truck.car);
      return v.camera.position.clone().sub(at);
    };
    expect(stands(20).length(), 'metres that it moves by itself').toBe(0);
    const [round, away] = [v.round, v.away];
    v.look.dx = 100;
    v.cameras.update(0, truck.car);
    Object.assign(v.look, { dx: 0, wheel: 3 });
    expect((v.round - round) * DEGREES, 'dragging turns it').toBeLessThan(-8);
    v.cameras.update(0, truck.car);
    v.look.wheel = 0;
    expect(v.away / away, 'and the wheel takes it further away').toBeGreaterThan(1.3);
    expect(stands(20).length()).toBe(0);
    const at = v.camera.position.clone().sub(truck.car.object.position);
    v.ride(FRAME * 2);
    expect(at.distanceTo(v.camera.position.clone().sub(truck.car.object.position)), 'metres, when the game goes on').toBeLessThan(0.25);
  });
});

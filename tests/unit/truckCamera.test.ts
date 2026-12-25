/**
 * The camera behind the truck on the real road: what it shows, and that it moves without jerks. The camera behind the car, the one on
 * the hood and the flying one are in physicsCameras.test.ts.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/cameras/CameraRig';
import { ChaseCamera } from '../../src/cameras/ChaseCamera';
import { Spring } from '../../src/cameras/Spring';
import { Wish } from '../../src/cameras/Wish';
import { PHYSICS } from '../../src/config/physics';
import { random, smoothstep, wrapAngle } from '../../src/core/math';
import { Controls } from '../../src/input/Controls';
import type { DriveInput, Input } from '../../src/input/Input';
import { createTruck, type Truck } from '../../src/vehicles/Truck';
import { PLATE } from '../../src/vehicles/truckSpec';
import type { Vehicle, VehicleBody } from '../../src/vehicles/Vehicle';
import { idle, LANE, LONG_MS, Rig, SETUP_MS, TestSection } from './physicsRig';

const V = THREE.Vector3;
const DEGREES = 180 / Math.PI;
const { chase, chaseTrailer: hang } = PHYSICS.truck.views;
/** The first frames after a jump do not count, because there is nothing to compare them with. */
const SETTLED = 3;

let rig: Rig;
let truck: Truck;
beforeAll(async () => {
  rig = await Rig.create((await TestSection.read()).loadAll(), (physics, ctx) => createTruck(physics, ctx, 'full'));
  truck = rig.car as Truck;
}, SETUP_MS);

/** Films the truck, and measures how the camera moves. */
class Film {
  readonly camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
  readonly look = { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 };
  readonly cameras: CameraRig;
  /** The fastest the view has turned, degrees per second, and the hardest the camera was pushed, apart from jolts of the truck itself, m/s^2. */
  turned = 0;
  pushed = 0;
  private frames = 0;
  private readonly at = new V();
  private readonly speed = new V();
  private readonly way = new V();

  constructor(private readonly vehicle: Vehicle = truck) {
    const input = { look: this.look, controls: new Controls(null), driving: true, flying: false, isHeld: () => false } as unknown as Input;
    this.cameras = new CameraRig(this.camera, input, rig.origin, rig.ctx.ground);
    this.shoot();
  }

  shoot(dt = 1 / 60): void {
    this.cameras.update(dt, this.vehicle);
    const at = this.camera.position.clone().sub(this.vehicle.object.position);
    const speed = at.clone().sub(this.at).divideScalar(dt);
    const way = this.camera.getWorldDirection(new V());
    if (++this.frames > SETTLED) {
      this.turned = Math.max(this.turned, (Math.abs(wrapAngle(yawOf(way) - yawOf(this.way))) * DEGREES) / dt);
      this.pushed = Math.max(this.pushed, speed.distanceTo(this.speed) / dt);
    }
    this.at.copy(at);
    this.speed.copy(speed);
    this.way.copy(way);
  }

  /** Where the camera is, map coordinates. */
  place(): THREE.Vector3 {
    const { x, y, z } = this.camera.position;
    return new V(rig.origin.toMapX(x), y, rig.origin.toMapZ(z));
  }

  /** Metres above the ground. */
  over(): number {
    const { x, y, z } = this.place();
    return y - rig.ctx.ground.height(x, z, y);
  }

  /** Where a place appears in the picture, x and y from -1 to 1. Map coordinates. */
  onScreen(x: number, y: number, z: number): THREE.Vector3 {
    return new V(rig.origin.toLocalX(x), y, rig.origin.toLocalZ(z)).project(this.camera);
  }

  /** True if a place is in the picture and the truck does not hide it. Map coordinates. */
  shows(x: number, y: number, z: number): boolean {
    const p = this.onScreen(x, y, z);
    return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z > 0 && !this.hidden(new V(rig.origin.toLocalX(x), y, rig.origin.toLocalZ(z)));
  }

  /** True if a part of the truck is between the camera and a point in local coordinates. */
  hidden(to: THREE.Vector3, bodies: readonly VehicleBody[] = this.vehicle.bodies): boolean {
    const hit = new V();
    return bodies.some(({ object, parts }) => {
      const [from, end] = [object.worldToLocal(this.camera.position.clone()), object.worldToLocal(to.clone())];
      const ray = new THREE.Ray(from, end.clone().sub(from).normalize());
      return parts!.some((p) => {
        const box = new THREE.Box3().setFromCenterAndSize(new V(p.x, p.y, p.z), new V(p.width, p.height, p.length));
        return ray.intersectBox(box, hit) !== null && hit.distanceTo(from) < end.distanceTo(from) - 0.05;
      });
    });
  }
}

const yawOf = (v: THREE.Vector3): number => Math.atan2(v.x, v.z);
const heading = (b: VehicleBody): number => yawOf(new V(0, 0, 1).applyQuaternion(b.object.quaternion));
/** A point of a body, map coordinates. */
function point(b: VehicleBody, x: number, y: number, z: number): THREE.Vector3 {
  const p = b.object.localToWorld(new V(x, y, z));
  return p.set(rig.origin.toMapX(p.x), p.y, rig.origin.toMapZ(p.z));
}
/** A place on the road so many metres behind the end of the trailer, and to the left of its middle. */
function roadBehind(behind: number, aside = 0): THREE.Vector3 {
  const { middle, length, restHeight } = truck.bodies[1]!;
  return point(truck.bodies[1]!, aside, -restHeight, middle.z - length / 2 - behind);
}
/** How far the corners of the truck are from the middle of the picture, as a share of the way to its edge. */
function furthestCorner(film: Film): number {
  let most = 0;
  for (const b of truck.bodies) {
    for (const [x, y, z] of [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? 0.5 : -0.5, k & 2 ? 0.5 : -0.5, k & 4 ? 0.5 : -0.5] as const)) {
      const p = point(b, b.middle.x + x * b.width, b.middle.y + y * b.height, b.middle.z + z * b.length);
      const q = film.onScreen(p.x, p.y, p.z);
      most = Math.max(most, Math.abs(q.x), Math.abs(q.y));
    }
  }
  return most;
}

function drive(film: Film, seconds: number, input: (t: number, i: DriveInput) => void, each: (t: number) => void = () => {}): void {
  const i = idle();
  for (let k = 0; k < seconds * 60; k++) {
    Object.assign(i, idle());
    input(k / 60, i);
    rig.frame(1 / 60, i);
    film.shoot();
    each(k / 60);
  }
}
const byItself = (_: number, i: DriveInput): void => { rig.autopilot.drive(rig.x, rig.z, rig.heading, truck.speed, i); };
function start(s: number, way: 1 | -1 = 1, speed = 0): Film {
  rig.put(s, LANE * way, way > 0 ? 0 : Math.PI, speed);
  rig.autopilot.direction = way;
  return new Film();
}

describe('camera behind the truck', () => {
  it('shows the lane ahead, the whole truck and the road beside its last wheels, on straights and through the tightest bends', () => {
    const places = [
      ['straight', 2300, 1, 18, 4], ['tightest bend', 15040, 1, 9, 12], ['and back', 15200, -1, 9, 12], ['left and right again', 15900, 1, 10, 22],
      ['bridge', 13150, 1, 13, 9], ['downhill', 17500, 1, 14, 9],
    ] as const;
    for (const [name, s, way, speed, seconds] of places) {
      const film = start(s, way, speed);
      let [both, inner, easy, tight] = [0, 0, 0, 0];
      drive(film, seconds, byItself, (t) => {
        if (Math.round(t * 60) % 15) return;
        const nose = point(truck.bodies[0]!, 0, 0, 3.8);
        const here = rig.road.locate(nose.x, nose.z)!.s;
        for (let ahead = 30; ahead <= 80; ahead += 10) {
          const p = rig.road.offset(here + ahead * way, LANE * way);
          expect(film.shows(p.x, p.y, p.z), `${name}: the lane ${ahead} m ahead at ${t.toFixed(1)} s`).toBe(true);
        }
        expect(furthestCorner(film), name).toBeLessThan(0.85);
        expect(film.over(), name).toBeGreaterThan(2);
        // the road 0.7 m beside the last wheels: on both sides, or in a tight bend on the inner one, where the trailer cuts the corner
        const fold = truck.hitch.angle;
        const seen = [1, -1].map((side) => { const p = roadBehind(-3, side * 2); return film.shows(p.x, p.y, p.z); });
        if (Math.abs(fold) > 0.1) { tight++; if (seen[fold < 0 ? 0 : 1]) inner++; } else { easy++; if (seen[0] && seen[1]) both++; }
      });
      if (tight) expect(inner / tight, `${name}: the road on the inner side of the trailer`).toBe(1);
      if (easy) expect(both / easy, `${name}: the road on both sides of the trailer`).toBeGreaterThan(0.8);
      expect(film.turned, `${name}: turns, degrees per second`).toBeLessThan(20);
      expect(film.pushed, `${name}: pushed, m/s^2`).toBeLessThan(8);
    }
  }, LONG_MS);

  it('goes back and up when the truck backs up, stays in line with the trailer, and shows where its end goes', () => {
    const film = start(2300);
    const end = () => roadBehind(0);
    const away = () => Math.hypot(film.place().x - end().x, film.place().z - end().z);
    const behind = () => { const p = roadBehind(4); return film.shows(p.x, p.y, p.z); };
    expect(away()).toBeCloseTo(hang.behind, 0);
    expect(film.place().y - end().y).toBeCloseTo(hang.above, 0);
    expect(behind()).toBe(false);
    let [seen, askew, fold, n] = [0, 0, 0, 0];
    drive(film, 20, (t, i) => { i.brake = t > 0.3 ? 1 : 0; i.steer = t < 3 ? 0 : 1; }, (t) => {
      if (t < 4) return;
      n++;
      if (behind()) seen++;
      const across = wrapAngle(yawOf(film.camera.getWorldDirection(new V())) - heading(truck.bodies[1]!));
      askew = Math.max(askew, Math.abs(across) * DEGREES);
      fold = Math.max(fold, Math.abs(truck.hitch.angle) * DEGREES);
    });
    expect(truck.dash.selector).toBe('R');
    expect(away()).toBeCloseTo(hang.behind + hang.backing.behind, 0);
    expect(film.place().y - end().y).toBeGreaterThan(hang.above + hang.backing.above - 0.5);
    expect(fold).toBeGreaterThan(60);
    expect(askew).toBeLessThan(8);
    expect(seen / n).toBeGreaterThan(0.9);
    expect(film.turned).toBeLessThan(15);
    expect(film.pushed).toBeLessThan(25);
    expect(furthestCorner(film)).toBeLessThan(0.85);
  }, LONG_MS);

  it('glides to the tractor when the trailer is left behind, looks over it on the way, and glides back', () => {
    const film = start(2300);
    const cab = () => { const { middle, height } = truck.bodies[0]!; return truck.object.localToWorld(new V(0, middle.y + height / 2, middle.z)); };
    truck.command('trailer');
    drive(film, 9, () => {});
    expect(truck.dash.truck!.trailer).toBe('off');
    expect(film.hidden(cab(), [truck.bodies[1]!]), 'the trailer hides the tractor').toBe(false);
    drive(film, 12, (_, i) => { i.throttle = truck.speed < 2 ? 0.4 : 0; }, () => {
      expect(film.hidden(cab(), [truck.bodies[1]!]), 'the trailer hides the tractor').toBe(false);
    });
    drive(film, 3, (_, i) => { i.brake = 1; });
    const { x, z } = point(truck.bodies[0]!, 0, 0, truck.views.chaseTarget.z);
    expect(Math.hypot(film.place().x - x, film.place().z - z) / chase.behind).toBeCloseTo(1, 1);
    expect(film.over()).toBeLessThan(hang.above - 2);

    // backs under the trailer again
    drive(film, 26, (t, i) => { i.brake = t > 0.5 && truck.speed > -1.4 && truck.dash.truck!.trailer === 'off' ? 1 : 0; });
    expect(truck.dash.truck!.trailer).toBe('on');
    drive(film, 4, (t, i) => { i.throttle = t > 0.5 ? 0.2 : 0; });
    const end = roadBehind(0);
    expect(Math.hypot(film.place().x - end.x, film.place().z - end.z) / hang.behind).toBeCloseTo(1, 1);
    expect(film.turned).toBeLessThan(30);
    expect(film.pushed).toBeLessThan(25);
  }, LONG_MS);

  it('stays calm when the truck folds or lies down on its side', () => {
    const turn = (x: number, y: number, z: number, angle: number) => new THREE.Quaternion().setFromAxisAngle(new V(x, y, z), angle);
    // how tractor and trailer turn, t seconds after it began
    const ways: Record<string, (t: number) => [THREE.Quaternion, THREE.Quaternion]> = {
      'the tractor swings round': (t) => [turn(0, 1, 0, 1.9 * smoothstep(0, 1.2, t)), turn(0, 1, 0, 0)],
      'the trailer passes the tractor': (t) => [turn(0, 1, 0, 0), turn(0, 1, 0, 1.4 * smoothstep(0, 2, t))],
      'both fall on their side': (t) => [turn(0, 0, 1, 1.6 * smoothstep(0, 1.2, t)), turn(0, 0, 1, 1.6 * smoothstep(0, 1, t))],
      'both roll over twice': (t) => [turn(0, 0, 1, 12.6 * smoothstep(0, 4, t)), turn(0, 0, 1, 12.6 * smoothstep(0, 4, t))],
    };
    for (const [name, way] of Object.entries(ways)) {
      const film = start(4000);
      const before = truck.bodies.map((b) => b.object.quaternion.clone());
      for (let k = 0; k < 60 * 6; k++) {
        way(k / 60).forEach((q, i) => truck.bodies[i]!.object.quaternion.copy(before[i]!).multiply(q));
        truck.bodies.forEach((b) => b.object.updateMatrixWorld(true));
        film.shoot();
      }
      expect(film.turned, `${name}: turns, degrees per second`).toBeLessThan(75);
      expect(film.pushed, `${name}: pushed, m/s^2`).toBeLessThan(40);
      expect(furthestCorner(film), name).toBeLessThan(0.95);
    }
  });

  it('never dips into a hill and keeps the truck in view, wherever the mouse drags it, and comes back', () => {
    const film = start(16500, 1, 11);
    const rnd = random(9);
    let [hidden, n] = [0, 0];
    drive(film, 60, byItself, (t) => {
      const dragging = (t * 60) % 300 < 60;
      film.look.dx = dragging ? (rnd() - 0.3) * 40 : 0;
      film.look.dy = dragging ? (rnd() - 0.5) * 14 : 0;
      expect(film.over()).toBeGreaterThan(1);
      const { middle, height } = truck.bodies[1]!;
      const [from, to] = [point(truck.bodies[1]!, 0, middle.y + height / 2, middle.z), film.place()];
      n++;
      if ([0.2, 0.35, 0.5, 0.65, 0.8, 0.95].some((share) => {
        const p = from.clone().lerp(to, share);
        return rig.ctx.ground.height(p.x, p.z, p.y) > p.y;
      })) hidden++;
    });
    expect(hidden / n).toBeLessThan(0.02);

    const across = () => Math.abs(wrapAngle(yawOf(film.camera.getWorldDirection(new V())) - heading(truck.bodies[1]!))) * DEGREES;
    Object.assign(film.look, { dx: 300, dy: 0 });
    drive(film, 1 / 60, byItself);
    film.look.dx = 0;
    drive(film, 0.5, byItself);
    expect(across()).toBeGreaterThan(40);
    drive(film, 6, byItself);
    expect(across()).toBeLessThan(30);
  }, LONG_MS);

  it('moves evenly at any frame rate and through origin jumps', () => {
    for (const fps of [30, 60, 144, 240]) {
      rig.put(22300, LANE, 0, 20);
      rig.autopilot.direction = 1;
      const film = new Film();
      const input = idle();
      const places: THREE.Vector3[] = [];
      for (let k = 0; k < fps * 3; k++) {
        rig.autodrive(1 / fps, input);
        if (k === fps * 2) rig.origin.focus(rig.x + 1024, rig.z, true);
        rig.car.present(rig.alpha, 0);
        film.shoot(1 / fps);
        const p = point(truck.bodies[1]!, 0, 0, 0);
        if (k > fps) places.push(film.onScreen(p.x, p.y, p.z));
      }
      let shake = 0;
      for (let k = 2; k < places.length; k++) {
        const [a, b, c] = [places[k - 2]!, places[k - 1]!, places[k]!];
        shake = Math.max(shake, Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y) * 540); // pixels at 1080p
      }
      expect(shake, `${fps} fps`).toBeLessThan(1.5);
    }
  });
});

describe('looking back in the truck', () => {
  it('from behind, goes ahead of the truck at once and shows all of it, and the road behind over its roof', () => {
    const film = start(2300);
    const before = film.camera.position.clone();
    film.look.back = true;
    film.shoot();
    expect(truck.object.worldToLocal(film.camera.position.clone()).z).toBeGreaterThan(10);
    expect(furthestCorner(film)).toBeLessThan(0.9);
    for (const behind of [40, 80, 150]) {
      const p = roadBehind(behind);
      expect(film.shows(p.x, p.y, p.z), `the road ${behind} m behind the trailer`).toBe(true);
    }
    expect(film.over()).toBeGreaterThan(2);
    film.look.back = false;
    film.shoot();
    expect(film.camera.position.distanceTo(before)).toBeLessThan(0.1);
  });

  it('from the hood, shows the road right behind the trailer, and without the trailer the plate and the kingpin that belongs in it', () => {
    const film = start(2300);
    film.cameras.mode = 'hood';
    film.look.back = true;
    film.shoot();
    for (const behind of [4, 20, 80]) {
      const p = roadBehind(behind);
      expect(film.shows(p.x, p.y, p.z), `the road ${behind} m behind the trailer`).toBe(true);
    }
    truck.command('trailer');
    drive(film, 9, () => {});
    drive(film, 9, (t, i) => { i.throttle = t < 4 ? 0.35 : 0; i.brake = t > 5 ? 1 : 0; });
    const at = truck.object.localToWorld(PLATE.clone()).project(film.camera);
    expect(Math.max(Math.abs(at.x), Math.abs(at.y)), 'the plate').toBeLessThan(1);
    const pin = truck.trailer.object.localToWorld(truck.trailer.pin.clone()).project(film.camera);
    expect(Math.max(Math.abs(pin.x), Math.abs(pin.y)), 'the kingpin').toBeLessThan(1);
    const way = film.camera.getWorldDirection(new V());
    expect(way.dot(new V(0, 0, -1).applyQuaternion(truck.object.quaternion))).toBeGreaterThan(0.8);
  }, LONG_MS);
});

describe('camera of the start screen', () => {
  it('shows the truck from the front while a vehicle is being chosen, and then goes behind it', () => {
    rig.put(16250, LANE);
    rig.autodrive(0.5, idle());
    const { camera, cameras } = new Film();
    const ahead = () => {
      cameras.update(1 / 60, truck);
      return truck.object.worldToLocal(camera.position.clone()).z;
    };
    expect(ahead()).toBeLessThan(-15);
    cameras.choosing = true;
    expect(ahead()).toBeGreaterThan(8);
    cameras.choosing = false;
    expect(ahead()).toBeLessThan(-15);
    // whatever the last view was
    cameras.mode = 'seat';
    cameras.choosing = true;
    expect(ahead()).toBeGreaterThan(8);
    expect(camera.near).toBe(0.1);
    cameras.choosing = false;
    expect(ahead()).toBeCloseTo(truck.views.driver.z, 1);
    expect(camera.near).toBeLessThan(0.05);
  });
});

describe('camera behind the car', () => {
  it('is still the one made for the car', async () => {
    const car = await Rig.create(rig.section);
    car.put(16250, LANE, 0, 12);
    const look = { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 };
    const input = { look, controls: new Controls(null), driving: true, flying: false, isHeld: () => false } as unknown as Input;
    const [one, other] = [new THREE.PerspectiveCamera(55, 16 / 9), new THREE.PerspectiveCamera(55, 16 / 9)];
    const [cameras, chaseCamera] = [new CameraRig(one, input, car.origin, car.ctx.ground), new ChaseCamera(car.origin, car.ctx.ground)];
    for (let k = 0; k < 120; k++) {
      car.autodrive(1 / 60, idle());
      cameras.update(1 / 60, car.car);
      chaseCamera.update(other, 1 / 60, car.car, new Wish(), k === 0);
      expect(one.position.distanceTo(other.position)).toBe(0);
    }
  });
});

describe('Spring', () => {
  it('goes to a new place without a jerk, never past it, and in the same way at any frame rate', () => {
    const after = (fps: number, seconds: number): number => {
      const spring = new Spring();
      for (let k = 0; k < fps * seconds; k++) {
        const last = spring.value;
        const now = spring.to(1, 4, 1 / fps, false);
        expect(now).toBeGreaterThan(last);
        expect(now).toBeLessThan(1);
        if (k === 0) expect(now, 'starts gently').toBeLessThan(10 / fps ** 2);
      }
      return spring.value;
    };
    expect(after(60, 0.5)).toBeCloseTo(after(240, 0.5), 6);
    expect(after(30, 1.5)).toBeGreaterThan(0.97);
    expect(new Spring().to(5, 1, 1 / 60, true)).toBe(5);
  });
});

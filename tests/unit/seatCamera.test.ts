/**
 * The view from the driver's seat, in the cabins of the models in public/models: what is in the picture, how the head moves, and that it
 * never gets into anything.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CameraRig } from '../../src/cameras/CameraRig';
import { SeatCamera } from '../../src/cameras/SeatCamera';
import { Sights } from '../../src/cameras/Sights';
import { Wish } from '../../src/cameras/Wish';
import type { DialName } from '../../src/config/controls';
import { PHYSICS } from '../../src/config/physics';
import { clamp } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import { Controls } from '../../src/input/Controls';
import type { Input, Look } from '../../src/input/Input';
import type { Ground } from '../../src/map/Ground';
import { createTruck } from '../../src/vehicles/Truck';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { nearestInPicture, parked, trianglesNear, type Triangle } from './cabinModel';
import { isPlaceholder } from './ownModel';
import { idle, LANE, LONG_MS, Rig, SETUP_MS, TestSection } from './physicsRig';

const V = THREE.Vector3;
const DEGREES = 180 / Math.PI;
const FRAME = 1 / 60;
type Kind = 'car' | 'truck';
type Parked = Awaited<ReturnType<typeof parked>>;
/** Either has a slider of its own for the view. */
const VIEW = { car: 'seatView', truck: 'truckSeatView' } as const;
/** Windows from small to large, and unusual ones: very wide, and higher than wide. */
const WINDOWS = [[700, 420], [1024, 600], [1024, 768], [1280, 720], [2560, 1440], [3440, 1440], [5120, 1440], [600, 900]] as const;

const vehicles = {} as Record<Kind, Parked>;
beforeAll(async () => {
  for (const kind of ['car', 'truck'] as const) {
    vehicles[kind] = await parked(kind);
    giveNeedles(vehicles[kind], kind);
  }
}, SETUP_MS);

/** A dashboard without needles that turn gets four of them where they belong: ahead of the driver, their dials as far down as he can still see them through the wheel. */
function giveNeedles({ object, views }: Vehicle, kind: Kind): void {
  if (object.getObjectByName('needle_speed')) return;
  const [down, ahead, long] = kind === 'car' ? [0.27, 0.77, 0.045] : [0.42, 0.66, 0.055];
  for (const [name, left] of [['needle_speed', -0.11], ['needle_revs', 0.11]] as const) {
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.002, long, 0.001).translate(0, long / 2, 0));
    needle.name = name;
    needle.position.copy(views.driver).add(new V(left, -down, ahead));
    object.add(needle);
  }
}

/** A player in the seat of a vehicle that stands still, or does what `pull` says. */
class Seat {
  readonly look: Look = { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 };
  readonly controls = new Controls(null);
  readonly camera: THREE.PerspectiveCamera;
  readonly cameras: CameraRig;

  constructor(readonly vehicle: Parked, [width, height]: readonly [number, number] = [1280, 720], near = 0.1, dials: Partial<Record<DialName, number>> = {}) {
    for (const [name, value] of Object.entries(dials)) this.controls.turn(name as DialName, value);
    this.camera = new THREE.PerspectiveCamera(60, width / height, near, 1000);
    const input = { look: this.look, controls: this.controls, driving: true, flying: false } as unknown as Input;
    this.cameras = new CameraRig(this.camera, input, new FloatingOrigin(), {} as Ground);
    this.cameras.mode = 'seat';
    vehicle.pull.set(0, 0, 0);
    this.cameras.update(FRAME, vehicle);
  }

  /** Lets time pass, while the vehicle is pushed with so many m/s^2. */
  wait(seconds: number, push = new V(), each: () => void = () => {}): this {
    for (let k = 0; k < Math.round(seconds / FRAME); k++) {
      this.vehicle.pull.addScaledVector(push, FRAME);
      this.cameras.update(FRAME, this.vehicle);
      this.look.dx = this.look.dy = 0;
      each();
    }
    return this;
  }

  /** The eyes, in the frame of the vehicle. */
  get eyes(): THREE.Vector3 {
    return this.vehicle.object.worldToLocal(this.camera.position.clone());
  }
  /** How far the view is turned to the left of straight ahead, and down, degrees. */
  get left(): number {
    const way = this.camera.getWorldDirection(new V());
    return Math.atan2(way.x, way.z) * DEGREES;
  }
  get down(): number {
    return -Math.asin(clamp(this.camera.getWorldDirection(new V()).y, -1, 1)) * DEGREES;
  }
  /** Where in the picture is what has such a name, or a material of that name: left, top, right and bottom, as shares of its size from the upper left. */
  boxOf(name: string): number[] {
    this.camera.updateMatrixWorld(true);
    const [across, down]: [number[], number[]] = [[], []];
    this.vehicle.object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const within = (p: THREE.Object3D | null): boolean => !!p && (p.name === name || within(p.parent));
      if (!within(o) && (o.material as THREE.Material).name !== name) return;
      const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
      for (let k = 0; k < at.count; k++) {
        const { x, y } = new V().fromBufferAttribute(at, k).applyMatrix4(o.matrixWorld).project(this.camera);
        across.push((1 + x) / 2);
        down.push((1 - y) / 2);
      }
    });
    return [Math.min(...across), Math.min(...down), Math.max(...across), Math.max(...down)];
  }
  /** Where a place on the vehicle is in the picture: -1 to 1 to the right and up, and z below 1 if it is ahead. */
  sees(x: number, y: number, z: number): THREE.Vector3 {
    this.camera.updateMatrixWorld(true);
    return new V(x, y, z).project(this.camera);
  }
}

/** The middle of what has this material. */
function middleOf(object: THREE.Object3D, material: RegExp): THREE.Vector3 | null {
  const box = new THREE.Box3();
  object.traverse((o) => { if (o instanceof THREE.Mesh && material.test((o.material as THREE.Material).name)) box.expandByObject(o); });
  return box.isEmpty() ? null : box.getCenter(new V());
}

/** Whether nothing but glass is between two places. */
function free(from: THREE.Vector3, to: THREE.Vector3, walls: readonly Triangle[]): boolean {
  const ray = new THREE.Ray(from, to.clone().sub(from).normalize());
  const hit = new V();
  return !walls.some((t) => ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.distanceTo(from) < to.distanceTo(from) - 0.02);
}

describe.each(['car', 'truck'] as const)("the driver's seat of the %s", (kind) => {
  it('shows the road and all of the gauges in every window, unless the player wants to see very little', () => {
    const gauges = lowestDial(vehicles[kind]);
    for (const size of WINDOWS) {
      for (const seatView of [40, 55, 65, 80]) {
        const seat = new Seat(vehicles[kind], size, 0.1, { [VIEW[kind]]: seatView });
        const { camera, eyes, down } = seat;
        const name = `${size.join(' x ')} with ${seatView} degrees`;
        const half = camera.fov / 2;
        expect(down + half, `${name}: the lowest dial is ${gauges.toFixed(0)} degrees down`).toBeGreaterThan(Math.min(gauges, 2 * half - 6));
        // the horizon straight ahead, with some sky over it, and the road from 20 m on
        expect(seat.sees(eyes.x, eyes.y, eyes.z + 1000).y, name).toBeLessThan(0.85);
        expect(Math.abs(seat.sees(eyes.x, 0, eyes.z + 20).y), name).toBeLessThan(0.7);
        // at least so wide that the dashboard fits in, and not so wide that the sides are stretched out of shape
        const across = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) * DEGREES;
        expect(across, name).toBeGreaterThan(63.9);
        expect(across, name).toBeLessThan(126.1);
        if (size[0] === 1280) expect(camera.fov, name).toBeCloseTo(seatView, 5);
      }
    }
  });

  it('has a slider of its own', () => {
    const fov = (dials: Partial<Record<DialName, number>>) => new Seat(vehicles[kind], [1280, 720], 0.1, dials).camera.fov;
    expect([fov({ seatView: 44 }), fov({ truckSeatView: 71 })].map(Math.round)).toEqual(kind === 'car' ? [44, 55] : [62, 71]);
  });

  it.runIf(kind === 'truck')('begins so wide that the mirror on the left door is in the picture, in a browser on an ordinary screen', () => {
    const glass = middleOf(vehicles[kind].object, /^mirror_left$/);
    if (!glass) return; // a model of your own may do without
    for (const size of [[1366, 657], [1536, 730], [1920, 950]] as const) {
      expect(new Seat(vehicles[kind], size).sees(...glass.toArray()).x, size.join(' x ')).toBeGreaterThan(-1);
    }
  });

  it('knows where the gauges, the screens and the mirrors are in the picture while the driver looks ahead', () => {
    const vehicle = vehicles[kind];
    const sights = new Sights(vehicle);
    const names = new Set<string>();
    for (const size of [[1280, 720], [2560, 1080], [700, 420], [600, 900]] as const) {
      for (const seatView of [35, 55, 80]) {
        const seat = new Seat(vehicle, size, 0.1, { [VIEW[kind]]: seatView });
        for (const { name, left, top, right, bottom } of sights.ahead(seat.camera)) {
          names.add(name);
          const box = seat.boxOf(name);
          const what = `${name}, ${size.join(' x ')}, ${seatView} degrees`;
          if (name.startsWith('road_')) { // the lane ahead, near by and up to the horizon
            for (const ahead of name === 'road_0' ? [20] : [40, 300]) {
              const { x, y } = new V(vehicle.views.driver.x, 0, ahead).project(seat.camera);
              const [across, down] = [(1 + x) / 2, (1 - y) / 2];
              expect(left < across && across < right && top < down && down < bottom, what).toBe(true);
              if (ahead === 300) expect(down - top, what).toBeLessThan(0.02);
            }
          } else if (name.startsWith('needle_')) { // the dial is round it, and little larger
            expect(left < box[0]! && top < box[1]! && right > box[2]! && bottom > box[3]!, what).toBe(true);
            expect(right - left, what).toBeLessThan(3.2 * Math.hypot(box[2]! - box[0]!, (box[3]! - box[1]!) / seat.camera.aspect));
          } else [left, top, right, bottom].forEach((v, i) => expect(v, what).toBeCloseTo(box[i]!, 3));
        }
      }
    }
    expect([...names], 'the speedometer and the road at least').toEqual(expect.arrayContaining(['needle_speed', 'road_0', 'road_1']));
    // those of a car of your own may be further to the side
    if (isPlaceholder(kind === 'car' ? 'sedan' : 'tractor')) expect([...names].some((name) => name.startsWith('mirror_left'))).toBe(true);
  });

  it('knows a dial whatever the axes of its needle are, and that a needle with its origin somewhere else has none', () => {
    const { views: { driver }, ...rest } = vehicles[kind];
    const camera = new THREE.PerspectiveCamera(55, 16 / 9);
    /** A needle that looks the same however its object is turned and moved. */
    const seen = (turned: THREE.Euler, moved = new V()) => {
      const needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.001).translate(0, 0.025, 0));
      needle.name = 'needle_speed';
      needle.rotation.copy(turned);
      needle.geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(turned).invert().multiply(new THREE.Matrix4().makeTranslation(moved.clone().negate())));
      needle.position.copy(driver).add(new V(0.1, -0.25, 0.7)).add(moved);
      const sights = new Sights({ ...rest, views: { driver }, object: new THREE.Group().add(needle) } as unknown as Vehicle);
      return { tip: sights.tip(0.3), places: sights.ahead(camera).filter(({ name }) => !name.startsWith('road_')) };
    };
    const [usual, other] = [seen(new THREE.Euler()), seen(new THREE.Euler(1.2, 0.7, 2))];
    expect(usual.places).toHaveLength(1);
    expect(other.tip).toBeCloseTo(usual.tip, 6);
    for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(other.places[0]![side], side).toBeCloseTo(usual.places[0]![side], 6);
    expect(seen(new THREE.Euler(), new V(-0.4, -0.9, 0.6))).toEqual({ tip: seen(new THREE.Euler(), new V(9, 0, 0)).tip, places: [] });
    expect(usual.tip).toBeGreaterThan(seen(new THREE.Euler(), new V(9, 0, 0)).tip);
  });

  it('knows where the mirrors on the doors are while the driver looks to the side', () => {
    const vehicle = { ...vehicles[kind], object: vehicles[kind].object.clone() } as Parked;
    const sights = new Sights(vehicle);
    vehicle.object.position.set(120, 4, -35);
    vehicle.object.rotation.set(0.05, 2.2, 0.02);
    vehicle.object.updateMatrixWorld(true);
    for (const [x, side] of [[-1, 'left'], [1, 'right']] as const) {
      const seat = new Seat(vehicle);
      expect(sights.doors(seat.camera), 'straight ahead').toEqual([]);
      seat.look.x = x;
      seat.wait(0.5);
      const doors = sights.doors(seat.camera);
      if (middleOf(vehicle.object, new RegExp(`^mirror_${side}$`))) expect(doors.map(({ name }) => name), side).toContain(`mirror_${side}`);
      for (const { name, left, top, right, bottom } of doors) {
        expect(name).toMatch(/^mirror_(left|right)(_wide)?$/);
        [left, top, right, bottom].forEach((v, i) => expect(v, name).toBeCloseTo(seat.boxOf(name)[i]!, 3));
      }
    }
  });

  it('brings the mirror on either door into view with a full glance, and comes back softly', () => {
    const { object } = vehicles[kind];
    for (const size of WINDOWS) {
      const turned: number[] = [];
      for (const side of [1, -1] as const) {
        const seat = new Seat(vehicles[kind], size);
        const mirror = middleOf(object, side > 0 ? /^mirror_left(_wide)?$/ : /^mirror_right(_wide)?$/) ?? beside(vehicles[kind], side);
        const start = seat.left;
        seat.look.x = -side;
        let last = start;
        seat.wait(0.5, undefined, () => { // straight there, and never beyond
          expect((seat.left - last) * side).toBeGreaterThan(-1e-6);
          last = seat.left;
        });
        const at = seat.sees(mirror.x, mirror.y, mirror.z);
        const name = `${size.join(' x ')}, ${side > 0 ? 'left' : 'right'}`;
        expect(at.z, name).toBeLessThan(1);
        expect(-at.x * side, `${name}: beyond the middle of the picture, so that the road stays in it for longer`).toBeGreaterThan(0.1);
        expect(-at.x * side, name).toBeLessThan(0.45);
        expect(Math.abs(at.y), name).toBeLessThan(0.45);
        turned.push(Math.abs(last - start));

        seat.look.x = 0;
        seat.wait(0.25);
        expect(Math.abs(seat.left - start) / Math.abs(last - start), 'most of the way back after a quarter of a second').toBeLessThan(0.3);
        seat.wait(0.6, undefined, () => expect((seat.left - start) * side, 'and not beyond').toBeGreaterThan(-1e-6));
        expect(seat.left).toBeCloseTo(start, 0);
      }
      expect(turned[1]!, `${size.join(' x ')}: the mirror on the right is further round`).toBeGreaterThan(turned[0]! + 8);
    }
  });

  it('nods, and follows the mouse', () => {
    const seat = new Seat(vehicles[kind]);
    const { left, down } = seat;
    seat.look.y = 1;
    expect(seat.wait(0.5).down).toBeLessThan(down - 15);
    seat.look.y = -1;
    expect(seat.wait(0.6).down).toBeGreaterThan(down + 15);
    seat.look.y = 0;
    expect(seat.wait(0.8).down).toBeCloseTo(down, 0);
    Object.assign(seat.look, { dx: 100, dy: 50, held: true });
    seat.wait(0.5);
    expect(seat.left).toBeCloseTo(left - 100 * 0.0045 * DEGREES, 1);
    expect(seat.down).toBeCloseTo(down + 50 * 0.0045 * DEGREES, 1);
    seat.look.dx = 1e5; // however far it is dragged, nobody turns his head right round
    expect(seat.wait(0.1).left).toBeGreaterThan(-120);
  });

  it('is never inside anything, and nothing of the cabin is cut open, wherever the driver looks and whatever the vehicle does', () => {
    const vehicle = vehicles[kind];
    const { views } = vehicle;
    const walls = new Set([...trianglesNear(vehicle.object, views.driver, 1.1), ...trianglesNear(vehicle.object, views.back.at, 1.1)]);
    const near = [...walls];
    const pushes = [new V(), ...[0, 1, 2].flatMap((i) => [9.8, -9.8].map((g) => new V().setComponent(i, g)))];
    const extreme: { size: readonly [number, number]; seatView: number }[] = [{ size: [1280, 720], seatView: 80 }, { size: [3840, 1080], seatView: 55 }];
    for (const { size, seatView } of extreme) {
      for (const push of pushes) {
        const seat = new Seat(vehicle, size, 0.1, { [VIEW[kind]]: seatView, headMovement: 1 });
        const check = (what: string) => {
          seat.camera.updateMatrixWorld(true);
          const nearest = nearestInPicture(seat.camera, near);
          expect(nearest.depth, `${kind}: ${nearest.what}, ${what}, pushed ${push.toArray()}, ${size.join(' x ')}`).toBeGreaterThan(seat.camera.near * 1.5);
        };
        seat.wait(0.5, push);
        for (const yaw of [0, 0.6, 1.2, 2, -0.6, -1.2, -2]) {
          for (const pitch of [-0.6, 0, 0.75]) {
            seat.cameras.snap();
            seat.wait(FRAME);
            Object.assign(seat.look, { dx: -yaw / 0.0045, dy: pitch / 0.0045, held: true });
            seat.wait(0.4, push);
            check(`looking ${yaw} to the left and ${pitch} down`);
          }
        }
        // turning round to look back, and to the front again
        seat.cameras.snap();
        let step = 0;
        for (const back of [true, false]) {
          seat.look.back = back;
          seat.wait(0.8, push, () => { if (++step % 4 === 0) check(`${(step * FRAME).toFixed(2)} s after turning round`); });
        }
      }
    }
  }, LONG_MS);

  it('has all of the cabin in one piece with the usual field of view in a browser without precise depth, too', () => {
    const vehicle = vehicles[kind];
    const { views } = vehicle;
    const near = [...new Set([...trianglesNear(vehicle.object, views.driver, 1.1), ...trianglesNear(vehicle.object, views.back.at, 1.1)])];
    const seat = new Seat(vehicle, [1280, 720], 0.4);
    expect(seat.camera.near).toBeLessThan(0.2);
    for (const push of [new V(), new V(3, 0, 0), new V(-3, 0, 0), new V(0, 0, 3), new V(0, 0, -5)]) {
      for (const yaw of [0, 0.6, 1.2, 1.9, -0.6, -1.2, -1.9]) {
        for (const pitch of [-0.4, 0, 0.6]) {
          seat.cameras.snap();
          seat.wait(FRAME);
          Object.assign(seat.look, { dx: -yaw / 0.0045, dy: pitch / 0.0045, held: true });
          seat.wait(0.4, push);
          seat.camera.updateMatrixWorld(true);
          const nearest = nearestInPicture(seat.camera, near);
          expect(nearest.depth, `${nearest.what}, looking ${yaw} to the left and ${pitch} down, pushed ${push.toArray()}`).toBeGreaterThan(seat.camera.near);
        }
      }
    }
  }, LONG_MS);

  it('turns round to look back past the headrest or out of the window, without touching anything on the way', () => {
    const vehicle = vehicles[kind];
    const { object, views } = vehicle;
    const walls = trianglesNear(object, new V(0, 1.5, 0), 12);
    const near = walls.filter((t) => [t.a, t.b, t.c].some((p) => p.distanceTo(views.driver) < 1.6 || p.distanceTo(views.back.at) < 1.6));
    const triangle = new THREE.Triangle();
    const nearest = new V();
    const seat = new Seat(vehicle);
    const { left } = seat;
    const distances: number[] = [];
    let turned = left;
    seat.look.back = true;
    seat.wait(0.9, undefined, () => {
      const { eyes } = seat;
      distances.push(Math.min(...near.map((t) => triangle.set(t.a, t.b, t.c).closestPointToPoint(eyes, nearest).distanceTo(eyes))));
      const angle = Math.atan2(Math.sin((seat.left - turned) / DEGREES), Math.cos((seat.left - turned) / DEGREES)) * DEGREES;
      expect(angle * Math.sign(views.back.turn), 'keeps turning the same way').toBeGreaterThan(-1e-6);
      turned += angle;
      if (Math.abs(turned - left) > 100) expect(eyes.distanceTo(views.back.at), 'he leans over before he looks back').toBeLessThan(0.12);
    });
    expect(Math.min(...distances), 'the nearest that anything comes to the eyes, metres').toBeGreaterThan(0.12);
    expect(Math.abs(turned - left)).toBeGreaterThan(160);
    expect(seat.eyes.distanceTo(views.back.at)).toBeLessThan(0.02);
    expect(seat.cameras.leaning).toBe(kind === 'truck');

    // the road behind: in a car through the rear window, in a truck beside the trailer, with the ground where its last wheels are
    const [x, z] = kind === 'car' ? [0, -25] : [2.2, -16];
    const road = new V(x, 0, z);
    const at = seat.sees(x, 0, z);
    expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBeLessThan(0.9);
    expect(free(seat.eyes, road, walls), 'the road behind can be seen').toBe(true);

    seat.look.back = false;
    seat.wait(0.9);
    expect(seat.left).toBeCloseTo(left, 0);
    expect(seat.eyes.distanceTo(views.driver)).toBeLessThan(0.01);
    expect(seat.cameras.leaning).toBe(false);
  });
});

/** How far down the lowest edge of the dials is, degrees, from the needles. */
function lowestDial({ object, views }: Vehicle): number {
  let lowest = 0;
  object.traverse((o) => {
    if (!o.name.startsWith('needle_')) return;
    const pin = o.getWorldPosition(new V());
    const box = new THREE.Box3().setFromObject(o);
    const long = Math.max(box.max.distanceTo(pin), box.min.distanceTo(pin));
    const [down, ahead] = [views.driver.y - (pin.y - long), Math.hypot(pin.x - views.driver.x, pin.z - views.driver.z)];
    lowest = Math.max(lowest, Math.atan2(down, ahead) * DEGREES);
  });
  return lowest;
}

/** Where a mirror hangs on a vehicle whose model has none that work. */
function beside(vehicle: Vehicle, side: 1 | -1): THREE.Vector3 {
  const { driver } = vehicle.views;
  return new V(side * (vehicle.bodies[0]!.width / 2 + 0.1), driver.y - 0.2, driver.z + 0.6);
}

describe.each(['suv', 'open4x4'] as const)("the driver's seat of the %s", (id) => {
  it.skipIf(!isPlaceholder(id))('has the whole height of the map in the picture, with the time and the mile along its lower edge', async () => {
    const vehicle = await parked(id);
    const { camera } = new Seat(vehicle);
    camera.updateMatrixWorld();
    const { mass, wheels } = PHYSICS[id];
    const lower = new V(0, (-9.81 * mass) / 4 / wheels.spring, 0); // its tires give a little, and the model stands that much lower than the eyes know
    const places: THREE.Vector3[] = [];
    vehicle.object.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).name !== 'screen') return;
      const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
      for (let k = 0; k < at.count; k++) places.push(new V().fromBufferAttribute(at, k).applyMatrix4(o.matrixWorld).add(lower).project(camera));
    });
    expect(places.length).toBeGreaterThan(3);
    expect(Math.min(...places.map(({ y }) => y)), 'the lower edge of the picture is at -1').toBeGreaterThan(-1);
  });
});

describe("the driver's head", () => {
  /**
   * Lets a vehicle be pushed about: by how much at time t, m/s^2 to the left, up and ahead, and how it turns. Tells where the head is, every
   * tenth of a second or at every frame that comes at such a moment.
   */
  function shake(fps: number, dial: number, push: (t: number) => [number, number, number], pose: (t: number) => { pitch: number; roll: number; turning: number }, seconds = 4) {
    const { driver } = PHYSICS.sedan.views;
    const object = new THREE.Group();
    const [speed, spin] = [new V(0, 0, 20), new V()];
    const vehicle = {
      object, speed: 20, bodies: [{ object, width: 1.85, rigid: { linvel: () => speed, angvel: () => spin } }],
      views: { driver: new V(...driver as [number, number, number]), back: { at: new V(), turn: 3, down: 0 } }, dash: {},
    } as unknown as Vehicle;
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.035, 1000);
    const seat = new SeatCamera();
    const wish = new Wish();
    const rows: { t: number; at: THREE.Vector3; way: THREE.Quaternion; horizon: number }[] = [];
    /** Speed at time t, worked out finely, so that it is the same whatever the frame rate. */
    let done = 0;
    const until = (t: number) => { for (; done < t - 1e-9; done += 1e-3) speed.add(new V(...push(done + 5e-4)).multiplyScalar(1e-3)); };
    for (let k = 0; k <= seconds * fps; k++) {
      const t = k / fps;
      until(t);
      const { pitch, roll, turning } = pose(t);
      spin.set(0, turning, 0);
      object.quaternion.setFromEuler(new THREE.Euler(-pitch, 0, roll));
      object.updateMatrixWorld(true);
      seat.update(camera, 1 / fps, vehicle, wish, dial, k === 0);
      camera.updateMatrixWorld(true);
      if (Math.abs(t * 10 - Math.round(t * 10)) < 1e-6) {
        rows.push({ t: Math.round(t * 10), at: object.worldToLocal(camera.position.clone()).sub(vehicle.views.driver), way: camera.quaternion.clone(), horizon: camera.getWorldDirection(new V()).y });
      }
    }
    return rows;
  }
  const level = () => ({ pitch: 0, roll: 0, turning: 0 });

  it('gives way by a few centimetres to brakes, throttle and bends, and comes back without swinging', () => {
    const braking = shake(120, 0.5, (t) => [0, 0, t > 0.5 && t < 2 ? -5 : 0], level);
    const most = Math.max(...braking.map((r) => r.at.z));
    expect(most, 'forwards').toBeGreaterThan(0.015);
    expect(most).toBeLessThan(0.04);
    expect(Math.min(...braking.map((r) => r.at.z)), 'and never beyond its place').toBeGreaterThan(-0.001);
    expect(braking.at(-1)!.at.length()).toBeLessThan(0.001);
    expect(shake(120, 0.5, (t) => [0, 0, t > 0.5 ? 3 : 0], level).at(-1)!.at.z, 'backwards').toBeLessThan(-0.01);
    expect(shake(120, 0.5, (t) => [t > 0.5 ? 4 : 0, 0, 0], level).at(-1)!.at.x, 'a bend to the left pushes it to the right').toBeLessThan(-0.015);
    // a blow is no reason to leave the seat
    for (const blow of [[300, 0, 0], [0, 300, 0], [0, 0, -300]] as [number, number, number][]) {
      expect(Math.max(...shake(60, 1, (t) => (t > 0.5 && t < 0.55 ? blow : [0, 0, 0]), level).map((r) => r.at.length()))).toBeLessThan(0.0701);
    }
  });

  it('keeps the eyes on a steady horizon while the cabin pitches and leans on bumps, however little the head may move, and follows a long slope', () => {
    const swing = (t: number) => ({ pitch: 0.02 * Math.sin(2 * Math.PI * 1.6 * t), roll: 0.02 * Math.sin(2 * Math.PI * 1.6 * t + 1), turning: 0 });
    /** How far the horizon goes up and down, and how far it tilts, radians. Eyes that are bolted to the cabin would see 0.04 of both. */
    const restless = (dial: number) => {
      const rows = shake(120, dial, () => [0, 0, 0], swing).slice(15);
      const range = (list: number[]) => Math.max(...list) - Math.min(...list);
      return [range(rows.map((r) => Math.asin(r.horizon))), range(rows.map((r) => Math.asin(new V(1, 0, 0).applyQuaternion(r.way).y)))];
    };
    const usual = restless(0.5);
    for (const dial of [0, 0.1, 0.25, 1]) {
      restless(dial).forEach((value, i) => {
        expect(value, `dial at ${dial}`).toBeLessThan(0.012);
        expect(value, `dial at ${dial}`).toBeCloseTo(usual[i]!, 6);
      });
    }
    const slope = (dial: number) => {
      const rows = shake(120, dial, () => [0, 0, 0], (t) => ({ pitch: t > 0.5 ? 0.1 : 0, roll: 0, turning: 0 }), 4).map((r) => Math.asin(r.horizon));
      return rows.at(-1)! - rows[0]!;
    };
    for (const dial of [0, 0.5]) expect(slope(dial)).toBeCloseTo(0.1, 3);
  });

  it('looks a little into a bend, but not while backing up', () => {
    const ahead = (dial: number) => {
      const way = new V(0, 0, -1).applyQuaternion(shake(120, dial, () => [0, 0, 0], () => ({ pitch: 0, roll: 0, turning: 0.3 })).at(-1)!.way);
      return Math.atan2(way.x, way.z) * DEGREES;
    };
    expect(ahead(0.5)).toBeGreaterThan(3);
    expect(ahead(0.5)).toBeLessThan(10);
    expect(Math.abs(ahead(0)), 'with the head still').toBeLessThan(1e-6);
  });

  it('does the same at 20 and at 144 frames a second', () => {
    const push = (t: number): [number, number, number] => [2 * Math.sin(3 * t), Math.sin(9 * t), -4 * Math.sin(1.7 * t) ** 3];
    const pose = (t: number) => ({ pitch: 0.03 * Math.sin(4 * t), roll: 0.04 * Math.sin(3 * t), turning: 0.2 * Math.sin(1.2 * t) });
    const [slow, fast, usual] = [20, 144, 60].map((fps) => shake(fps, 1, push, pose, 12)) as [ReturnType<typeof shake>, ReturnType<typeof shake>, ReturnType<typeof shake>];
    for (const [rows, apart, askew] of [[slow, 0.005, 0.5], [usual, 0.002, 0.2]] as const) {
      const pairs = rows.flatMap((r) => fast.filter((f) => f.t === r.t).map((f) => [r, f] as const));
      expect(pairs.length).toBeGreaterThan(20);
      expect(Math.max(...pairs.map(([r, f]) => r.at.distanceTo(f.at))), 'metres').toBeLessThan(apart);
      expect(Math.max(...pairs.map(([r, f]) => r.way.angleTo(f.way))) * DEGREES, 'degrees').toBeLessThan(askew);
    }
  });
});

describe('at a steady 55 mph', () => {
  it.each(['car', 'truck'] as const)('neither the cabin nor the horizon trembles in the %s', async (kind) => {
    const section = (await TestSection.read()).loadAll();
    const rig = await Rig.create(section, kind === 'car' ? undefined : (physics, ctx) => createTruck(physics, ctx, 'full'));
    for (const fps of [20, 60, 75, 144]) {
      rig.put(22300, LANE, 0, 24.6);
      rig.autopilot.direction = 1;
      const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.035, 1e5);
      const seat = new SeatCamera();
      const input = idle();
      /** A place on the dashboard, and one on the horizon, in pixels of a picture that is 1080 high. */
      const [dash, far]: THREE.Vector3[][] = [[], []];
      for (let k = 0; k < fps * 4; k++) {
        rig.autodrive(1 / fps, input);
        if (k === fps * 3) { // the origin jumps
          rig.origin.focus(rig.x + 1024, rig.z, true);
          rig.car.present(rig.alpha, 0);
        }
        seat.update(camera, 1 / fps, rig.car, new Wish(), 0.5, k === 0);
        camera.updateMatrixWorld(true);
        if (k < fps * 2) continue;
        const { x, y, z } = rig.car.views.driver;
        const ahead = new V(0, 0, 1).applyQuaternion(rig.car.object.quaternion).setY(0).setLength(5000);
        dash!.push(rig.car.object.localToWorld(new V(x, y - 0.27, z + 0.7)).project(camera).multiplyScalar(540));
        far!.push(camera.position.clone().add(ahead).project(camera).multiplyScalar(540));
      }
      expect(rig.car.speed).toBeGreaterThan(22);
      for (const [name, list, most] of [['dashboard', dash!, 0.5], ['horizon', far!, 0.1]] as const) {
        let shake = 0;
        for (let k = 2; k < list.length; k++) {
          const [a, b, c] = [list[k - 2]!, list[k - 1]!, list[k]!];
          shake = Math.max(shake, Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y));
        }
        expect(shake, `${name} at ${fps} frames a second, pixels`).toBeLessThan(most);
      }
    }
  }, LONG_MS);
});

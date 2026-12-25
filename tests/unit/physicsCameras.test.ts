import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CameraRig, VIEWS, type CameraMode } from '../../src/cameras/CameraRig';
import type { Action, DialName } from '../../src/config/controls';
import { random, wrapAngle } from '../../src/core/math';
import { Controls } from '../../src/input/Controls';
import type { Input } from '../../src/input/Input';
import { idle, LANE, LONG_MS, Rig, SETUP_MS, TestSection } from './physicsRig';

let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

/** The parts of Input the cameras read, without a browser. */
function fakeInput() {
  const held = new Set<Action>();
  return {
    held, look: { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 }, controls: new Controls(null), driving: true, flying: false,
    isHeld: (a: Action) => held.has(a),
  };
}
function setUp() {
  const input = fakeInput();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  return { input, camera, cameras: new CameraRig(camera, input as unknown as Input, rig.origin, rig.ctx.ground) };
}
const groundUnder = (c: THREE.Camera) =>
  rig.ctx.ground.height(rig.origin.toMapX(c.position.x), rig.origin.toMapZ(c.position.z), c.position.y);

/** Where the car appears in the picture: x and y from -1 to 1. */
function onScreen(camera: THREE.PerspectiveCamera): THREE.Vector3 {
  camera.updateMatrixWorld(true);
  return rig.car.object.position.clone().project(camera);
}

describe('chase camera', () => {
  it('stays above the ground with a clear view of the car through all the bends, however the mouse drags it', () => {
    const { input, camera, cameras } = setUp();
    const rnd = random(5);
    for (const way of [1, -1] as const) {
      rig.put(way > 0 ? 14400 : 18600, LANE * way, way > 0 ? 0 : Math.PI, 12);
      rig.autopilot.direction = way;
      cameras.snap();
      const drive = idle();
      let hidden = 0;
      let frames = 0;
      for (let k = 0; k < 60 * 180; k++) {
        rig.autodrive(1 / 60, drive);
        const dragging = way < 0 && k % 400 < 60;
        input.look.dx = dragging ? (rnd() - 0.3) * 40 : 0;
        input.look.dy = dragging ? (rnd() - 0.55) * 14 : 0;
        cameras.update(1 / 60, rig.car);
        frames++;
        expect(camera.position.y - groundUnder(camera), `at frame ${k}`).toBeGreaterThan(0.4);
        const car = rig.car.object.position;
        for (let t = 0.3; t < 1; t += 0.14) {
          const [x, y, z] = [0, 1, 2].map((i) => car.getComponent(i) + (i === 1 ? 0.8 * (1 - t) : 0) + (camera.position.getComponent(i) - car.getComponent(i)) * t) as [number, number, number];
          if (rig.ctx.ground.height(rig.origin.toMapX(x), rig.origin.toMapZ(z), y) > y) { hidden++; break; }
        }
      }
      expect(hidden / frames).toBeLessThan(way > 0 ? 0.001 : 0.02);
    }
  }, LONG_MS);

  it('keeps the whole car in the picture, turns towards bends and comes back after a drag', () => {
    const { input, camera, cameras } = setUp();
    rig.put(15040, LANE, 0, 12); // into the 57 m radius left-hander at Hurricane Point
    rig.autopilot.direction = 1;
    cameras.snap();
    const drive = idle();
    let furthest = 0;
    let seen = 0;
    for (let k = 0; k < 60 * 9; k++) {
      rig.autodrive(1 / 60, drive);
      cameras.update(1 / 60, rig.car);
      const at = onScreen(camera);
      expect(Math.abs(at.x)).toBeLessThan(0.45);
      expect(at.y).toBeGreaterThan(-0.75);
      expect(at.y).toBeLessThan(0);
      if (Math.abs(at.x) > Math.abs(furthest)) furthest = at.x;
      const bend = rig.road.at(rig.road.locate(rig.x, rig.z)!.s).curvature;
      if (bend < -1 / 90) { seen++; expect(at.x).toBeGreaterThan(-0.02); } // bending left: the car sits right of the middle
    }
    expect(seen).toBeGreaterThan(60);
    expect(Math.abs(furthest)).toBeGreaterThan(0.03);

    input.look.dx = 300;
    cameras.update(1 / 60, rig.car);
    input.look.dx = 0;
    const view = () => camera.getWorldDirection(new THREE.Vector3()).dot(new THREE.Vector3(0, 0, 1).applyQuaternion(rig.car.object.quaternion));
    rig.autodrive(1 / 60, drive);
    cameras.update(1 / 60, rig.car);
    expect(view()).toBeLessThan(0.5);
    // it stays for as long as the button is held, and comes back afterwards
    input.look.held = true;
    for (let k = 0; k < 60 * 4; k++) { rig.autodrive(1 / 60, drive); cameras.update(1 / 60, rig.car); }
    expect(view()).toBeLessThan(0.5);
    input.look.held = false;
    for (let k = 0; k < 60 * 5; k++) { rig.autodrive(1 / 60, drive); cameras.update(1 / 60, rig.car); }
    expect(view()).toBeGreaterThan(0.9);
  });

  it('does not whip round when the car rolls over, or lands on its wheels facing another way', () => {
    const spin = (x: number, y: number, z: number, angle: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(x, y, z).normalize(), angle);
    const three = (k: number) => (k < 240 ? (k / 60) * 5 : 20); // times round in four seconds
    const ways: Record<string, (k: number) => THREE.Quaternion> = {
      sideways: (k) => spin(0, 0, 1, three(k)),
      'head over heels': (k) => spin(1, 0, 0, three(k)),
      askew: (k) => spin(0.6, 0.1, 0.8, three(k)),
      'lands facing back': (k) => spin(0, 1, 0, 2.6 * Math.min(1, k / 30)).multiply(spin(0, 0, 1, k < 30 ? Math.min(1.7, k * 0.2) : 0)),
    };
    for (const [name, way] of Object.entries(ways)) {
      const { camera, cameras } = setUp();
      rig.put(4000, LANE, 0, 0);
      cameras.snap();
      cameras.update(1 / 60, rig.car);
      const start = rig.car.object.quaternion.clone();
      const before = new THREE.Vector3();
      const now = new THREE.Vector3();
      let fastest = 0;
      for (let k = 0; k < 60 * 6; k++) {
        rig.car.object.quaternion.copy(start).multiply(way(k));
        camera.getWorldDirection(before).setY(0).normalize();
        cameras.update(1 / 60, rig.car);
        camera.getWorldDirection(now).setY(0).normalize();
        fastest = Math.max(fastest, now.angleTo(before) * 60);
      }
      expect(fastest, name).toBeLessThan(4.2);
      expect(Math.abs(onScreen(camera).x)).toBeLessThan(0.5);
    }
  });

  it('shows even motion at any frame rate and through origin jumps', () => {
    for (const fps of [30, 60, 75, 144, 240]) {
      const { camera, cameras } = setUp();
      rig.put(22300, LANE, 0, 20);
      rig.autopilot.direction = 1;
      cameras.snap();
      const drive = idle();
      const places: THREE.Vector3[] = [];
      for (let k = 0; k < fps * 3; k++) {
        const [x, z] = [rig.x, rig.z];
        rig.autodrive(1 / fps, drive);
        const step = Math.hypot(rig.x - x, rig.z - z) * fps; // speed as it looks on screen
        if (k > fps) expect(Math.abs(step / rig.car.speed - 1), `uneven steps at ${fps} fps`).toBeLessThan(0.03);
        if (k === fps * 2) rig.origin.focus(rig.x + 1024, rig.z, true);
        rig.car.present(rig.alpha, 0);
        cameras.update(1 / fps, rig.car);
        if (k > fps) places.push(onScreen(camera).clone());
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

describe('cameras on the car', () => {
  it('ride with it and look where it goes', () => {
    const { camera, cameras } = setUp();
    rig.put(16000, LANE, 0, 10);
    for (const [mode, place] of [['hood', rig.car.views.hood], ['seat', rig.car.views.driver]] as const) {
      cameras.mode = mode;
      cameras.update(1 / 60, rig.car);
      const local = rig.car.object.worldToLocal(camera.position.clone());
      expect(local.distanceTo(place), mode).toBeLessThan(0.01);
      const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.car.object.quaternion);
      expect(camera.getWorldDirection(new THREE.Vector3()).dot(ahead), mode).toBeGreaterThan(0.99);
    }
  });

  it('take turns with the others when the camera key is pressed', () => {
    const { cameras } = setUp();
    const seen = VIEWS.map(() => { const { mode } = cameras; cameras.next(); return mode; });
    expect(seen).toEqual(['chase', 'seat', 'hood', 'orbit']);
    expect(cameras.mode).toBe('chase');
  });
});

describe('looking around on the hood and behind the car', () => {
  /** Which way the view points, seen from the car: degrees to the left of straight ahead, and down from level. */
  function way(camera: THREE.Camera): { left: number; down: number } {
    const d = camera.getWorldDirection(new THREE.Vector3());
    const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.car.object.quaternion);
    return { left: (wrapAngle(Math.atan2(d.x, d.z) - Math.atan2(nose.x, nose.z)) * 180) / Math.PI, down: (-Math.asin(d.y) * 180) / Math.PI };
  }
  function parkedView(mode: CameraMode) {
    const all = setUp();
    rig.put(5000, LANE);
    all.cameras.mode = mode;
    const wait = (seconds: number) => {
      for (let k = 0; k < seconds * 60; k++) {
        all.cameras.update(1 / 60, rig.car);
        Object.assign(all.input.look, { dx: 0, dy: 0, wheel: 0 });
      }
      return way(all.camera);
    };
    return { ...all, wait, start: wait(0.1) };
  }

  it.each(['hood', 'chase'] as const)('%s: stick and keys turn the view as far as they are pushed, and it comes back', (mode) => {
    const { input, wait, start } = parkedView(mode);
    input.look.x = 0.5;
    const half = wait(0.6).left - start.left;
    input.look.x = 1;
    const full = wait(0.6).left - start.left;
    expect(full, 'to the right').toBeLessThan(-60);
    expect(half / full).toBeCloseTo(0.5, 1);
    input.look.x = -1;
    expect(wait(0.8).left - start.left).toBeCloseTo(-full, 0);
    Object.assign(input.look, { x: 0, y: 1 });
    expect(wait(0.8).down).toBeLessThan(start.down - 8);
    input.look.y = -1;
    expect(wait(0.8).down).toBeGreaterThan(start.down + 20);
    input.look.y = 0;
    const end = wait(0.8);
    expect(end.left).toBeCloseTo(start.left, 0);
    expect(end.down).toBeCloseTo(start.down, 0);
  });

  it.each(['hood', 'chase', 'seat', 'fly'] as const)('%s: the dials for the mouse count', (mode) => {
    const turned = (dials: Partial<Record<DialName, number>>) => {
      const { input, wait, start } = parkedView(mode);
      for (const [name, value] of Object.entries(dials)) input.controls.turn(name as DialName, value);
      Object.assign(input.look, { dx: 40, dy: 25, held: true });
      const { left, down } = wait(0.05);
      return { left: left - start.left, down: down - start.down };
    };
    const usual = turned({});
    expect(usual.left).toBeCloseTo((-40 * 0.0045 * 180) / Math.PI, 0);
    expect(usual.down).toBeGreaterThan(4);
    expect(turned({ mouseLook: 2 }).left / usual.left).toBeCloseTo(2, 1);
    expect(turned({ mouseLook: 0.5 }).left / usual.left).toBeCloseTo(0.5, 1);
    expect(turned({ invertLook: 1 }).down).toBeLessThan(-4);
    expect(turned({ invertLook: 1 }).left).toBeCloseTo(usual.left, 0);
  });

  it('looking back from the hood shows the road right behind the car, from over its bumper, at once', () => {
    const { input, camera, cameras, wait, start } = parkedView('hood');
    input.look.back = true;
    cameras.update(1 / 60, rig.car);
    expect(Math.abs(way(camera).left)).toBeGreaterThan(179);
    const [body] = rig.car.bodies;
    const tail = body!.middle.z - body!.length / 2;
    const eye = rig.car.object.worldToLocal(camera.position.clone());
    expect(eye.z, 'behind the car').toBeLessThan(tail);
    expect(eye.z).toBeGreaterThan(tail - 0.3);
    camera.updateMatrixWorld(true);
    for (const behind of [2, 8, 40]) {
      const p = rig.car.object.localToWorld(new THREE.Vector3(0, -body!.restHeight, tail - behind)).project(camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${behind} m behind`).toBeLessThan(1);
    }
    input.look.back = false;
    expect(wait(1 / 60).left).toBeCloseTo(start.left, 3);
  });

  it('looking back in the view from behind goes to the front of the car, which stays in the picture, at once', () => {
    const { input, camera, cameras, wait, start } = parkedView('chase');
    const before = camera.position.clone();
    input.look.back = true;
    cameras.update(1 / 60, rig.car);
    expect(Math.abs(way(camera).left)).toBeGreaterThan(175);
    expect(rig.car.object.worldToLocal(camera.position.clone()).z).toBeGreaterThan(4);
    expect(Math.abs(onScreen(camera).x)).toBeLessThan(0.1);
    expect(onScreen(camera).y).toBeGreaterThan(-0.75);
    expect(camera.position.y - groundUnder(camera)).toBeGreaterThan(0.4);
    input.look.back = false;
    expect(wait(1 / 60).left).toBeCloseTo(start.left, 1);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.05);
  });
});

describe('fly camera', () => {
  it('starts from the current view, obeys the keys and never sinks below the ground or the sea', () => {
    const { input, camera, cameras } = setUp();
    rig.put(15000, LANE);
    cameras.snap();
    cameras.update(1 / 60, rig.car);
    const before = camera.position.clone();
    const looking = camera.getWorldDirection(new THREE.Vector3());
    cameras.mode = 'fly';
    expect(input.flying).toBe(true);
    cameras.update(1 / 60, rig.car);
    expect(camera.position.distanceTo(before)).toBeLessThan(0.05);
    expect(camera.getWorldDirection(new THREE.Vector3()).dot(looking)).toBeGreaterThan(0.9999);

    const moved = (keys: Action[], seconds: number) => {
      const from = camera.position.clone();
      for (const k of keys) input.held.add(k);
      for (let k = 0; k < seconds * 60; k++) {
        cameras.update(1 / 60, rig.car);
        expect(camera.position.y).toBeGreaterThan(Math.max(0, groundUnder(camera)) + 1);
      }
      input.held.clear();
      for (let k = 0; k < 60; k++) cameras.update(1 / 60, rig.car);
      return camera.position.clone().sub(from);
    };
    expect(moved(['flyUp'], 2).y).toBeGreaterThan(40);
    const right = new THREE.Vector3().crossVectors(looking, new THREE.Vector3(0, 1, 0)).normalize();
    expect(moved(['right'], 1).normalize().dot(right)).toBeGreaterThan(0.99);
    const slow = moved(['throttle'], 1).length();
    expect(moved(['throttle', 'flyFast'], 1).length()).toBeGreaterThan(slow * 4);
    input.look.wheel = -3;
    cameras.update(1 / 60, rig.car);
    input.look.wheel = 0;
    expect(moved(['throttle'], 1).length()).toBeGreaterThan(slow * 1.5);
    // dive into the hillside, then out to sea and down
    moved(['flyDown', 'left'], 4);
    moved(['right', 'flyFast'], 8);
    moved(['flyDown'], 10);
    cameras.mode = 'chase';
    expect(input.flying).toBe(false);
  });

  it('turns with the stick at a speed that does not depend on the frame rate, and goes back to the view it came from', () => {
    const turned = (fps: number, quick = 1) => {
      const { input, camera, cameras } = setUp();
      rig.put(15000, LANE);
      cameras.mode = 'hood';
      cameras.update(1 / 60, rig.car);
      const before = camera.getWorldDirection(new THREE.Vector3());
      cameras.mode = 'fly';
      input.controls.turn('stickLook', quick);
      input.look.x = 1;
      for (let k = 0; k < fps / 2; k++) cameras.update(1 / fps, rig.car);
      input.look.x = 0;
      for (let k = 0; k < fps / 2; k++) cameras.update(1 / fps, rig.car);
      const after = camera.getWorldDirection(new THREE.Vector3());
      cameras.toggleFlying();
      expect(cameras.mode).toBe('hood');
      return wrapAngle(Math.atan2(after.x, after.z) - Math.atan2(before.x, before.z));
    };
    expect(turned(60)).toBeLessThan(-0.5);
    expect(turned(20)).toBeCloseTo(turned(144), 2);
    expect(turned(60, 2) / turned(60)).toBeCloseTo(2, 2);
  });

  it('starts behind the vehicle when the player was inside, and the camera key brings him back there', () => {
    const { camera, cameras } = setUp();
    rig.put(15000, LANE);
    cameras.mode = 'seat';
    cameras.update(1 / 60, rig.car);
    cameras.toggleFlying();
    cameras.update(1 / 60, rig.car);
    expect(rig.car.object.worldToLocal(camera.position.clone()).z).toBeLessThan(-4);
    cameras.next();
    expect(cameras.mode).toBe('seat');
  });

  it('leaves the camera alone when a screenshot tool places it, until the next snap or change of view', () => {
    const { camera, cameras } = setUp();
    rig.put(15000, LANE);
    cameras.snap();
    camera.position.set(12, 300, 34); // what Game.look() does
    cameras.update(1 / 60, rig.car);
    expect(camera.position.toArray()).toEqual([12, 300, 34]);
    expect(camera.fov).toBe(60); // as it was
    cameras.snap();
    cameras.update(1 / 60, rig.car);
    expect(camera.position.distanceTo(rig.car.object.position)).toBeLessThan(10);
    for (const [mode, nearest] of [['seat', 3], ['hood', 3], ['orbit', 20], ['chase', 10]] as const) {
      camera.position.set(12, 300, 34);
      cameras.update(1 / 60, rig.car);
      cameras.next();
      expect(cameras.mode).toBe(mode);
      cameras.update(1 / 60, rig.car);
      expect(camera.position.distanceTo(rig.car.object.position), mode).toBeLessThan(nearest);
    }
  });
});

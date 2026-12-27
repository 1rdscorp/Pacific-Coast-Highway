import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import type { CameraMode } from '../../src/cameras/CameraRig';
import { GRAPHICS } from '../../src/config/graphics';
import { random } from '../../src/core/math';
import { FloatingOrigin } from '../../src/core/origin';
import { MirrorSwitch } from '../../src/game/MirrorSwitch';
import type { Ground } from '../../src/map/Ground';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { inPicture } from '../../src/render/couldSee';
import { Mirrors, type MirrorPlaces } from '../../src/render/Mirrors';
import { createTruck, type Truck } from '../../src/vehicles/Truck';
import type { MirrorName, Vehicle } from '../../src/vehicles/Vehicle';

const NAMES: MirrorName[] = ['left', 'right', 'left_wide', 'right_wide'];
const SOMEWHERE = Object.fromEntries(NAMES.map((n) => [n, { x: 0, y: 0, width: 0.1, height: 0.1 }])) as MirrorPlaces;

/** Stands in for the graphics card and remembers which camera painted which picture. */
function fakeCard() {
  const painted: { camera: THREE.PerspectiveCamera; picture: THREE.WebGLRenderTarget }[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const gl = {
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    render: (_scene: THREE.Scene, camera: THREE.PerspectiveCamera) => {
      camera.updateMatrixWorld();
      painted.push({ camera, picture: target! });
    },
  } as unknown as THREE.WebGLRenderer;
  return { gl, painted };
}

/** A camera that sees no glass, because it is in front of every vehicle and looks at its nose. */
const AHEAD = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
/** One frame as the renderer paints it. Gives the camera for which land and plants are got ready, if any. */
function frame(mirrors: Mirrors, gl: THREE.WebGLRenderer, eye = AHEAD): THREE.PerspectiveCamera | null {
  const scene = new THREE.Scene();
  const behind = mirrors.behind(eye);
  mirrors.paint(gl, scene, null, mirrors.wanted('before', eye)); // and then the main view
  mirrors.paint(gl, scene, null, mirrors.wanted('after', eye));
  return behind;
}

let truck: Truck;
beforeAll(async () => {
  const physics = await PhysicsWorld.create(new FloatingOrigin());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0).setDensity(0).setCollisionGroups(COLLIDES.ground),
    physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
  const flat = { height: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', onRoad: true, bridge: false, s: null, d: null };
  truck = await createTruck(physics, {
    scene: new THREE.Scene(), origin: new FloatingOrigin(), ground: { sample: () => flat, height: () => 0 } as unknown as Ground,
    models: { get: async () => { throw new Error('plain boxes will do'); }, complain: () => {} } as unknown as ModelLibrary,
  }, 'full');
});

/** Puts the truck down, heading north, with its trailer turned by so many degrees: above 0 its tail is out on the left. */
function fold(degrees: number): void {
  const turn = (degrees * Math.PI) / 180;
  const plate = -truck.object.worldToLocal(truck.trailer.object.localToWorld(truck.trailer.pin.clone())).z;
  // north is -z, so what is behind lies towards +z, and west, on the left, is -x
  truck.place(0, 0, 0, 0, 0, (m) => ({ x: -Math.sin(turn) * (m - plate), y: 0, z: plate + Math.cos(turn) * (m - plate) }));
  truck.present(1);
  for (const { object } of truck.bodies) object.updateMatrixWorld(true);
}

/** What the four mirrors show now. Tells where a point appears on a panel: x to the right and y up, from -1 to 1. */
function look() {
  const { gl, painted } = fakeCard();
  const mirrors = new Mirrors(GRAPHICS.high);
  mirrors.carry(truck);
  mirrors.panels = SOMEWHERE;
  frame(mirrors, gl);
  const cameras = Object.fromEntries(painted.map(({ camera }, i) => [NAMES[i], camera])) as Record<MirrorName, THREE.PerspectiveCamera>;
  return (name: MirrorName, point: THREE.Vector3) => {
    const p = point.clone().project(cameras[name]);
    const inFront = point.clone().applyMatrix4(cameras[name].matrixWorldInverse).z < 0;
    return { x: -p.x, y: p.y, seen: inFront && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 }; // the panel swaps left and right
  };
}
/** From the frame of the tractor: metres to its left, above the road and ahead of its centre of mass. */
const onTractor = (left: number, up: number, ahead: number) => truck.object.localToWorld(new THREE.Vector3(left, up - truck.bodies[0]!.restHeight, ahead));
/** The outer edge of a tyre on one of the trailer's wheels, on the road: 0 to 3 are front left, front right, rear left, rear right. */
const trailerTyre = (wheel: number) => {
  const { spec } = truck.trailer.chassis.wheels[wheel]!;
  const outer = Math.sign(spec.x) * (Math.abs(spec.x) + (spec.dual ?? 0) / 2 + spec.width / 2);
  return truck.trailer.object.localToWorld(new THREE.Vector3(outer, 0.05 - truck.bodies[1]!.restHeight, spec.z));
};
const SIDES = [['left', 1], ['right', -1]] as const;

describe("the truck's mirrors", () => {
  it('swap left and right like real ones: what is further out on their side is further out in them', () => {
    fold(0);
    const where = look();
    const rnd = random(3);
    let tried = 0;
    for (let k = 0; k < 4000; k++) {
      const [out, up, back] = [1 + 12 * rnd(), 4 * rnd(), 5 + 60 * rnd()];
      for (const [side, sign] of SIDES) {
        for (const name of [side, `${side}_wide`] as MirrorName[]) {
          const [near, far, high] = [[out, up], [out + 1, up], [out, up + 0.5]].map(([x, y]) => where(name, onTractor(sign * x!, y!, -back)));
          if (!near!.seen || !far!.seen || !high!.seen) continue;
          expect(Math.sign(far!.x - near!.x)).toBe(-sign);
          expect(high!.y).toBeGreaterThan(near!.y);
          // the two sides are each other's mirror image
          const twin = where(name.replace(side, side === 'left' ? 'right' : 'left') as MirrorName, onTractor(-sign * out, up, -back));
          expect(twin.x).toBeCloseTo(-near!.x, 3);
          expect(twin.y).toBeCloseTo(near!.y, 3);
          tried++;
        }
      }
    }
    expect(tried).toBeGreaterThan(1000);
  });

  it('show the trailer at their inner edge down to its rear wheels, and next to it the lane beside', () => {
    fold(0);
    const where = look();
    for (const [side, sign] of SIDES) {
      const inwards = (x: number) => x * sign; // on the left panel the trailer is on the right
      for (const wheel of side === 'left' ? [0, 2] : [1, 3]) {
        const tyre = where(side, trailerTyre(wheel));
        expect(tyre.seen, `${side}, tyre ${wheel}`).toBe(true);
        expect(inwards(tyre.x)).toBeGreaterThan(0.45);
        expect(inwards(tyre.x)).toBeLessThan(0.95);
      }
      const lane = [15, 25, 60].map((back) => where(side, onTractor(sign * 3.4, 0, 2 - back)));
      expect(lane.every((p) => p.seen && inwards(p.x) < 0.6), side).toBe(true);
      const wide = `${side}_wide` as MirrorName;
      const drive = truck.chassis.wheels.filter((w) => w.spec.driven && Math.sign(w.spec.x) === sign);
      for (const { spec } of drive) expect(where(wide, onTractor(spec.x + sign * 0.35, 0.3, spec.z)).seen, `${wide}, drive wheel`).toBe(true);
      for (const [out, back] of [[3.6, 3], [5.4, 6], [9, 12]] as const) expect(where(wide, onTractor(sign * out, 0, 2 - back)).seen, `${wide}, ${out} m out`).toBe(true);
      // nothing of what is behind on this side is in the mirrors of the other
      const other = side === 'left' ? 'right' : 'left';
      for (const back of [20, 40, 80]) expect(where(other, onTractor(sign * 4, 1, -back)).seen).toBe(false);
    }
  });

  it('have the horizon in the upper third, so that most of the glass shows the road', () => {
    fold(0);
    const where = look();
    for (const [side, sign] of SIDES) {
      for (const [name, least, most] of [[side, 0.2, 0.34], [`${side}_wide`, 0.1, 0.34]] as [MirrorName, number, number][]) {
        const { y, seen } = where(name, onTractor(sign * 400, 2.2, -4000));
        expect(seen, name).toBe(true);
        expect((1 - y) / 2, `${name}, from the top`).toBeGreaterThan(least);
        expect((1 - y) / 2, `${name}, from the top`).toBeLessThan(most);
      }
    }
  });

  it('keep the rear wheels in view when the trailer folds: in the flat one at first, in the wide one until it is far round', () => {
    for (const [side, sign] of SIDES) {
      const wheel = side === 'left' ? 2 : 3;
      const wide = `${side}_wide` as MirrorName;
      for (const degrees of [0, 5, 10, 15]) {
        fold(sign * degrees);
        expect(look()(side, trailerTyre(wheel)).seen, `${side} at ${degrees}`).toBe(true);
      }
      for (const degrees of [5, 20, 40, 60, 70]) {
        fold(sign * degrees);
        const where = look();
        expect(where(wide, trailerTyre(wheel)).seen, `${wide} at ${degrees}`).toBe(true);
        for (const name of (side === 'left' ? ['right', 'right_wide'] : ['left', 'left_wide']) as MirrorName[]) {
          expect(where(name, trailerTyre(wheel)).seen, `${name} at ${degrees}`).toBe(false);
        }
      }
    }
  });

  it('leave out parts of the tractor that they cannot see or that hardly show, and none that do', () => {
    fold(0);
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(truck);
    mirrors.panels = SOMEWHERE;
    frame(mirrors, gl);
    const rnd = random(5);
    const triangle = new THREE.Triangle();
    const [spot, normal, seen] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let [there, leftOut] = [0, 0];
    truck.object.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      expect(part.layers.isEnabled(0) || part.layers.isEnabled(1), 'the main view shows everything').toBe(true);
      const [at, index] = [part.geometry.getAttribute('position'), part.geometry.getIndex()];
      const corner = (k: number) => (index ? index.getX(k) : k);
      for (const { camera } of painted) {
        const drawn = part.layers.test(camera.layers);
        /** The part of the picture where some of it shows. */
        const shows = new THREE.Box2();
        for (let k = 0; k < 4000; k++) {
          const t = 3 * Math.floor((rnd() * (index ?? at).count) / 3);
          triangle.setFromAttributeAndIndices(at, corner(t), corner(t + 1), corner(t + 2));
          const [a, b] = [rnd(), rnd()];
          spot.copy(triangle.a).lerp(triangle.b, a).lerp(triangle.c, b).applyMatrix4(part.matrixWorld);
          triangle.getNormal(normal).transformDirection(part.matrixWorld);
          if (normal.dot(seen.subVectors(camera.position, spot)) <= 0) continue; // it turns its back
          const deep = -seen.copy(spot).applyMatrix4(camera.matrixWorldInverse).z;
          seen.copy(spot).project(camera);
          if (deep >= camera.near && Math.abs(seen.x) <= 1 && Math.abs(seen.y) <= 1) shows.expandByPoint(new THREE.Vector2(seen.x, seen.y));
        }
        const size = shows.isEmpty() ? null : ((shows.max.x - shows.min.x) * (shows.max.y - shows.min.y)) / 4;
        if (size !== null && size > 0.02) {
          there++;
          expect(drawn, part.name || part.parent!.name).toBe(true);
        } else if (size === null) {
          leftOut++;
          expect(drawn, part.name || part.parent!.name).toBe(false);
        }
      }
    });
    expect(there).toBeGreaterThanOrEqual(8);
    expect(leftOut).toBeGreaterThan(20);
  });

  it('do without what hardly shows on a trailer behind the truck, but not on one that stands by itself', () => {
    const [object, trailer] = [new THREE.Group(), new THREE.Group()];
    const add = (name: string, material: string) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ name: material }));
      part.name = name;
      part.position.set(0, 0, -12);
      trailer.add(part);
    };
    for (const [name, material] of [['box', 'wall'], ['wheel_fl_1', 'tyre'], ['wheel_fl_2', 'rim'], ['landing_gear', 'metal'], ['lamps', 'taillight'], ['signal', 'indicator_left'], ['brake', 'brakelight']] as const) add(name, material);
    const glow = (name: string, on: boolean) => { ((trailer.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = Number(on); };
    for (const name of ['lamps', 'signal', 'brake']) glow(name, false);
    trailer.updateMatrixWorld(true);
    const dash = { truck: { trailer: 'on' } };
    const vehicle = { object, bodies: [{ object }, { object: trailer }], views: { mirrors: truck.views.mirrors, driver: truck.views.driver }, dash } as unknown as Vehicle;
    const everywhere = { intersectsObject: () => true } as unknown as THREE.Frustum;
    const inView = () => trailer.children.filter((part) => (part as THREE.Mesh).intersectsFrustum(everywhere)).map((part) => part.name);
    const seen: string[][] = [];
    const gl = { setRenderTarget: () => {}, render: () => { seen.push(inView()); } } as unknown as THREE.WebGLRenderer;
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(vehicle);
    mirrors.panels = SOMEWHERE;
    const painted = () => {
      seen.length = 0;
      frame(mirrors, gl);
      return seen[0];
    };
    expect(painted()).toEqual(['box', 'wheel_fl_1']);
    expect(inView().length, 'the main view shows all of it').toBe(7);
    glow('lamps', true);
    expect(painted(), 'lamps on its sides tell in the dark where it ends').toEqual(['box', 'wheel_fl_1', 'lamps']);
    glow('lamps', false);
    glow('signal', true);
    expect(painted(), 'and whether they blink').toEqual(['box', 'wheel_fl_1', 'signal']);
    glow('signal', false);
    glow('brake', true);
    expect(painted(), 'on its back').toEqual(['box', 'wheel_fl_1']);
    dash.truck.trailer = 'off';
    expect(painted()!.length).toBe(7);
  });

  it('are painted in turns, only while somebody can see them, and all at once when they appear', () => {
    fold(0);
    for (const preset of Object.values(GRAPHICS)) {
      const { gl, painted } = fakeCard();
      const mirrors = new Mirrors(preset);
      const frames = (count: number) => Array.from({ length: count }, () => {
        painted.length = 0;
        const behind = frame(mirrors, gl);
        expect(!!behind, 'land and plants are got ready for them when a picture is painted, and not otherwise').toBe(painted.length > 0);
        return painted.map((p) => p.picture);
      });
      expect(frames(8).flat(), 'without a truck').toEqual([]);
      mirrors.carry(truck);
      expect(frames(40).flat()).toEqual([]);
      mirrors.panels = SOMEWHERE;
      const [first, ...rest] = frames(1 + 8 / preset.mirrors.perFrame);
      expect(new Set(first).size).toBe(4);
      expect(rest.every((list) => list.length === preset.mirrors.perFrame)).toBe(true);
      const order = rest.flat();
      expect(new Set(order.slice(0, 4)).size).toBe(4);
      expect(order.slice(4)).toEqual(order.slice(0, 4));
      mirrors.panels = null;
      expect(frames(40).flat()).toEqual([]);
      mirrors.covered = true; // behind fog, so that everything has been used once before it is needed
      const hidden = frames(48);
      expect(hidden.flat().length).toBe(12);
      expect(new Set(hidden.slice(0, 16).flat()).size).toBe(4);
      expect(Math.max(...hidden.map((list) => list.length))).toBe(1);
    }
  });

  it('are painted in two frames running after the truck was put down elsewhere: the first time with the shadows of the old place', () => {
    for (const preset of Object.values(GRAPHICS)) {
      const { gl, painted } = fakeCard();
      const mirrors = new Mirrors(preset);
      mirrors.carry(truck);
      mirrors.panels = SOMEWHERE;
      for (let k = 0; k < 8; k++) frame(mirrors, gl);
      mirrors.jump();
      const inOneFrame = Array.from({ length: 3 }, () => {
        painted.length = 0;
        frame(mirrors, gl);
        return painted.length;
      });
      expect(inOneFrame, preset.name).toEqual(preset.shadows ? [4, 4, preset.mirrors.perFrame] : [4, 1, 1]);
    }
  });

  it('hand over a camera that sees all that they show', () => {
    fold(0);
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(truck);
    mirrors.panels = SOMEWHERE;
    const behind = frame(mirrors, gl)!;
    behind.updateProjectionMatrix();
    behind.updateMatrixWorld();
    for (const { camera } of painted) {
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const far = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).setLength(1000).add(camera.position);
        const seen = far.project(behind);
        expect(Math.max(Math.abs(seen.x), Math.abs(seen.y))).toBeLessThan(1.01);
      }
    }
  });
});

describe("the glass in a truck's model", () => {
  /** A truck of nothing but glass. Each piece is made another way, and none has useful texture coordinates. */
  function glassTruck() {
    const object = new THREE.Group();
    object.position.set(300, 20, -80);
    object.rotation.y = 0.7;
    const views = Object.fromEntries(Object.entries(truck.views.mirrors!).map(([name, view], i) => {
      const material = new THREE.MeshStandardMaterial({ name: `mirror_${name}` });
      const geometry = new THREE.PlaneGeometry(0.2, name.endsWith('wide') ? 0.17 : 0.36, 3, 2);
      geometry.getAttribute('uv').array.fill(0.3);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.y = Math.PI + (i % 2 ? 0.4 : -0.4); // turned towards the driver
      if (i > 1) { // everything baked into the geometry
        mesh.updateMatrix();
        geometry.applyMatrix4(mesh.matrix).translate(i, 2, 1);
        mesh.rotation.set(0, 0, 0);
      } else mesh.position.set(i, 2, 1);
      object.add(mesh);
      return [name, view];
    }));
    return { object, bodies: [{ object }], views: { mirrors: views } } as unknown as Vehicle & { object: THREE.Group };
  }

  it('shows the live picture the right way round, whatever texture coordinates it came with', () => {
    const vehicle = glassTruck();
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.medium);
    mirrors.carry(vehicle);
    mirrors.panels = SOMEWHERE;
    frame(mirrors, gl);
    vehicle.object.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      expect(mesh.material.map).toBe(painted[i]!.picture.texture);
      const [at, uv] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('uv')];
      const corners = Array.from({ length: at.count }, (_, k) => {
        const p = new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(mesh.matrix);
        return { left: p.x, up: p.y, u: uv.getX(k), v: uv.getY(k) };
      });
      // looking back, the camera has the truck's left on its right, where u is 1
      const by = (key: 'left' | 'up') => [...corners].sort((a, b) => a[key] - b[key]);
      const [u, v] = [by('left').at(-1)!.u - by('left')[0]!.u, by('up').at(-1)!.v - by('up')[0]!.v];
      expect(Math.max(u, v), 'it fills the glass').toBeCloseTo(1, 5);
      expect(Math.min(u, v), 'and little of it is cut off').toBeGreaterThan(0.75);
      // and is not stretched, whatever shape the glass has
      const [width, height] = [by('left').at(-1)!.left - by('left')[0]!.left, by('up').at(-1)!.up - by('up')[0]!.up];
      const { shape } = Object.values(vehicle.views.mirrors!)[i]!;
      expect((u * shape) / v).toBeCloseTo(width / height, 4);
      // the picture is taken from where the glass is in the model, not from where the settings have it
      const middle = vehicle.object.worldToLocal(painted[i]!.camera.position.clone());
      expect(middle.distanceTo(new THREE.Vector3(i, 2, 1))).toBeLessThan(0.02);
    });
  });

  it('keeps showing it after the picture quality has changed, and is never painted into itself', () => {
    const vehicle = glassTruck();
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(vehicle);
    mirrors.carry(vehicle); // asking twice does no harm
    mirrors.setPreset(GRAPHICS.high);
    mirrors.panels = SOMEWHERE;
    frame(mirrors, gl);
    vehicle.object.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      expect(painted[i]!.picture.width).toBe(GRAPHICS.high.mirrors.pixels);
      expect(mesh.material.map).toBe(painted[i]!.picture.texture);
      expect(mesh.layers.test(painted[i]!.camera.layers)).toBe(false);
    });
  });

  it('is on the small mirrors on the hood too, which show the wide picture as it is seen from the door', () => {
    const vehicle = glassTruck();
    const small = (['left', 'right'] as const).map((side) => {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.14).rotateY(Math.PI), new THREE.MeshBasicMaterial({ name: `mirror_${side}_hood` }));
      glass.position.set(side === 'left' ? 1 : -1, 1.7, 6);
      vehicle.object.add(glass);
      return glass;
    });
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(vehicle);
    mirrors.panels = SOMEWHERE;
    frame(mirrors, gl);
    small.forEach((glass, side) => {
      const wide = 2 + side; // the third and fourth picture, and the glass for them on the doors
      expect(glass.material.map).toBe(painted[wide]!.picture.texture);
      expect(vehicle.object.worldToLocal(painted[wide]!.camera.position.clone()).distanceTo(new THREE.Vector3(wide, 2, 1))).toBeLessThan(0.02);
    });
  });

  /** A camera in the frame of a truck: where it is, and which way it looks. */
  const watch = (vehicle: { object: THREE.Object3D }, eye: THREE.PerspectiveCamera, x: number, y: number, z: number, way = new THREE.Vector3(0, 0, 1)) => {
    eye.position.copy(vehicle.object.localToWorld(new THREE.Vector3(x, y, z)));
    eye.lookAt(vehicle.object.localToWorld(new THREE.Vector3(x, y, z).add(way)));
  };

  it('gets a new picture the less often the smaller it is on the page, but never stands still while one can tell what it shows', () => {
    const vehicle = glassTruck();
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.medium);
    mirrors.carry(vehicle);
    const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    /** Pictures that are painted in 400 frames while the main camera is there and looks that way, in the frame of the truck. */
    const count = (x: number, y: number, z: number, way?: THREE.Vector3) => {
      watch(vehicle, eye, x, y, z, way);
      for (let k = 0; k < 4; k++) frame(mirrors, gl, eye); // the first ones are painted in any case
      painted.length = 0;
      for (let k = 0; k < 400; k++) frame(mirrors, gl, eye);
      return painted.length;
    };
    expect(count(0, 2, 0), 'a metre behind it').toBe(400);
    const far = [-6, -8.5, -12, -17].map((z) => count(0, 2, z));
    expect(far[0]).toBeLessThan(300);
    for (let k = 1; k < far.length; k++) expect(far[k]).toBeLessThan(0.7 * far[k - 1]!);
    expect(far.at(-1)).toBeGreaterThan(10);
    expect(count(0, 2, -40), 'forty metres behind it').toBeGreaterThan(0);
    expect(count(0, 2, -200), 'too far away to see any glass').toBe(0);
    expect(count(0, 2, 3, new THREE.Vector3(0, 0, -1)), 'in front, where only its back can be seen').toBe(0);
    expect(count(0, 2, 0, new THREE.Vector3(-1, 0, 0.5)), 'looking past it').toBe(0);
    vehicle.object.visible = false;
    expect(count(0, 2, 0), 'in a cabin that is not there from so far away').toBe(0);
  });

  it('is never seen blank, nor with a picture of a place that the truck has left', () => {
    const vehicle = glassTruck();
    const { gl, painted } = fakeCard();
    const mirrors = new Mirrors(GRAPHICS.low);
    const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    const glass = vehicle.object.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
    const inFront = new THREE.Vector3(0, 0, -1);
    /** Frames since each picture was painted, by its texture; those of another place count as very old. */
    const age = new Map<THREE.Texture, number>();
    const rnd = random(11);
    let [looks, late, worst] = [0, 0, 0];
    mirrors.carry(vehicle);
    watch(vehicle, eye, 0, 2, -1);
    for (let k = 0; k < 8000; k++) {
      const what = 1000 * rnd();
      if (what < 6) watch(vehicle, eye, 0, 2, -40 * rnd() ** 3);
      else if (what < 12) watch(vehicle, eye, 0, 2, 4, inFront);
      else if (what < 14) {
        const { x, z } = vehicle.object.worldToLocal(eye.position.clone());
        vehicle.object.position.x += 100;
        mirrors.jump();
        age.clear();
        watch(vehicle, eye, x, 2, z, z > 1 ? inFront : undefined);
      } else if (what < 15) mirrors.setPreset(GRAPHICS[(['low', 'medium', 'high'] as const)[Math.floor(rnd() * 3)]!]);
      else if (what < 16) mirrors.carry(vehicle);
      painted.length = 0;
      mirrors.paint(gl, new THREE.Scene(), null, mirrors.wanted('before', eye));
      late += painted.length;
      for (const [texture, frames] of age) age.set(texture, frames + 1);
      for (const { picture } of painted) age.set(picture.texture, 0);
      for (const mesh of glass) { // the main view
        const box = new THREE.Box3().setFromObject(mesh);
        const middle = box.getCenter(new THREE.Vector3());
        const { x, y } = middle.clone().project(eye);
        const behind = vehicle.object.worldToLocal(eye.position.clone()).z < 1;
        if (!behind || Math.abs(x) > 0.95 || Math.abs(y) > 0.95) continue;
        // a second is nothing where the glass is a few pixels high, and long where it is a tenth of the page
        const height = (box.max.y - box.min.y) / (2 * Math.tan(Math.PI / 6) * eye.position.distanceTo(middle));
        worst = Math.max(worst, (age.get(mesh.material.map!) ?? Infinity) * Math.min(1, (10 * height) ** 2));
        looks++;
      }
      painted.length = 0;
      mirrors.paint(gl, new THREE.Scene(), null, mirrors.wanted('after', eye));
      for (const { picture } of painted) age.set(picture.texture, 0);
    }
    expect(looks).toBeGreaterThan(8000);
    expect(late).toBeGreaterThan(50);
    expect(worst, 'frames, or as many times more as the area of the glass is smaller').toBeLessThan(10);
  });
});

describe('how much of the width of a box is in a picture', () => {
  it('goes from nothing beside it to all of it, however far away the box is', () => {
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100); // shows as much to each side as it is far away
    camera.updateMatrixWorld();
    /** A box two metres wide around a place that is `ahead` metres away. */
    const share = (right: number, up: number, ahead: number) => inPicture(
      new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(right, up, -ahead), new THREE.Vector3(2, 1, 0.01)), camera.projectionMatrix);
    expect(share(0, 0, 10)).toBe(1);
    expect(share(10, 0, 10)).toBeCloseTo(0.5, 2);
    expect(share(-10.8, 0, 10), 'only its rim').toBeCloseTo(0.1, 1);
    expect(share(12, 0, 10), 'beside it').toBe(0);
    expect(share(0, 12, 10), 'above it').toBe(0);
    expect(share(0, 0, -10), 'behind the camera').toBe(0);
  });
});

describe('the key for the mirrors', () => {
  /** A truck or car as the switch sees it. */
  const vehicle = (selector: string, trailer: 'on' | 'off' = 'on', apart = 8, panels = true) => ({
    views: { panels }, dash: { selector, truck: { trailer } },
    bodies: [0, apart].map((z) => ({ object: { position: new THREE.Vector3(0, 0, z) } })),
  }) as unknown as Vehicle;
  /** What it says after some seconds. */
  const after = (s: MirrorSwitch, v: Vehicle, view: CameraMode, seconds = 0) => {
    let on = false;
    for (let k = 0; k <= seconds * 60; k++) on = s.update(1 / 60, v, view);
    return on;
  };

  it('is hardly ever needed: they come and go by themselves', () => {
    const s = new MirrorSwitch();
    expect(after(s, vehicle('D'), 'hood')).toBe(true);
    expect(after(s, vehicle('D'), 'chase')).toBe(false);
    expect(after(s, vehicle('R'), 'chase')).toBe(true);
    expect(after(s, vehicle('D'), 'chase', 2), 'pulling ahead between two tries').toBe(true);
    expect(after(s, vehicle('D'), 'chase', 10)).toBe(false);
    expect(after(s, vehicle('D', 'off', 20), 'chase'), 'fetching the trailer').toBe(true);
    expect(after(s, vehicle('D', 'off', 200), 'chase', 10), 'the trailer is far away').toBe(false);
    for (const view of ['hood', 'chase', 'fly'] as const) expect(after(s, vehicle('R', 'on', 8, false), view), 'a car').toBe(false);
    expect(after(s, vehicle('R'), 'fly')).toBe(false);
  });

  it('puts them away everywhere or brings them everywhere, until it is pressed again', () => {
    const s = new MirrorSwitch();
    after(s, vehicle('D'), 'hood');
    expect(s.press()).toBe(false);
    expect([after(s, vehicle('D'), 'hood'), after(s, vehicle('R'), 'chase')]).toEqual([false, false]);
    expect(s.press()).toBe(true);
    expect(after(s, vehicle('D'), 'chase', 10), 'back to coming by themselves').toBe(false);
    expect(s.press()).toBe(true);
    expect([after(s, vehicle('D'), 'hood'), after(s, vehicle('D'), 'chase')]).toEqual([true, true]);
    expect(s.press()).toBe(false);
    expect(after(s, vehicle('R'), 'chase'), 'putting them away while they are no help leaves the rest to the game').toBe(true);
  });
});

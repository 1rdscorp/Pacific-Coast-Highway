import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { PHYSICS } from '../../src/config/physics';
import { random } from '../../src/core/math';
import { MirrorSwitch } from '../../src/game/MirrorSwitch';
import { Mirrors } from '../../src/render/Mirrors';
import type { Sedan } from '../../src/vehicles/Sedan';
import type { MirrorName, VehicleViews } from '../../src/vehicles/Vehicle';
import { TestTrack } from '../../tools/car/TestTrack';
import { isPlaceholder } from './ownModel';

/** Width and height of the glass in the model of the car, metres. */
const GLASS: [MirrorName, number, number][] = [['inside', 0.226, 0.058], ['left', 0.172, 0.119], ['right', 0.172, 0.119]];
const PANE = Object.fromEntries(GLASS.map(([name]) => [name, null!])) as unknown as Record<'inside' | 'left' | 'right', Pane>;
interface Pane { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; middle: THREE.Vector3; normal: THREE.Vector3; camera: THREE.PerspectiveCamera }
type Name = keyof typeof PANE;

let car: Sedan;
/** From metres to the left, above the road and ahead of the middle between the axles to the frame of the car. */
const place = (left: number, up: number, ahead: number) => {
  const { driver } = car.views;
  const [x, y, z] = PHYSICS.sedan.views.driver as [number, number, number];
  return new THREE.Vector3(left - x, up - y, ahead - z).add(driver);
};

beforeAll(async () => {
  car = (await TestTrack.create()).car;
  // each glass is turned half way between the eyes and what the settings want to be seen in it, as a driver turns a real one
  for (const [name, wide, high] of GLASS) {
    const { at, left, down } = car.views.mirrors![name]!;
    const back = new THREE.Vector3(Math.sin(left) * Math.cos(down), -Math.sin(down), -Math.cos(left) * Math.cos(down));
    const normal = car.views.driver.clone().sub(at).normalize().add(back).normalize();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ name: `mirror_${name}` }));
    mesh.position.copy(at);
    const right = new THREE.Vector3(0, 1, 0).cross(normal).normalize(); // its upper edge is level
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal.clone().cross(right), normal));
    car.object.add(mesh);
    PANE[name as Name] = { mesh, middle: at.clone(), normal, camera: null! };
  }
  const painted: THREE.PerspectiveCamera[] = [];
  const render = (_: unknown, camera: THREE.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    painted.push(camera);
  };
  const gl = { setRenderTarget: () => {}, render } as unknown as THREE.WebGLRenderer;
  const mirrors = new Mirrors(GRAPHICS.low);
  mirrors.carry(car);
  mirrors.covered = true;
  for (let k = 0; k < 40; k++) mirrors.paint(gl, new THREE.Scene(), null, mirrors.wanted('after', new THREE.PerspectiveCamera()));
  Object.values(PANE).forEach((pane, i) => { pane.camera = painted[i]!; });
});

/** Where the picture shows a point of the car's frame, from -1 to 1 to the camera's right and upwards. */
function pictured(name: Name, point: THREE.Vector3) {
  const { camera } = PANE[name];
  const at = car.object.localToWorld(point.clone());
  const ahead = -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
  const p = at.project(camera);
  return { x: p.x, y: p.y, seen: ahead > camera.near && Math.abs(p.x) < 1 && Math.abs(p.y) < 1 };
}

/** Where on the glass the driver would see that point in a real flat mirror, and what place of the picture is there. */
function reflected(name: Name, point: THREE.Vector3) {
  const { mesh, middle, normal } = PANE[name];
  const image = point.clone().addScaledVector(normal, -2 * point.clone().sub(middle).dot(normal));
  const eye = car.object.localToWorld(car.views.driver.clone());
  const look = new THREE.Raycaster(eye, car.object.localToWorld(image).sub(eye).normalize());
  look.layers.enableAll();
  const [hit] = look.intersectObject(mesh);
  return hit ? { x: 2 * hit.uv!.x - 1, y: 2 * hit.uv!.y - 1 } : null;
}

// how large and where they are is that of the car which came with the game; whoever brings another one places and turns them as he likes
describe.runIf(isPlaceholder('sedan'))("the car's mirrors", () => {
  it('show in the flat ones what the driver would see in real ones, in the same place and size', () => {
    const rnd = random(7);
    for (const name of ['inside', 'left'] as const) {
      let [tried, worst] = [0, 0];
      for (let k = 0; k < 20000; k++) {
        const point = place(-8 + 16 * rnd(), 4 * rnd(), -4 - 80 * rnd());
        const real = reflected(name, point);
        if (!real) continue;
        const shown = pictured(name, point);
        worst = Math.max(worst, Math.abs(shown.x - real.x), Math.abs(shown.y - real.y));
        tried++;
      }
      expect(tried, name).toBeGreaterThan(200);
      expect(worst, `${name}: off by this share of half the picture`).toBeLessThan(0.02);
    }
  });

  it('show more in the curved one on the right, but everything smaller', () => {
    const size = (name: Name, sign: number) => {
      const [near, far] = [3, 4].map((out) => pictured(name, place(sign * out, 0.7, -20)));
      expect(near!.seen && far!.seen, name).toBe(true);
      return Math.abs(far!.x - near!.x);
    };
    const share = size('right', -1) / size('left', 1);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.7);
  });

  it('show as much as the law in the USA asks for', () => {
    const inside = car.views.mirrors!.inside!;
    expect((inside.across * 180) / Math.PI).toBeGreaterThan(20);
    const road = (name: Name, left: number, behind: number) => pictured(name, place(left, 0, PHYSICS.sedan.views.driver[2]! - behind)).seen;
    expect(road('inside', 0, 61), 'the road from 200 ft behind').toBe(true);
    const side = PHYSICS.sedan.size.width / 2;
    for (const out of [0.1, 1.2, 2.4]) expect(road('left', side + out, 10.7), `${out} m beside the car, 35 ft behind`).toBe(true);
    for (const name of ['inside', 'left', 'right'] as const) {
      const { y } = pictured(name, place((name === 'inside' ? 0 : name === 'left' ? 1 : -1) * 5, 1.2, -3000));
      expect(y, `the horizon in the ${name} one`).toBeGreaterThan(0.1);
      expect(y).toBeLessThan(0.75);
    }
  });

  it('show a strip of the car itself at the inner edge, and more of what is beside it', () => {
    for (const [name, sign] of [['left', 1], ['right', -1]] as const) {
      // the picture is swapped where it is shown: in it the car is on the camera's left for the mirror on the left
      const door = pictured(name, place((sign * PHYSICS.sedan.size.width) / 2, 0.75, -1.6));
      expect(door.seen, name).toBe(true);
      expect(-door.x * sign, name).toBeGreaterThan(0.55);
      expect(-door.x * sign, name).toBeLessThan(0.96);
    }
  });

  it('are painted one by one, as often as the driver sees much of them; the page has no panels for them', () => {
    const painted: string[] = [];
    const gl = {
      setRenderTarget: () => {},
      render: (_: unknown, { projectionMatrix }: THREE.Camera) => {
        painted.push(Object.entries(PANE).find(([, pane]) => pane.camera.projectionMatrix.equals(projectionMatrix))![0]);
      },
    } as unknown as THREE.WebGLRenderer;
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(car);
    const scene = new THREE.Scene();
    const eye = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
    /** How many pictures of each mirror are painted in 300 frames while the camera is there and looks that way. */
    const drive = (from: THREE.Vector3, to: THREE.Vector3) => {
      eye.position.copy(car.object.localToWorld(from.clone()));
      eye.lookAt(car.object.localToWorld(to.clone()));
      painted.length = 0;
      for (let k = 0; k < 300; k++) {
        for (const when of ['before', 'after'] as const) mirrors.paint(gl, scene, null, mirrors.wanted(when, eye));
      }
      const count = (name: Name) => painted.filter((n) => n === name).length;
      return { inside: count('inside'), left: count('left'), right: count('right') };
    };
    const { driver, chaseTarget, chaseDistance, chaseHeight } = car.views;
    expect(drive(driver, driver.clone().add(new THREE.Vector3(0, 0, 5))), 'looking ahead').toEqual({ inside: 300, left: 0, right: 0 });
    expect(drive(driver, PANE.left.middle), 'looking to the left').toEqual({ inside: 0, left: 300, right: 0 });
    const right = drive(driver, PANE.right.middle);
    expect(right.inside + right.right, 'looking to the right').toBe(301); // of the first two neither could wait
    expect(Math.min(right.inside, right.right)).toBeGreaterThan(75);
    const chase = drive(chaseTarget.clone().add(new THREE.Vector3(0, chaseHeight, -chaseDistance)), chaseTarget);
    expect(chase.inside, 'from the camera behind the car one sees it in the plain cabin, where there is none').toBeLessThan(20);
    for (const count of [chase.left, chase.right]) {
      expect(count, 'and those on the doors now and then').toBeGreaterThan(3);
      expect(count).toBeLessThan(15);
    }
    const s = new MirrorSwitch();
    for (const view of ['seat', 'hood', 'chase'] as const) expect(s.update(1, car, view), view).toBe(false);
  });

  it('take turns in a car whose driver always has two of them in sight, and neither is ever more than a frame behind', () => {
    const eye = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 1000); // it looks between the one inside and the one on the right, and sees both large
    eye.position.copy(car.object.localToWorld(car.views.driver.clone()));
    eye.lookAt(car.object.localToWorld(PANE.right.middle.clone().add(PANE.inside.middle).divideScalar(2)));
    const turns = (views: VehicleViews) => {
      const painted: number[] = [];
      const gl = { setRenderTarget: () => {}, render: (_: unknown, { id }: THREE.Camera) => { painted.push(id); } } as unknown as THREE.WebGLRenderer;
      const mirrors = new Mirrors(GRAPHICS.high);
      mirrors.carry(Object.create(car, { views: { value: views } }) as Sedan);
      const frames = Array.from({ length: 62 }, () => {
        painted.length = 0;
        for (const when of ['before', 'after'] as const) mirrors.paint(gl, new THREE.Scene(), null, mirrors.wanted(when, eye));
        return [...painted];
      });
      return frames.slice(2); // at first both are painted
    };
    for (const frame of turns(car.views)) expect(frame).toHaveLength(2);
    const one = turns({ ...car.views, mirrorsAtOnce: 1 });
    for (const [k, frame] of one.entries()) {
      expect(frame).toHaveLength(1);
      if (k) expect(frame).not.toEqual(one[k - 1]);
    }
  });
});

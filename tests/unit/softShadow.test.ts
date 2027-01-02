import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { SoftShadow } from '../../src/vehicles/SoftShadow';
import { shadePicture } from '../../src/vehicles/softShade';
import { createSuv } from '../../src/vehicles/Suv';
import { createTruck } from '../../src/vehicles/Truck';
import type { VehicleBody } from '../../src/vehicles/Vehicle';
import { LANE, Rig, SETUP_MS, TestSection } from './physicsRig';

let car: Rig;
let truck: Rig;
let suv: Rig;
beforeAll(async () => {
  const section = (await TestSection.read()).loadAll();
  car = await Rig.create(section);
  truck = await Rig.create(section, (physics, ctx) => createTruck(physics, ctx, 'full'));
  suv = await Rig.create(section, createSuv);
}, SETUP_MS);

const patchesIn = (scene: THREE.Scene) => scene.children.filter((c) => c.name === 'soft shadow') as THREE.Mesh[];

/** Reads the picture of a body at a place `left` and `ahead` of the middle of its box, metres: 0 is bright, 1 is black. */
function shade(body: VehicleBody): (left: number, ahead: number) => number {
  const { picture, width, length } = shadePicture(body);
  const { data, width: w, height: h } = picture.image as { data: Uint8Array; width: number; height: number };
  return (left, ahead) => {
    const [i, j] = [Math.floor((left / width + 0.5) * w), Math.floor((ahead / length + 0.5) * h)];
    return i < 0 || j < 0 || i >= w || j >= h ? 0 : data[j * w + i]! / 255;
  };
}

describe('the soft shadow under a vehicle', () => {
  it('lies on the ground everywhere, also half on the shoulder and on crests', () => {
    for (const [name, rig, step] of [['car', car, 173], ['truck', truck, 431]] as const) {
      const scene = new THREE.Scene();
      const shadow = new SoftShadow(scene, rig.origin, rig.ctx.ground, rig.car.bodies, 0.8);
      const corners = [0, 1, 2].map(() => new THREE.Vector3());
      const at = new THREE.Vector3();
      let [sunk, floating, checked] = [0, 0, 0];
      for (let s = 200; s < 24000; s += step) {
        for (const d of [LANE, 3.6, 5]) {
          rig.put(s, d, 0, 0);
          rig.origin.focus(rig.x, rig.z, true);
          rig.car.present(1, 0);
          shadow.update();
          for (const mesh of patchesIn(scene)) {
            const [places, near, index] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('near'), mesh.geometry.index!];
            for (let k = 0; k < index.count; k += 3) {
              corners.forEach((c, n) => c.fromBufferAttribute(places, index.getX(k + n)).applyMatrix4(mesh.matrix));
              if (near.getX(index.getX(k)) < 0.5) continue; // faded out
              at.copy(corners[0]!).add(corners[1]!).add(corners[2]!).divideScalar(3);
              for (const p of [corners[0]!, at]) {
                const over = p.y - rig.ctx.ground.height(rig.origin.toMapX(p.x), rig.origin.toMapZ(p.z), p.y + 0.5);
                checked++;
                if (over < 0.005) sunk++;
                if (over > 0.06) floating++;
              }
            }
          }
        }
      }
      expect(checked, name).toBeGreaterThan(10000);
      expect(sunk / checked, name).toBeLessThan(0.03);
      expect(floating / checked, name).toBeLessThan(0.02);
      shadow.dispose();
      expect(patchesIn(scene).length).toBe(0);
    }
  });

  it('covers the holes and steps of a trail, and asks for no more heights than before on a road', () => {
    const scene = new THREE.Scene();
    const { ground } = suv.ctx;
    const heights = vi.spyOn(ground, 'height');
    const shadow = new SoftShadow(scene, suv.origin, ground, suv.car.bodies, 0.8);
    const update = () => { heights.mockClear(); shadow.update(); return heights.mock.calls.length; };
    suv.put(5000, LANE);
    expect(update(), 'on the highway').toBe(45);
    /** Whoever looks from 15 degrees above the ground sees it in front of the patch where it stands this much higher, metres: see NEARER. */
    const SEEN = 0.15 * Math.sin((15 * Math.PI) / 180);
    const [a, b, c, at] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    let [bright, checked] = [0, 0];
    for (const id of ['steelhead-crossing', 'condor-ladder']) {
      const trail = suv.section.byways.find((q) => q.id === id)!;
      for (let s = 45; s < trail.length - 40; s += 61.3) {
        const p = trail.at(s);
        suv.origin.focus(p.x, p.z);
        suv.car.place(p.x, trail.height(s, 0), p.z, p.heading, 0);
        suv.car.present(1, 0);
        expect(update(), 'on a trail').toBeLessThan(8 * 45);
        const mesh = patchesIn(scene)[0]!;
        const [places, index] = [mesh.geometry.getAttribute('position'), mesh.geometry.index!];
        for (let k = 0; k < index.count; k += 3) {
          [a, b, c].forEach((v, n) => v.fromBufferAttribute(places, index.getX(k + n)).applyMatrix4(mesh.matrix));
          for (const [u, v] of [[0.33, 0.33], [0.1, 0.45], [0.45, 0.1], [0.45, 0.45], [0.7, 0.15], [0.15, 0.7]] as const) {
            at.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
            if (Math.hypot(at.x - suv.car.object.position.x, at.z - suv.car.object.position.z) > 2.5) continue; // further out it is hardly dark
            checked++;
            if (ground.height(suv.origin.toMapX(at.x), suv.origin.toMapZ(at.z), at.y + 1) - at.y > SEEN) bright++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
    expect(bright / checked).toBeLessThan(0.005); // with the sheet for roads it is one place in sixteen
    shadow.dispose();
    heights.mockRestore();
  });

  it('lies still on the ground until the vehicle has moved a little, and the picture on it follows all the time, also when the origin jumps', () => {
    const { ground } = suv.ctx;
    const { origin, car: { bodies } } = suv;
    const heights = vi.spyOn(ground, 'height');
    const [scene, other] = [new THREE.Scene(), new THREE.Scene()];
    const shadow = new SoftShadow(scene, origin, ground, bodies, 0.8);
    const trail = suv.section.byways.find((q) => q.id === 'condor-ladder')!;
    const asked = (work: () => void) => { heights.mockClear(); work(); return heights.mock.calls.length; };
    const put = (s: number) => {
      const p = trail.at(s);
      suv.car.place(p.x, trail.height(s, 0), p.z, p.heading, 0);
      suv.car.present(1, 0);
    };
    const { x: x0, z: z0 } = trail.at(480);
    origin.focus(x0, z0, true);
    put(480);
    const once = asked(() => shadow.update());
    expect(once).toBe(13 * 25);
    expect(asked(() => { for (let k = 0; k < 290; k++) shadow.update(); }), 'for 290 frames at rest').toBeLessThanOrEqual(29 * once);
    expect(asked(() => { for (let k = 0; k < 290; k++) shadow.update(); }), 'and not never: the ground may have changed').toBeGreaterThan(25 * once);
    const corner = new THREE.Vector3();
    const own = (on: THREE.Scene) => {
      const { matrix, geometry, material } = patchesIn(on)[0]! as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
      return { matrix, places: geometry.getAttribute('position'), near: geometry.getAttribute('near'), looks: material.uniforms.own!.value as { place: THREE.Vector4; size: THREE.Vector4 } };
    };
    let questions = 0;
    const STEP = 0.013; // metres in a frame, 1.7 mph
    for (let k = 0; k < 600; k++) {
      if (k === 300) origin.focus(x0 + 1024, z0, true);
      put(480 + k * STEP);
      questions += asked(() => shadow.update());
      const now = own(scene);
      expect(Math.hypot(now.matrix.elements[12]! - now.looks.place.x, now.matrix.elements[14]! - now.looks.place.y), `metres from the patch to the picture in step ${k}`).toBeLessThan(0.05);
      if (k % 7 && k !== 300) continue;
      const fresh = new SoftShadow(other, origin, ground, bodies, 0.8);
      fresh.update();
      const best = own(other);
      expect(now.looks.place.toArray(), 'the picture').toEqual(best.looks.place.toArray());
      for (let c = 0; c < now.places.count; c++) {
        corner.fromBufferAttribute(now.places, c).applyMatrix4(now.matrix);
        if (now.near.getX(c) < 0.5) continue;
        expect(Math.abs(corner.y - 0.03 - ground.height(origin.toMapX(corner.x), origin.toMapZ(corner.z), corner.y + 1)), `over the ground in step ${k}, metres`).toBeLessThan(0.002);
        expect(Math.abs(now.near.getX(c) - best.near.getX(c))).toBeLessThan(0.3); // another step of a ledge, at most
      }
      fresh.dispose();
    }
    expect(questions).toBeLessThan(0.6 * 600 * once); // put down on one ledge after the other it nods far more than in a drive, where it is a third
    shadow.dispose();
    heights.mockRestore();
  });

  it('does not hang down from a bridge', () => {
    const scene = new THREE.Scene();
    const shadow = new SoftShadow(scene, truck.origin, truck.ctx.ground, truck.car.bodies, 0.8);
    const { road, section, origin } = truck;
    const corner = new THREE.Vector3();
    let beyond = 0;
    for (const { s0, s1 } of section.features.bridges) {
      for (const [d, way] of [[LANE, 1], [3.2, 1], [-LANE, -1]] as const) {
        truck.put((s0 + s1) / 2, d, way > 0 ? 0 : Math.PI);
        shadow.update();
        for (const mesh of patchesIn(scene)) {
          const [places, near] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('near')];
          for (let k = 0; k < places.count; k++) {
            corner.fromBufferAttribute(places, k).applyMatrix4(mesh.matrix);
            if (near.getX(k)) continue;
            beyond++;
            const deck = road.height(road.nearest(origin.toMapX(corner.x), origin.toMapZ(corner.z)).s, 0);
            expect(corner.y - deck, `metres above the road on the bridge from ${s0.toFixed(0)}`).toBeGreaterThan(-2);
          }
        }
      }
    }
    expect(beyond, 'corners beyond the edge').toBeGreaterThan(20);
    shadow.dispose();
  });

  it('fades away under a truck in the air, and is still there under one on its side', () => {
    const scene = new THREE.Scene();
    const shadow = new SoftShadow(scene, truck.origin, truck.ctx.ground, truck.car.bodies, 0.8);
    truck.put(2300, LANE);
    const near = () => {
      shadow.update();
      return patchesIn(scene).map((m) => (m.visible ? Math.max(...m.geometry.getAttribute('near').array) : 0));
    };
    const lift = (metres: number) => { for (const { object } of truck.car.bodies) object.position.y += metres; };
    expect(Math.min(...near())).toBeGreaterThan(0.95);
    lift(0.8);
    for (const v of near()) expect(Math.abs(v - 0.5)).toBeLessThan(0.1);
    lift(1.2);
    expect(near()).toEqual([0, 0]);
    lift(-2);
    // on its side, the box around it rests on the ground
    for (const { object, middle, width, height, restHeight } of truck.car.bodies) {
      const road = object.position.y - restHeight;
      object.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
      object.position.y += road + width / 2 - (object.position.y + middle.clone().applyQuaternion(object.quaternion).y);
      expect(height).toBeGreaterThan(width);
    }
    expect(Math.min(...near())).toBeGreaterThan(0.95);
    for (const m of patchesIn(scene)) expect((m.material as THREE.ShaderMaterial).uniforms.own!.value.lies).toBe(1);
    shadow.dispose();
  });

  it('is dark all over under a car, as wide as its body', () => {
    const at = shade(car.car.bodies[0]!);
    const { width, length } = PHYSICS.sedan.size;
    expect(at(0, 0)).toBeGreaterThan(0.99);
    expect(at(width / 2, 0)).toBeGreaterThan(0.3);
    expect(at(width / 2, 0)).toBeLessThan(0.7);
    expect(at(width / 2 + 0.4, 0)).toBeLessThan(0.05);
    expect(at(0, length / 2 + 0.4)).toBeLessThan(0.05);
  });

  it('is darkest at the wheels of the trailer, soft and wide under its high floor, and nothing at the rim', () => {
    const body = truck.car.bodies[1]!;
    const at = shade(body);
    const { size, track, wheelbase, tandem, kingpin } = PHYSICS.trailer;
    /** Ahead of the middle of the box, for a place behind the kingpin. */
    const behind = (metres: number) => size.length / 2 - kingpin - metres;
    const wheel = at(track / 2, behind(wheelbase - tandem / 2));
    const floor = at(0, behind(5));
    expect(wheel).toBeGreaterThan(0.97);
    expect(floor).toBeGreaterThan(0.75);
    expect(floor).toBeLessThan(wheel - 0.03);
    const [edge, beside, rim] = [size.width / 2, size.width / 2 + 0.5, size.width / 2 + 1.2].map((x) => at(x, behind(5)));
    expect(edge).toBeGreaterThan(0.5);
    expect(beside).toBeGreaterThan(0.15);
    expect(beside).toBeLessThan(0.7 * edge!);
    expect(rim).toBeLessThan(0.02);
    // no edge anywhere: from one centimetre to the next it hardly changes
    let steepest = 0;
    for (let x = 0; x < 2.6; x += 0.05) steepest = Math.max(steepest, Math.abs(at(x + 0.05, behind(5)) - at(x, behind(5))));
    expect(steepest).toBeLessThan(0.12);
  });

  it('lets light in between the cab and the drive wheels of the tractor', () => {
    const body = truck.car.bodies[0]!;
    const at = shade(body);
    const { bodywork, wheelbase, tandem, track } = PHYSICS.truck;
    /** Ahead of the middle of the box, for a place behind the front axle. */
    const behind = (metres: number) => body.length / 2 - bodywork.nose - metres;
    const [cab, gap, wheels] = [bodywork.cabBack - 1, bodywork.cabBack + 0.55, wheelbase - tandem / 2].map((m) => at(0.9, behind(m)));
    expect(cab).toBeGreaterThan(0.95);
    expect(wheels).toBeGreaterThan(0.95);
    expect(gap).toBeLessThan(0.6);
    expect(at(track.front / 2, behind(0))).toBeGreaterThan(0.97);
  });
});

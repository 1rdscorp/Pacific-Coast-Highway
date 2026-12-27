/**
 * The windshield wipers of a model: objects called `wiper_left`, `wiper_right`, or `wiper_` and a word of your own. The origin of each is the axle on which it
 * turns, and it lies there as it does at rest.
 *
 * A windshield is bent, by more than ten centimetres in a car, and a real blade is pressed onto it by a spring and bends with it. So a wiper is not turned as a
 * whole. Every corner of it goes round on the glass as if that were flat, and keeps its height above it. Which way it turns, and how far, follows from the
 * shape of the glass.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WiperSettings } from '../config/wipers';
import type { Pane } from './panes';
import type { Outside } from './Vehicle';
import { WiperMotion } from './WiperMotion';

const NAME = /^wiper_/;
/**
 * What is nearer to the axle than this is not the blade, metres. The rubber is what is no higher above the glass than the lowest place of the blade and so much
 * more.
 */
const HUB = 0.045;
const RUBBER = 0.004;
/** Looking for how far a blade can turn: in such steps, radians, at these shares of its length, and it stays so far away from the edge, radians. */
const LOOK = { step: 0.03, places: [0.55, 0.96], clear: 0.03 };
/** Slopes of the glass are measured over so many metres. */
const SLOPE = 0.02;

/** The rubber of one wiper on the glass: its two ends in the coordinates of the pane, metres. */
export interface Blade { near: THREE.Vector2; far: THREE.Vector2 }

interface Wiper {
  /** On the flat sheet of the pane. */
  axle: THREE.Vector2;
  /** Radians, positive from left to up, and at rest 0. */
  turn: number;
  rubber: { near: THREE.Vector2; far: THREE.Vector2 };
  /** The first and the last of its corners in the common shape. */
  from: number;
  to: number;
}

export class Wipers {
  readonly motion: WiperMotion;
  /** Where the rubber of each is now, and where it was at the last update. */
  readonly blades: { now: Blade; before: Blade }[];
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
  private readonly wipers: Wiper[] = [];
  /** Of every corner at rest: metres to the left of its axle, up from it, and above the glass; and which way it faces on glass that is flat. */
  private readonly rest: Float32Array;
  private readonly facing: Float32Array;
  private shown = 0;

  /** Null if the model has none, or if they are not where a windshield is. */
  static of(model: THREE.Object3D, pane: Pane | undefined, settings: WiperSettings): Wipers | null {
    const objects: THREE.Object3D[] = [];
    model.traverse((o) => { if (NAME.test(o.name) && !(o.parent && NAME.test(o.parent.name))) objects.push(o); });
    if (!pane || !objects.length) return null;
    const wipers = new Wipers(model, pane, settings, objects);
    return wipers.wipers.length ? wipers : null;
  }

  private constructor(model: THREE.Object3D, private readonly pane: Pane, settings: WiperSettings, objects: readonly THREE.Object3D[]) {
    this.motion = new WiperMotion(settings);
    model.updateWorldMatrix(true, true);
    const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const shapes: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    let count = 0;
    for (const object of objects) {
      const axle = pane.onSheet(object.getWorldPosition(place).applyMatrix4(toModel), new THREE.Vector3());
      const from = count;
      object.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const shape = plainShape(part.geometry as THREE.BufferGeometry, whole.multiplyMatrices(toModel, part.matrixWorld));
        shapes.push(shape);
        materials.push([part.material].flat()[0] as THREE.Material);
        count += shape.getAttribute('position').count;
      });
      const rubber = { near: new THREE.Vector2(), far: new THREE.Vector2() };
      if (count > from) this.wipers.push({ axle: new THREE.Vector2(axle.x, axle.y), turn: 0, rubber, from, to: count });
    }
    const alike = materials.every((m) => m === materials[0]);
    const shape = shapes.length ? mergeGeometries(shapes, !alike) : new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(shape, alike ? materials[0] : materials);
    this.mesh.name = 'wipers';
    this.mesh.receiveShadow = true;
    for (const name of ['position', 'normal']) (shape.getAttribute(name) as THREE.BufferAttribute | undefined)?.setUsage(THREE.DynamicDrawUsage);
    this.rest = new Float32Array(count * 3);
    this.facing = new Float32Array(count * 3);
    for (const wiper of this.wipers) this.layDown(wiper, settings);
    shape.computeBoundingSphere();
    if (shape.boundingSphere) shape.boundingSphere.radius *= 2; // it swings about at the foot of the glass
    this.blades = this.wipers.map(({ rubber, axle }) => {
      const blade = (): Blade => ({ near: rubber.near.clone().add(axle), far: rubber.far.clone().add(axle) });
      return { now: blade(), before: blade() };
    });
    if (!this.wipers.length) return;
    for (const object of objects) object.removeFromParent();
    model.add(this.mesh);
  }

  /** Measures one wiper on the glass, and finds out how far it can turn. */
  private layDown(wiper: Wiper, { turn }: WiperSettings): void {
    const { pane, rest, facing, mesh: { geometry } } = this;
    const [at, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
    const { axle, rubber, from, to } = wiper;
    let lowest = Infinity;
    const reach = (k: number): number => Math.hypot(rest[3 * k]!, rest[3 * k + 1]!);
    for (let k = from; k < to; k++) {
      pane.onSheet(place.fromBufferAttribute(at, k), place);
      const { x: a, y: b, z: c } = place;
      rest.set([a - axle.x, b - axle.y, c - pane.height(a, b)], 3 * k);
      if (reach(k) > HUB) lowest = Math.min(lowest, rest[3 * k + 2]!);
      place.fromBufferAttribute(normal, k);
      const [x, y, z] = [place.dot(pane.u), place.dot(pane.v), place.dot(pane.out)];
      facing.set([x + this.slope(a, b, 1, 0) * z, y + this.slope(a, b, 0, 1) * z, z], 3 * k);
    }
    const touching = Array.from({ length: to - from }, (_, k) => from + k).filter((k) => reach(k) > HUB && rest[3 * k + 2]! < lowest + RUBBER);
    const spot = (k: number) => new THREE.Vector2(rest[3 * k]!, rest[3 * k + 1]!);
    const furthest = (from: THREE.Vector2) => touching.map(spot)
      .reduce((best, p) => (p.distanceToSquared(from) > best.distanceToSquared(from) ? p : best), from.clone());
    rubber.far.copy(furthest(new THREE.Vector2()));
    rubber.near.copy(furthest(rubber.far));
    // it wipes upwards, as far as there is glass
    const way = rubber.near.x + rubber.far.x > 0 ? 1 : -1;
    const most = (turn * Math.PI) / 180;
    const onGlass = (angle: number): boolean => LOOK.places.every((share) => {
      const p = rubber.near.clone().lerp(rubber.far, share).rotateAround(new THREE.Vector2(), way * angle).add(axle);
      return pane.has(p.x, p.y);
    });
    let angle = 0;
    while (angle < most && !onGlass(angle)) angle += LOOK.step;
    const begins = angle < most ? angle : 0;
    for (angle = begins; angle + LOOK.step < most && onGlass(angle + LOOK.step); angle += LOOK.step);
    wiper.turn = way * (angle + LOOK.step >= most ? most : Math.max(0, angle - LOOK.clear));
  }

  /** How much the glass rises above the flat sheet for every metre to the left, or up. */
  private slope(a: number, b: number, left: number, up: number): number {
    const { pane } = this;
    return (pane.height(a + left * SLOPE, b + up * SLOPE) - pane.height(a - left * SLOPE, b - up * SLOPE)) / (2 * SLOPE);
  }

  /** How far up they are: 0 at rest, 1 at the far end. */
  get share(): number {
    return this.motion.share;
  }

  /** Once per frame. `speed` is that of Vehicle.outside. */
  update(dt: number, speed: Outside['wipers']): void {
    const { motion, blades } = this;
    if (dt > 0) motion.update(dt, speed);
    for (const { now, before } of blades) {
      before.near.copy(now.near);
      before.far.copy(now.far);
    }
    if (motion.share === this.shown) return;
    this.show(motion.share);
  }

  /** Lays them on the glass at this share of their way. */
  show(share: number): void {
    this.shown = share;
    const { pane, rest, facing, wipers, blades, mesh: { geometry } } = this;
    const at = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
    const { u, v, out } = pane;
    wipers.forEach(({ axle, turn, rubber, from, to }, i) => {
      const [c, s] = [Math.cos(share * turn), Math.sin(share * turn)];
      for (let k = from; k < to; k++) {
        const [x, y] = [rest[3 * k]!, rest[3 * k + 1]!];
        const [a, b] = [axle.x + x * c - y * s, axle.y + x * s + y * c];
        pane.inModel(a, b, pane.height(a, b) + rest[3 * k + 2]!, place);
        at.setXYZ(k, place.x, place.y, place.z);
        const [nx, ny, nz] = [facing[3 * k]!, facing[3 * k + 1]!, facing[3 * k + 2]!];
        const [p, q] = [nx * c - ny * s - this.slope(a, b, 1, 0) * nz, nx * s + ny * c - this.slope(a, b, 0, 1) * nz];
        place.set(0, 0, 0).addScaledVector(u, p).addScaledVector(v, q).addScaledVector(out, nz).normalize();
        normal.setXYZ(k, place.x, place.y, place.z);
      }
      for (const end of ['near', 'far'] as const) {
        const { x, y } = rubber[end];
        blades[i]!.now[end].set(axle.x + x * c - y * s, axle.y + x * s + y * c);
      }
    });
    at.needsUpdate = normal.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}

/** A shape in the frame of the model, with plain numbers, however the file has stored them. */
function plainShape(geometry: THREE.BufferGeometry, into: THREE.Matrix4): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  const { count } = geometry.getAttribute('position');
  for (const [name, list] of Object.entries(geometry.attributes) as [string, THREE.BufferAttribute][]) {
    const all = new Float32Array(count * list.itemSize);
    for (let k = 0; k < count; k++) for (let i = 0; i < list.itemSize; i++) all[k * list.itemSize + i] = list.getComponent(k, i);
    shape.setAttribute(name, new THREE.BufferAttribute(all, list.itemSize));
  }
  const index = geometry.getIndex();
  shape.setIndex(Array.from({ length: (index ?? geometry.getAttribute('position')).count }, (_, k) => (index ? index.getX(k) : k)));
  if (!shape.getAttribute('normal')) shape.computeVertexNormals();
  return shape.applyMatrix4(into);
}

const place = new THREE.Vector3();
const whole = new THREE.Matrix4();

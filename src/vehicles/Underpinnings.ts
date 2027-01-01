/**
 * What moves between the wheels and the body: beam axles, springs, shock absorbers, arms and links. docs/MODELS.md lists the names of these objects. All of them are made as they are while the vehicle
 * stands level, and nobody has to say where they are joined: that follows from their shape.
 *
 * They are painted together, in one draw call if they share a material. So no object is left of any of them that could be moved: when a wheel has moved, every corner is worked out anew.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BeamAxle } from './BeamAxle';
import { sortPieces } from './loosePieces';
import { plainShape } from './plainShape';
import { endsOf, Span } from './Span';

/** A beam and its end of the vehicle; a part that belongs to one wheel; or a link, which finds its beam by itself. */
const NAME = /^(?:axle_(front|rear)|(spring|shock|arm)_(?:\w+_)?([fr][lr])|link_\w+)$/;
/** What is inside has nothing to do with the wheels, whatever it is called. */
const INSIDE = /^cabin(_far)?$/;
/** No corner is worked out anew before a wheel has moved by so much, metres: less cannot be seen. */
const STILL = 0.0002;
/**
 * A piece that reaches from before the first to beyond the second of these shares of the length of its part joins both ends, and is stretched. A shorter one keeps its shape and goes with the end that it is
 * nearer to: so the rod of a shock absorber slides out of its tube.
 */
const JOINS = [0.15, 0.85] as const;
/** No corner gets further from where it was made than this, metres. */
const REACH = 0.4;

/** The beam that ties the two wheels of an axle together, if there is one, and how far each hub is above the place where it was made, metres. */
export interface Axle { beam: BeamAxle | null; left: { readonly up: number }; right: { readonly up: number } }
export type Axles = Readonly<Record<'f' | 'r', Axle>>;

/** A piece, and what has moved it from where it was made. */
interface Piece { shape: THREE.BufferGeometry; to: THREE.Matrix4 }
/** All of one material: a mesh, the corners in it that move alike, from one number to the next, and where they were made and which way they faced. */
interface Group {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  ranges: { from: number; to: number; moved: THREE.Matrix4 }[];
  made: { at: Float32Array; facing: Float32Array };
}

export class Underpinnings {
  private readonly groups: Group[];
  private readonly spans: Span[] = [];
  /** The arms of each wheel. */
  private readonly arms = new Map<string, Span[]>();
  /** How the axles stand, and how they stood when the corners were worked out last. */
  private readonly stand = new Float64Array(6);
  private readonly shown = new Float64Array(6).fill(NaN);

  /** Takes them out of a model and puts one shape of all of them into it. Null if there are none. */
  static of(model: THREE.Object3D, axles: Axles): Underpinnings | null {
    const objects: THREE.Object3D[] = [];
    const visit = (o: THREE.Object3D): void => {
      if (NAME.test(o.name)) objects.push(o);
      else if (!INSIDE.test(o.name)) o.children.forEach(visit);
    };
    visit(model);
    return objects.length ? new Underpinnings(model, axles, objects) : null;
  }

  private constructor(model: THREE.Object3D, private readonly axles: Axles, objects: readonly THREE.Object3D[]) {
    model.updateWorldMatrix(true, true);
    const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
    /** Those that can be painted together: of one material, and with the same things known of every corner. */
    const alike = new Map<string, { material: THREE.Material; pieces: Piece[] }>();
    const isArm = ({ name }: THREE.Object3D) => Number(name.startsWith('arm'));
    for (const object of [...objects].sort((a, b) => isArm(b) - isArm(a))) { // arms first: a spring may stand on one
      const meshes: THREE.Mesh[] = [];
      object.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      object.removeFromParent();
      if (!meshes.length) continue;
      const shapes = meshes.map((mesh) => plainShape(mesh.geometry as THREE.BufferGeometry, whole.multiplyMatrices(toModel, mesh.matrixWorld)));
      const apart = this.join(object.name, shapes);
      shapes.forEach((shape, i) => {
        const material = [meshes[i]!.material].flat()[0] as THREE.Material;
        const kind = [material.uuid, ...Object.entries(shape.attributes).map(([name, { itemSize }]) => `${name} ${itemSize}`).sort()].join();
        if (!alike.has(kind)) alike.set(kind, { material, pieces: [] });
        alike.get(kind)!.pieces.push(...apart(shape));
      });
    }
    this.groups = [...alike.values()].map(({ material, pieces }) => together(material, pieces));
    for (const { mesh } of this.groups) model.add(mesh);
    this.show();
  }

  /** Finds out what a part hangs on. The answer takes its shapes apart into pieces that move alike. */
  private join(name: string, shapes: readonly THREE.BufferGeometry[]): (shape: THREE.BufferGeometry) => Piece[] {
    const [, end, kind, corner] = NAME.exec(name)!;
    if (end) {
      const moved = this.axles[end === 'front' ? 'f' : 'r'].beam?.moved ?? new THREE.Matrix4();
      return (shape) => [{ shape, to: moved }];
    }
    const span = kind ? this.standing(kind, corner!, shapes) : this.linked(shapes);
    if (!span) return (shape) => [{ shape, to: new THREE.Matrix4() }];
    this.spans.push(span);
    return (shape) => sortPieces(shape, (corners) => {
      const shares = corners.map((p) => span.share(p));
      const [from, to] = [shares.reduce((a, b) => Math.min(a, b)), shares.reduce((a, b) => Math.max(a, b))];
      return from < JOINS[0] && to > JOINS[1] ? span.stretched : from + to < 1 ? span.stayed : span.gone;
    });
  }

  /** A link leads from the body to the beam that one of its ends is nearer to. */
  private linked(shapes: readonly THREE.BufferGeometry[]): Span | null {
    const [one, other] = endsOf(shapes);
    const beams = [this.axles.f.beam, this.axles.r.beam].filter((beam) => !!beam);
    const near = (end: THREE.Vector3): number => Math.min(...beams.map((beam) => beam.distance(end)));
    const [stays, goes] = near(one) < near(other) ? [other, one] : [one, other];
    const beam = beams.find((b) => b.distance(goes) === near(goes));
    return beam ? new Span(stays, goes, (end) => { end.applyMatrix4(beam.moved); }) : null;
  }

  /** An arm leads from the body to its wheel. Of a spring and a shock absorber the lower end stands on the beam, or else on the lowest arm of the wheel. */
  private standing(kind: string, corner: string, shapes: readonly THREE.BufferGeometry[]): Span {
    const { beam, left, right } = this.axles[corner[0] as 'f' | 'r'];
    const hub = corner[1] === 'l' ? left : right;
    const withHub = (place: THREE.Vector3): void => { place.y += hub.up; };
    if (kind === 'arm') {
      const [stays, goes] = endsOf(shapes, 'x').sort((a, b) => Math.abs(a.x) - Math.abs(b.x)) as [THREE.Vector3, THREE.Vector3];
      const arm = new Span(stays, goes, withHub);
      this.arms.set(corner, [...(this.arms.get(corner) ?? []), arm]);
      return arm;
    }
    const [goes, stays] = endsOf(shapes, 'y');
    const arm = this.arms.get(corner)?.reduce((low, next) => (next.goes.y < low.goes.y ? next : low));
    const moved = beam?.moved ?? arm?.stretched;
    return new Span(stays, goes, moved ? (place) => { place.applyMatrix4(moved); } : withHub);
  }

  /** Once per frame while they can be seen. */
  show(): void {
    if (!this.haveMoved()) return;
    for (const span of this.spans) span.follow();
    for (const { mesh: { geometry }, ranges, made } of this.groups) {
      const [at, facing] = [geometry.getAttribute('position') as THREE.BufferAttribute, geometry.getAttribute('normal') as THREE.BufferAttribute];
      for (const { from, to, moved } of ranges) {
        place(made.at, at.array as Float32Array, from, to, moved.elements);
        face(made.facing, facing.array as Float32Array, from, to, square.getNormalMatrix(moved).elements);
      }
      at.needsUpdate = facing.needsUpdate = true;
    }
  }

  /** Whether an axle stands another way than when this was asked last. */
  private haveMoved(): boolean {
    const { stand, shown, axles: { f, r } } = this;
    [stand[0], stand[1], stand[2]] = [f.left.up, f.right.up, f.beam?.aside ?? 0];
    [stand[3], stand[4], stand[5]] = [r.left.up, r.right.up, r.beam?.aside ?? 0];
    if (stand.every((v, k) => Math.abs(v - shown[k]!) < STILL)) return false;
    shown.set(stand);
    return true;
  }

  set visible(on: boolean) {
    for (const { mesh } of this.groups) mesh.visible = on;
  }

  dispose(): void {
    for (const { mesh } of this.groups) mesh.geometry.dispose();
  }
}

/** One mesh of pieces that look alike. */
function together(material: THREE.Material, pieces: readonly Piece[]): Group {
  let count = 0;
  const ranges = pieces.map(({ shape, to }) => ({ from: count, to: (count += shape.getAttribute('position').count), moved: to }));
  const shape = mergeGeometries(pieces.map((piece) => piece.shape))!;
  const mesh = new THREE.Mesh(shape, material);
  mesh.name = 'underpinnings';
  mesh.castShadow = mesh.receiveShadow = true;
  const [at, facing] = [shape.getAttribute('position') as THREE.BufferAttribute, shape.getAttribute('normal') as THREE.BufferAttribute];
  for (const list of [at, facing]) list.setUsage(THREE.DynamicDrawUsage);
  shape.computeBoundingSphere();
  shape.boundingSphere!.radius += REACH;
  return { mesh, ranges, made: { at: Float32Array.from(at.array), facing: Float32Array.from(facing.array) } };
}

/** Moves corners by the sixteen numbers of a matrix, from one list of places into another. Thousands of them in a frame: so this makes no lists. */
function place(made: Float32Array, into: Float32Array, from: number, to: number, e: readonly number[]): void {
  const [xx, xy, xz, , yx, yy, yz, , zx, zy, zz, , x0, y0, z0] = e as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  for (let k = 3 * from; k < 3 * to; k += 3) {
    const x = made[k]!;
    const y = made[k + 1]!;
    const z = made[k + 2]!;
    into[k] = xx * x + yx * y + zx * z + x0;
    into[k + 1] = xy * x + yy * y + zy * z + y0;
    into[k + 2] = xz * x + yz * y + zz * z + z0;
  }
}

/** The same for the ways that they face, by the nine numbers for those. How long these ways are does not matter to the shader. */
function face(made: Float32Array, into: Float32Array, from: number, to: number, e: readonly number[]): void {
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = e as [number, number, number, number, number, number, number, number, number];
  for (let k = 3 * from; k < 3 * to; k += 3) {
    const x = made[k]!;
    const y = made[k + 1]!;
    const z = made[k + 2]!;
    into[k] = xx * x + yx * y + zx * z;
    into[k + 1] = xy * x + yy * y + zy * z;
    into[k + 2] = xz * x + yz * y + zz * z;
  }
}

const whole = new THREE.Matrix4();
const square = new THREE.Matrix3();

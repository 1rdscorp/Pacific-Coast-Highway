/**
 * The cable of the winch as one sees it: a thin rope from the bumper to the hook, straight under load and lying on the ground while it is slack, and the strap around the tree, rock or stake that holds it.
 * All of it is one mesh whose corners are worked out anew in every frame, for as long as the hook is on something.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { clamp, lerp } from '../../core/math';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { VehicleContext, WinchAnchor } from '../Vehicle';
import type { Winch } from './Winch';

/** Rope of 3/8 inch: half of that, metres. From further away it is never thinner than this many pixels of a window 1,080 high. */
const ROPE = { half: 0.0055, pixels: 1 } as const;
const PIXEL = 1 / 1080;
/** Rings along the rope and corners of each; places of the strap around the anchor, half its width and its thickness, metres. */
const RINGS = 30;
const CORNERS = 5;
const STRAP = { places: 34, half: 0.03, thick: 0.006 } as const;
/** In so many directions the side of an anchor is measured, and the strap leaves that alone by so much, metres. */
const SIDES = 48;
const BESIDE = 0.008;
const COLOURS = { rope: 0xb84a26, strap: 0xc9b26a, hook: 0x3a3c3f } as const;
/** It lies so far above the ground, metres. */
const LIES = 0.012;
/** It is drawn in the first frames, with nothing to see, so that no shader has to be prepared when somebody hooks on. */
const WARM_UP = 3;
/** What a model may have: the hook as it hangs in the bumper while nobody needs it. */
const STOWED = 'winch_hook';

/** A hook that points along +z, its eye at the origin: bent steel, and a shackle that closes around the ends of the strap. */
function hook(): THREE.BufferGeometry[] {
  const bow = new THREE.TorusGeometry(0.034, 0.009, 5, 9, 1.5 * Math.PI).rotateZ(-0.75 * Math.PI).rotateY(Math.PI / 2).translate(0, 0, 0.075);
  const shank = new THREE.CylinderGeometry(0.011, 0.014, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0, 0.022);
  const shackle = new THREE.TorusGeometry(0.026, 0.008, 5, 8).rotateX(Math.PI / 2).translate(0, 0, 0.125);
  return [bow, shank, shackle];
}

/** The stake, where the strap goes around it at the origin: a bar with a handle that leans back, away from a cable that comes from -z. The blade at its end is in the ground. */
function stake(): THREE.BufferGeometry[] {
  const bar = new THREE.BoxGeometry(0.05, 1.1, 0.05).translate(0, -0.055, 0);
  const handle = new THREE.BoxGeometry(0.3, 0.035, 0.035).translate(0, 0.5, 0);
  return [bar, handle].map((g) => g.rotateX(0.45));
}

/** All corners of some shapes, three for each triangle. */
interface Corners { positions: Float32Array; normals: Float32Array }
function corners(shapes: readonly THREE.BufferGeometry[]): Corners {
  const flat = shapes.map((g) => g.toNonIndexed());
  const join = (name: string): Float32Array => Float32Array.from(flat.flatMap((g) => [...g.getAttribute(name).array]));
  return { positions: join('position'), normals: join('normal') };
}
const NOTHING: Corners = { positions: new Float32Array(0), normals: new Float32Array(0) };

export class WinchRope {
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private positions = new Float32Array(0);
  private normals = new Float32Array(0);
  /** The corners of hook and stake in their own frames. */
  private steel = NOTHING;
  private stake = NOTHING;
  /** The rope from ring to ring, counted from the anchor's place in the scene. */
  private readonly rings = Array.from({ length: RINGS }, () => new THREE.Vector3());
  private readonly camera = new THREE.Vector3();
  /** From the middle of the anchor to its side, all around, metres: a boulder is no cylinder. */
  private readonly outline = new Float32Array(SIDES);
  private around: WinchAnchor | null = null;
  private stowed: THREE.Object3D | null = null;
  private at = 0;
  private warm = WARM_UP;

  constructor(private readonly physics: PhysicsWorld, private readonly ctx: VehicleContext, private readonly winch: Winch) {}

  /** From where it is looked at, in the scene. */
  seenFrom(camera: THREE.Camera): void {
    this.camera.copy(camera.position);
  }

  /** Once per frame. `vehicle` is the model, which stands where one sees it. */
  present(vehicle: THREE.Object3D): void {
    const { winch, ctx: { origin } } = this;
    const { anchor } = winch;
    const mesh = (this.mesh ??= this.make(vehicle));
    mesh.visible = anchor !== null || this.warm > 0;
    this.warm = anchor ? 0 : Math.max(0, this.warm - 1);
    if (this.stowed) this.stowed.visible = anchor === null;
    if (!anchor) return;
    mesh.position.set(origin.toLocalX(anchor.x), anchor.y, origin.toLocalZ(anchor.z));
    vehicle.updateWorldMatrix(true, false);
    this.run(vehicle, mesh.position);
    this.at = 0;
    this.rope(mesh.position);
    if (anchor !== this.around) this.measure(anchor);
    this.hang();
    const { position, normal } = mesh.geometry.attributes;
    position!.needsUpdate = normal!.needsUpdate = true;
  }

  /** A place that the taut rope touches, from the bumper on, counted from `zero` in the scene. On a vehicle that lies on its side the first leg goes along it, to the edge over which the cable is led. */
  private corner(k: number, vehicle: THREE.Object3D, zero: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const { winch, ctx: { origin } } = this;
    const legs = winch.rights ? 2 : 1;
    if (k < legs) vehicle.localToWorld(out.copy(k ? winch.edge : winch.mouth));
    else {
      const { x, y, z } = winch.line.points[k - legs + 1]!;
      out.set(origin.toLocalX(x), y, origin.toLocalZ(z));
    }
    return out.sub(zero);
  }

  /** Lays the middle of the rope: along the taut way, and below it by as much as it hangs through. */
  private run(vehicle: THREE.Object3D, zero: THREE.Vector3): void {
    const { rings, winch: { line, bound, rights, stretch } } = this;
    const last = line.count - (rights ? 0 : 1);
    let whole = 0;
    for (let k = 0; k < last; k++) whole += this.corner(k, vehicle, zero, from).distanceTo(this.corner(k + 1, vehicle, zero, to));
    const length = Math.max(0.05, whole - bound);
    const sag = Math.sqrt((3 / 8) * length * Math.max(0, -stretch));
    const aboard = whole - line.length; // so much of it lies along the vehicle
    let leg = -1;
    let passed = 0;
    let long = 0;
    for (let n = 0; n < RINGS; n++) {
      const t = n / (RINGS - 1);
      const along = t * length;
      while (leg < 0 || (leg < last - 1 && along > passed + long)) {
        passed += long;
        leg++;
        long = this.corner(leg, vehicle, zero, from).distanceTo(this.corner(leg + 1, vehicle, zero, to));
      }
      const ring = rings[n]!.lerpVectors(from, to, clamp((along - passed) / Math.max(long, 1e-3), 0, 1));
      const ground = line.below(whole - along) - zero.y + LIES;
      if (sag > 0.005 && along > aboard) ring.y = Math.max(Math.min(ring.y, ground), ring.y - 4 * sag * t * (1 - t));
    }
  }

  private put(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    const { positions, normals, at } = this;
    positions[at] = x; positions[at + 1] = y; positions[at + 2] = z;
    normals[at] = nx; normals[at + 1] = ny; normals[at + 2] = nz;
    this.at += 3;
  }

  /** The skin of the rope. */
  private rope(zero: THREE.Vector3): void {
    const { rings } = this;
    for (let n = 0; n < RINGS; n++) {
      const p = rings[n]!;
      way.subVectors(rings[Math.min(RINGS - 1, n + 1)]!, rings[Math.max(0, n - 1)]!).normalize();
      aside.set(way.z, 0, -way.x).normalize();
      above.crossVectors(way, aside);
      const r = Math.max(ROPE.half, ROPE.pixels * PIXEL * from.addVectors(p, zero).distanceTo(this.camera));
      const round = Math.min(1, (ROPE.half / r) ** 2); // from afar all of it is as bright as its upper side, or light and dark pixels would take turns along it
      for (let c = 0; c < CORNERS; c++) {
        const a = (c / CORNERS) * 2 * Math.PI;
        to.copy(aside).multiplyScalar(Math.cos(a)).addScaledVector(above, Math.sin(a));
        const lit = facing.copy(above).lerp(to, round).normalize();
        this.put(p.x + r * to.x, p.y + r * to.y, p.z + r * to.z, lit.x, lit.y, lit.z);
      }
    }
  }

  /** Finds out how far the sides of an anchor are from its middle where the strap goes around it. Trunks and posts are round. */
  private measure(anchor: WinchAnchor): void {
    const { physics } = this;
    this.around = anchor;
    this.outline.fill(anchor.radius + BESIDE);
    if (anchor.what !== 'boulder') return;
    const origin = { x: physics.toLocalX(anchor.x), y: anchor.y, z: physics.toLocalZ(anchor.z) };
    const stones: RAPIER.Collider[] = [];
    physics.world.intersectionsWithPoint(origin, (c) => stones.push(c) > 0, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, (c) => c.shapeType() === RAPIER.ShapeType.ConvexPolyhedron);
    for (let k = 0; k < SIDES && stones.length; k++) {
      const a = (k / SIDES) * 2 * Math.PI;
      const ray = new RAPIER.Ray(origin, { x: Math.cos(a), y: 0, z: Math.sin(a) });
      const far = Math.max(...stones.map((c) => c.castRay(ray, 2 * anchor.radius, false)));
      if (far > 0) this.outline[k] = far + BESIDE;
    }
  }

  /** The same between two of these directions. */
  private side(a: number): number {
    const at = ((a / (2 * Math.PI)) % 1 + 1) * SIDES;
    const k = Math.floor(at);
    return lerp(this.outline[k % SIDES]!, this.outline[(k + 1) % SIDES]!, at - k);
  }

  /** How far from the way to the hook, to one side, a strap that comes from `tip` metres before the middle first touches the anchor: where that looks widest. */
  private touches(towards: number, sign: 1 | -1, tip: number): number {
    let [widest, at] = [-Infinity, 0];
    for (let k = 1; k <= SIDES / 2; k++) {
      const a = (k / SIDES) * 2 * Math.PI;
      const r = this.side(towards + sign * a);
      const wide = Math.atan2(r * Math.sin(a), tip - r * Math.cos(a));
      if (wide > widest) [widest, at] = [wide, a];
    }
    return at;
  }

  /** Hook and strap, in the direction in which the rope arrives. The anchor stands at the origin. */
  private hang(): void {
    const end = this.rings[RINGS - 1]!;
    way.copy(end).negate();
    const far = way.length();
    way.divideScalar(Math.max(far, 1e-3));
    this.place(this.steel, turn.setFromUnitVectors(AHEAD, way), end);
    // without one all of its corners lie in one place, and nobody sees it
    this.place(this.stake, turn.setFromUnitVectors(AHEAD, aside.copy(way).setY(0).normalize()), ORIGIN, this.around?.what === 'stake' ? 1 : 0);
    // from the shackle along one side, around the back and along the other side
    const towards = Math.atan2(-way.z, -way.x);
    const tip = Math.max(far - 0.125, this.side(towards) + 0.02);
    const [one, other] = [this.touches(towards, 1, tip), this.touches(towards, -1, tip)];
    for (let n = 0; n < STRAP.places; n++) {
      const first = n === 0, last = n === STRAP.places - 1;
      const a = towards + (first || last ? 0 : lerp(one, 2 * Math.PI - other, (n - 1) / (STRAP.places - 3)));
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const away = first || last ? tip : this.side(a);
      const y = first || last ? -way.y * tip : 0;
      const open = first ? towards + one : last ? towards - other : a; // the way that the strap faces there
      const [nx, nz] = [Math.cos(open), Math.sin(open)];
      const half = first || last ? STRAP.half * 0.5 : STRAP.half;
      for (const side of [1, -1]) for (const edge of [1, -1]) {
        const off = side * STRAP.thick * 0.5;
        this.put(cos * away + nx * off, y + edge * half, sin * away + nz * off, side * nx, 0, side * nz);
      }
    }
  }

  private place({ positions, normals }: Corners, turned: THREE.Quaternion, at: THREE.Vector3, size = 1): void {
    for (let k = 0; k < positions.length; k += 3) {
      from.fromArray(positions, k).multiplyScalar(size).applyQuaternion(turned).add(at);
      to.fromArray(normals, k).applyQuaternion(turned);
      this.put(from.x, from.y, from.z, to.x, to.y, to.z);
    }
  }

  private make(vehicle: THREE.Object3D): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
    this.stowed = vehicle.getObjectByName(STOWED) ?? null;
    const index: number[] = [];
    for (let n = 0; n < RINGS - 1; n++) for (let c = 0; c < CORNERS; c++) {
      const [a, b] = [n * CORNERS + c, n * CORNERS + ((c + 1) % CORNERS)];
      index.push(a, b, a + CORNERS, b, b + CORNERS, a + CORNERS);
    }
    let first = RINGS * CORNERS;
    this.steel = corners(hook());
    this.stake = corners(stake());
    const many = (this.steel.positions.length + this.stake.positions.length) / 3;
    for (let k = 0; k < many; k++) index.push(first + k);
    first += many;
    for (let n = 0; n < STRAP.places - 1; n++) {
      const [a, b] = [first + 4 * n, first + 4 * (n + 1)]; // outer upper, outer lower, inner upper, inner lower
      index.push(a, b, a + 1, b, b + 1, a + 1, a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
    }
    const all = first + 4 * STRAP.places;
    this.positions = new Float32Array(3 * all);
    this.normals = new Float32Array(3 * all);
    const colours = new Float32Array(3 * all);
    const colour = new THREE.Color();
    for (let k = 0; k < all; k++) colour.set(k < RINGS * CORNERS ? COLOURS.rope : k < first ? COLOURS.hook : COLOURS.strap).toArray(colours, 3 * k);
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    shape.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3).setUsage(THREE.DynamicDrawUsage));
    shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    shape.setIndex(index);
    const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    mesh.name = 'winch rope';
    mesh.frustumCulled = false; // it is there only while somebody works with it
    mesh.receiveShadow = true;
    this.ctx.scene.add(mesh);
    return mesh;
  }

  dispose(): void {
    if (!this.mesh) return;
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = null;
  }
}

const AHEAD = new THREE.Vector3(0, 0, 1);
const ORIGIN = new THREE.Vector3();
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const way = new THREE.Vector3();
const aside = new THREE.Vector3();
const above = new THREE.Vector3();
const facing = new THREE.Vector3();
const turn = new THREE.Quaternion();

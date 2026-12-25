/**
 * A coiled hose, such as those between a tractor and its trailer: straight at both ends and wound into loops in between. It is told
 * which way to go and puts its corners there. Its wire keeps its length, so the loops get narrower when the way gets longer.
 */
import * as THREE from 'three';
import { clamp, lerp } from '../core/math';

export interface HoseLook {
  colour: number;
  /** Radius of the hose itself and of its loops when it hangs loosely, metres. */
  thick: number;
  loop: number;
  turns: number;
}

/** Share of the way that is straight at either end, and the share over which the loops then grow to their size. */
export const STRAIGHT = 0.13;
const GROWS = 0.09;
/** Pieces of the hose per loop and for the straight part at either end, and the sides that it has. */
const PIECES = { loop: 10, end: 7, round: 5 };
/** Both ends are thicker: the parts that couple. Metres along the hose, and times its radius. */
const FITTING = { long: 0.035, thick: 2.6 };
/** Distance between two loops that hang loosely, metres. */
const LOOSE = 0.05;
const TURN = 2 * Math.PI;

export class CoiledHose {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly position: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private readonly rings: number;
  /** Length of the wire in one loop. */
  private readonly wire: number;
  /** How far each point of the way is from its beginning, metres. */
  private readonly far: Float32Array;

  /** `points` is how many points the way will have. */
  constructor(private readonly look: HoseLook, points: number) {
    const { round, loop, end } = PIECES;
    this.rings = look.turns * loop + 2 * end + 1;
    this.wire = Math.hypot(TURN * look.loop, LOOSE);
    this.far = new Float32Array(points);
    const index: number[] = [];
    for (let i = 0; i < this.rings - 1; i++) {
      for (let k = 0; k < round; k++) {
        const [a, b] = [i * round + k, i * round + ((k + 1) % round)];
        index.push(a, b, a + round, b, b + round, a + round);
      }
    }
    const corners = () => new THREE.BufferAttribute(new Float32Array(this.rings * round * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', (this.position = corners()));
    geometry.setAttribute('normal', (this.normal = corners()));
    geometry.setIndex(index);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: look.colour, roughness: 0.42 }));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** Lays the hose along a way of points, from its first to its last one. */
  follow(points: readonly THREE.Vector3[]): void {
    const { look, far, rings } = this;
    const { round, end } = PIECES;
    const last = points.length - 1;
    for (let k = 1; k <= last; k++) far[k] = far[k - 1]! + points[k]!.distanceTo(points[k - 1]!);
    const long = far[last]!;
    const climb = (long * (1 - 2 * STRAIGHT)) / look.turns / TURN; // along the way, per radian of the coil
    const loop = Math.min(look.loop, Math.sqrt(Math.max(1e-4, this.wire ** 2 - (climb * TURN) ** 2)) / TURN);
    /** Share of the whole way at which a ring of corners is. */
    const share = (i: number) => {
      if (i <= end) return (i / end) * STRAIGHT;
      if (i >= rings - 1 - end) return 1 - ((rings - 1 - i) / end) * STRAIGHT;
      return lerp(STRAIGHT, 1 - STRAIGHT, (i - end) / (rings - 1 - 2 * end));
    };
    let k = 1;
    /** The place at such a share of the way. The shares have to rise from one call to the next. */
    const place = (s: number, out: THREE.Vector3) => {
      while (k < last && far[k]! < s * long) k++;
      const t = clamp((s * long - far[k - 1]!) / Math.max(1e-6, far[k]! - far[k - 1]!), 0, 1);
      return between(points[Math.max(0, k - 2)]!, points[k - 1]!, points[k]!, points[Math.min(last, k + 1)]!, t, out);
    };
    const [p, n] = [this.position.array, this.normal.array];
    side.set(1, 0, 0);
    place(0, here);
    before.copy(here);
    for (let i = 0; i < rings; i++) {
      const s = share(i);
      if (i < rings - 1) place(share(i + 1), after);
      way.subVectors(after, before).normalize();
      side.addScaledVector(way, -side.dot(way)).normalize(); // turned along with the way, but never twisted round it
      up.crossVectors(way, side);
      const grown = clamp(Math.min(s - STRAIGHT, 1 - STRAIGHT - s) / GROWS, 0, 1);
      const r = loop * grown * grown * (3 - 2 * grown);
      const angle = clamp((s - STRAIGHT) / (1 - 2 * STRAIGHT), 0, 1) * look.turns * TURN;
      const [c, d] = [Math.cos(angle), Math.sin(angle)];
      // from the middle of the coil to the hose
      const [ex, ey, ez] = [side.x * c + up.x * d, side.y * c + up.y * d, side.z * c + up.z * d];
      // along the hose: on with the way and round with the loop
      const on = grown > 0 ? climb : 1;
      let [wx, wy, wz] = [way.x * on + r * (up.x * c - side.x * d), way.y * on + r * (up.y * c - side.y * d), way.z * on + r * (up.z * c - side.z * d)];
      const size = Math.hypot(wx, wy, wz) || 1;
      wx /= size; wy /= size; wz /= size;
      // square to both
      const [fx, fy, fz] = [wy * ez - wz * ey, wz * ex - wx * ez, wx * ey - wy * ex];
      const thick = look.thick * (Math.min(s, 1 - s) * long < FITTING.long ? FITTING.thick : 1);
      for (let q = 0; q < round; q++) {
        const [a, b] = [COS[q]!, SIN[q]!];
        const [nx, ny, nz] = [ex * a + fx * b, ey * a + fy * b, ez * a + fz * b];
        const o = (i * round + q) * 3;
        n[o] = nx;
        n[o + 1] = ny;
        n[o + 2] = nz;
        p[o] = here.x + ex * r + nx * thick;
        p[o + 1] = here.y + ey * r + ny * thick;
        p[o + 2] = here.z + ez * r + nz * thick;
      }
      before.copy(here);
      here.copy(after);
    }
    this.position.needsUpdate = this.normal.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** A place a share t of the way from b to c, on a smooth curve through all four points (Catmull-Rom). */
function between(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 {
  const [t2, t3] = [t * t, t * t * t];
  const [i, j, k, l] = [(2 * t2 - t3 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (4 * t2 - 3 * t3 + t) / 2, (t3 - t2) / 2];
  return out.set(a.x * i + b.x * j + c.x * k + d.x * l, a.y * i + b.y * j + c.y * k + d.y * l, a.z * i + b.z * j + c.z * k + d.z * l);
}

const angles = Array.from({ length: PIECES.round }, (_, k) => (k / PIECES.round) * TURN);
const [COS, SIN] = [angles.map(Math.cos), angles.map(Math.sin)];
const before = new THREE.Vector3();
const here = new THREE.Vector3();
const after = new THREE.Vector3();
const way = new THREE.Vector3();
const side = new THREE.Vector3();
const up = new THREE.Vector3();

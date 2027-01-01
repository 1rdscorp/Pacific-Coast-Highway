/**
 * One road sign among the copies that Signs.ts draws, in a form that the physics can break off and move. A loose sign keeps its
 * places in the shared meshes, so it looks the same before and after, shadows and all.
 */
import * as THREE from 'three';
import type { Breakable } from '../../physics/Breakable';
import type { Plate } from './faces';
import type { SignLayout } from './layout';

/** Width of the timber post and of the paddle's steel one (see tools/models/parts/signs.mjs), metres. */
export const THICK = { sign: 0.089, paddle: 0.05 };
/** The splinters on a stump begin this far below the break, metres. */
const TORN = 0.04;

/** All copies of one model: where they stand, and the meshes that draw them once the model has arrived. */
export class Copies {
  readonly matrices: THREE.Matrix4[] = [];
  /** Where the picture of each copy is in the atlas, for plates. */
  readonly areas: THREE.Vector4[] = [];
  readonly meshes: THREE.InstancedMesh[] = [];
  /** Broken signs that use these copies. The splinters of all others have no size. */
  broken = 0;

  /** Returns the number of the new copy. */
  add(matrix: THREE.Matrix4, area?: THREE.Vector4): number {
    if (area) this.areas.push(area);
    return this.matrices.push(matrix) - 1;
  }

  move(copy: number, matrix: THREE.Matrix4): void {
    for (const m of this.meshes) {
      m.setMatrixAt(copy, matrix);
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

export type SignCopies = Record<'panels' | 'diamonds' | 'paddles' | 'posts' | 'rods' | 'splinters', Copies>;

/** One of those copies. `now` is where it belongs on a sign that has not moved, which changes when the posts are cut. */
interface Part { copies: Copies; copy: number; now: THREE.Matrix4 }

export class BreakableSign implements Breakable {
  readonly kind: 'sign' | 'paddle';
  readonly x: number;
  y: number;
  readonly z: number;
  readonly yaw: number;
  readonly posts: Breakable['posts'];
  readonly plates: Breakable['plates'];
  /** What comes loose: the plates, the posts, and splinters on the broken ends of timber posts. */
  private readonly loose: { plates: Part[]; posts: Part[]; splinters: Part[] };
  /** What stays: the stumps, with splinters on them. Like those above, these have no size until the sign breaks. */
  private readonly left: { stumps: Part[]; splinters: Part[] };
  private readonly moving: Part[];
  private broken = false;

  /** Adds its parts to the copies. `area` finds the place of a plate's picture in the atlas. */
  constructor(
    private readonly layout: SignLayout, out: SignCopies, area: (plate: Plate) => THREE.Vector4, readonly visible: number,
  ) {
    const { x, y, z, yaw, paddle } = layout;
    [this.x, this.y, this.z, this.yaw] = [x, y, z, yaw];
    this.kind = paddle ? 'paddle' : 'sign';
    this.posts = layout.posts.map((p) => ({ x: p.x, z: 0, top: p.top - y, thick: layout.thick ?? THICK[this.kind] }));
    this.plates = layout.plates.map(({ plate: { width, height, shape }, y: middle, z: front }) => {
      return { x: 0, y: middle - y, z: front, width, height, diamond: shape === 'diamond' };
    });

    const part = (copies: Copies, now: THREE.Matrix4, picture?: THREE.Vector4): Part => {
      return { copies, copy: copies.add(now, picture), now };
    };
    const posts = paddle ? out.rods : out.posts;
    const nothing = (copies: Copies) => layout.posts.map((p) => part(copies, this.place(p.x, p.foot, 0, 0, 0)));
    this.loose = {
      plates: layout.plates.map(({ plate, y: middle, z: front }) => {
        const copies = paddle ? out.paddles : plate.shape === 'diamond' ? out.diamonds : out.panels;
        return part(copies, this.place(0, middle, front, plate.width, plate.height), area(plate));
      }),
      posts: layout.posts.map((p) => part(posts, this.place(p.x, p.foot, 0, 1, p.top - p.foot))),
      splinters: paddle ? [] : nothing(out.splinters),
    };
    this.left = { stumps: nothing(posts), splinters: paddle ? [] : nothing(out.splinters) };
    this.moving = Object.values(this.loose).flat();
  }

  /** Where a part goes on the map. `y` is its height above the sea. */
  private place(across: number, y: number, front: number, width: number, height: number): THREE.Matrix4 {
    turn.setFromAxisAngle(UP, this.yaw);
    at.set(across, 0, front).applyQuaternion(turn).add(size.set(this.x, y, this.z));
    return new THREE.Matrix4().compose(at, turn, size.set(width, height, width && 1));
  }

  /** Moves all of it up or down, when the height of the ground there is known better than it was. */
  seat(y: number): void {
    const up = y - this.y;
    if (this.broken || up === 0) return;
    this.y = y;
    for (const p of this.layout.posts) {
      p.foot += up;
      p.top += up;
    }
    for (const { copies, copy } of [...this.moving, ...this.left.stumps, ...this.left.splinters]) copies.matrices[copy]!.elements[13]! += up;
    this.stand();
  }

  cut(heights: number[]): void {
    const { loose, left } = this;
    this.count(true);
    this.layout.posts.forEach((p, k) => {
      const y = this.y + heights[k]!;
      loose.posts[k]!.now = this.place(p.x, y, 0, 1, p.top - y);
      show(left.stumps[k]!, this.place(p.x, p.foot, 0, 1, y - TORN - p.foot));
      if (this.kind === 'paddle') return;
      loose.splinters[k]!.now = this.place(p.x, y, 0, 1, 1).multiply(UPSIDE_DOWN);
      show(left.splinters[k]!, this.place(p.x, y - TORN, 0, 1, 1));
    });
  }

  move(motion: THREE.Matrix4): void {
    for (const p of this.moving) show(p, moved.multiplyMatrices(motion, p.now));
  }

  /** Keeps the number of broken signs up to date. */
  private count(broken: boolean): void {
    if (broken === this.broken) return;
    this.broken = broken;
    const splinters = this.left.splinters[0]?.copies;
    if (splinters) splinters.broken += broken ? 1 : -1;
  }

  stand(): void {
    this.count(false);
    for (const p of [...this.moving, ...this.left.stumps, ...this.left.splinters]) {
      p.now = p.copies.matrices[p.copy]!;
      show(p, p.now);
    }
  }
}

const show = ({ copies, copy }: Part, matrix: THREE.Matrix4): void => copies.move(copy, matrix);

const UP = new THREE.Vector3(0, 1, 0);
const UPSIDE_DOWN = new THREE.Matrix4().makeRotationX(Math.PI);
const turn = new THREE.Quaternion();
const at = new THREE.Vector3();
const size = new THREE.Vector3();
const moved = new THREE.Matrix4();

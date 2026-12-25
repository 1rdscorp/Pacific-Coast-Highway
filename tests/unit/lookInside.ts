/** Rays through a model, and the pixels of pictures in it: for tests of what a driver sees. */
import { inflateSync } from 'node:zlib';
import type { Node, Root } from '@gltf-transform/core';
import * as THREE from 'three';

/** Whose a triangle is, and its colour: red, green and blue as amounts of light. */
interface Owner { object: string; material: string; colour: number[] }
/** What a ray meets: how far away, what it is, and whether it is the side that is drawn. */
export interface Hit extends Owner { far: number; front: boolean }

/** The triangles of some objects of a model, sorted into a tree of boxes. */
export class Shapes {
  /** Nine numbers for each triangle. */
  readonly corners: Float64Array;
  readonly owner: Owner[] = [];
  private readonly order: Uint32Array;
  /** Six sides, then the first triangle and how many, or minus the numbers of two smaller boxes. */
  private readonly boxes: number[][] = [];

  constructor(root: Root, wanted: (object: string) => boolean) {
    const corners: number[] = [];
    for (const node of root.listNodes()) {
      if (!wanted(node.getName())) continue;
      const place = new THREE.Matrix4().fromArray(node.getWorldMatrix());
      for (const p of node.getMesh()?.listPrimitives() ?? []) {
        const [at, index, paint] = [p.getAttribute('POSITION')!, p.getIndices()!, p.getAttribute('COLOR_0')];
        const points = Array.from({ length: at.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
        const [object, material] = [node.getName(), p.getMaterial()!.getName()];
        for (let k = 0; k < index.getCount(); k += 3) {
          for (let i = 0; i < 3; i++) corners.push(...points[index.getScalar(k + i)]!.toArray());
          this.owner.push({ object, material, colour: paint ? paint.getElement(index.getScalar(k), []).slice(0, 3) : [1, 1, 1] });
        }
      }
    }
    this.corners = Float64Array.from(corners);
    this.order = Uint32Array.from(this.owner.keys());
    this.split(0, this.order.length);
  }

  private split(from: number, count: number): number {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, from, count];
    for (let k = from; k < from + count; k++) {
      for (let c = 0; c < 9; c++) {
        const v = this.corners[this.order[k]! * 9 + c]!;
        box[c % 3] = Math.min(box[c % 3]!, v);
        box[3 + (c % 3)] = Math.max(box[3 + (c % 3)]!, v);
      }
    }
    const number = this.boxes.push(box) - 1;
    if (count <= 6) return number;
    const size = [0, 1, 2].map((a) => box[3 + a]! - box[a]!);
    const axis = size.indexOf(Math.max(...size));
    const middle = (t: number) => this.corners[t * 9 + axis]! + this.corners[t * 9 + 3 + axis]! + this.corners[t * 9 + 6 + axis]!;
    this.order.set(this.order.slice(from, from + count).sort((a, b) => middle(a) - middle(b)), from);
    const half = count >> 1;
    const first = this.split(from, half);
    [box[6], box[7]] = [-first - 1, -this.split(from + half, count - half) - 1];
    return number;
  }

  /** Everything that a ray meets within `most` metres, the nearest first. `d` is one metre long. */
  through(o: THREE.Vector3, d: THREE.Vector3, most = Infinity): Hit[] {
    const hits: Hit[] = [];
    const stack = [0];
    const [oo, dd] = [o.toArray(), d.toArray()];
    while (stack.length) {
      const box = this.boxes[stack.pop()!]!;
      let [near, far] = [0, most];
      for (let a = 0; a < 3; a++) {
        const [p, q] = [(box[a]! - oo[a]!) / dd[a]!, (box[3 + a]! - oo[a]!) / dd[a]!];
        near = Math.max(near, Math.min(p, q));
        far = Math.min(far, Math.max(p, q));
      }
      if (near > far) continue;
      if (box[7]! < 0) {
        stack.push(-box[6]! - 1, -box[7]! - 1);
        continue;
      }
      for (let k = box[6]!; k < box[6]! + box[7]!; k++) {
        const t = this.order[k]!;
        [a, b, c].forEach((v, i) => v.fromArray(this.corners, t * 9 + i * 3));
        u.subVectors(b, a);
        v.subVectors(c, a);
        p.crossVectors(d, v);
        const det = u.dot(p);
        if (Math.abs(det) < 1e-14) continue;
        s.subVectors(o, a);
        const x = s.dot(p) / det;
        const y = d.dot(q.crossVectors(s, u)) / det;
        const at = v.dot(q) / det;
        if (x < 0 || y < 0 || x + y > 1 || at <= 0 || at > most) continue;
        hits.push({ far: at, ...this.owner[t]!, front: det > 0 });
      }
    }
    return hits.sort((m, n) => m.far - n.far);
  }

  /** Distance from a point to the nearest triangle, metres, and whose it is. */
  nearest(o: THREE.Vector3): Hit {
    const best: Hit = { far: Infinity, object: '', material: '', colour: [], front: true };
    const triangle = new THREE.Triangle();
    this.owner.forEach((owner, t) => {
      [triangle.a, triangle.b, triangle.c].forEach((corner, i) => corner.fromArray(this.corners, t * 9 + i * 3));
      const far = triangle.closestPointToPoint(o, p).distanceTo(o);
      if (far < best.far) Object.assign(best, owner, { far });
    });
    return best;
  }
}
const { Vector3 } = THREE;
const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
const [u, v, p, q, s] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/** `count` directions spread evenly all round. */
export const allRound = (count: number): THREE.Vector3[] => Array.from({ length: count }, (_, k) => {
  const y = 1 - (2 * k + 1) / count;
  const turn = k * Math.PI * (3 - Math.sqrt(5));
  return new THREE.Vector3(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y));
});

/** Reads a PNG with 8 bits per channel and no interlacing: brightness of a pixel, 0 to 255. */
export function brightness(png: Uint8Array): { width: number; height: number; at(x: number, y: number): number } {
  const file = Buffer.from(png);
  const [width, height, channels] = [file.readUInt32BE(16), file.readUInt32BE(20), { 0: 1, 2: 3, 6: 4 }[file[25]!]!];
  const packed: Buffer[] = [];
  for (let k = 8; k < file.length; k += file.readUInt32BE(k) + 12) {
    if (file.toString('latin1', k + 4, k + 8) === 'IDAT') packed.push(file.subarray(k + 8, k + 8 + file.readUInt32BE(k)));
  }
  const raw = inflateSync(Buffer.concat(packed));
  const size = width * channels;
  const out = new Uint8Array(size * height);
  for (let row = 0; row < height; row++) {
    const filter = raw[row * (size + 1)]!;
    for (let k = 0; k < size; k++) {
      const at = (y: number, x: number) => (x < 0 || y < 0 ? 0 : out[y * size + x]!);
      const [left, above, corner] = [at(row, k - channels), at(row - 1, k), at(row - 1, k - channels)];
      const [toLeft, toAbove, toCorner] = [Math.abs(above - corner), Math.abs(left - corner), Math.abs(left + above - 2 * corner)];
      const paeth = toLeft <= toAbove && toLeft <= toCorner ? left : toAbove <= toCorner ? above : corner;
      out[row * size + k] = raw[row * (size + 1) + 1 + k]! + [0, left, above, (left + above) >> 1, paeth][filter]!;
    }
  }
  const at = (x: number, y: number) => {
    const k = (Math.floor(y) * width + Math.floor(x)) * channels;
    return channels < 3 ? out[k]! : (out[k]! + out[k + 1]! + out[k + 2]!) / 3;
  };
  return { width, height, at };
}

/** Objects of a model by name, and everything that hangs under one. */
export const named = (root: Root, name: string): Node => root.listNodes().find((n) => n.getName() === name)!;
export const under = (node: Node): Node[] => [node, ...node.listChildren().flatMap(under)];

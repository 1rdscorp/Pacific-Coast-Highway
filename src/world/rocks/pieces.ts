/**
 * Rock faces for the physics: the very triangles that are drawn close to the camera, cut up into small pieces, so that those around a vehicle can be made solid a few at a
 * time. Runs in the worker that shapes the faces, and in tests.
 */
import { STEP, type CragMesh } from './crag';

/** A piece covers a square of so many metres on the map. Where the rock is steep it has up to 500 triangles. */
const WIDE = 3;

type Place = [x: number, y: number, z: number];

/** Metres from the north-west corner of the quarter of a tile that the face belongs to, and from the height `middle`. */
export interface CragPiece {
  /** x, y, z of every corner. */
  place: Float32Array;
  /** Three corners for each triangle. */
  index: Uint32Array;
  /** The box around it. */
  low: Place; high: Place;
}
export interface CragPieces { middle: number; pieces: CragPiece[] }
/** A piece on the map: all its numbers are counted from x, y, z there. */
export interface SolidPiece extends CragPiece {
  /** The same for the same piece every time. */
  key: string;
  x: number; y: number; z: number;
}

export function cutUp({ base, face, index, fineCount, middle }: CragMesh): CragPieces {
  const squares = new Map<string, number[]>();
  for (let t = 0; t < fineCount; t += 3) {
    const corners = [index[t]!, index[t + 1]!, index[t + 2]!] as const;
    const square = (axis: 0 | 2) => Math.floor((corners.reduce((sum, k) => sum + base[k * 4 + axis]!, 0) * STEP) / 3 / WIDE);
    const key = `${square(0)} ${square(2)}`;
    const list = squares.get(key);
    if (list) list.push(...corners);
    else squares.set(key, [...corners]);
  }
  // all pieces share two long lists, which travel from the worker at no cost
  const lists = [...squares.values()].map((corners) => ({ corners, own: [...new Set(corners)] }));
  const places = new Float32Array(lists.reduce((sum, { own }) => sum + own.length * 3, 0));
  const indices = new Uint32Array(lists.reduce((sum, { corners }) => sum + corners.length, 0));
  const number = new Uint32Array(base.length / 4);
  let [p, i] = [0, 0];
  const pieces = lists.map(({ corners, own }): CragPiece => {
    const place = places.subarray(p, (p += own.length * 3));
    const triangles = indices.subarray(i, (i += corners.length));
    const [low, high]: [Place, Place] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    own.forEach((k, n) => {
      number[k] = n;
      place.set(drawnAt(base, face, k), n * 3);
      for (const axis of [0, 1, 2] as const) {
        low[axis] = Math.min(low[axis], place[n * 3 + axis]!);
        high[axis] = Math.max(high[axis], place[n * 3 + axis]!);
      }
    });
    corners.forEach((k, n) => (triangles[n] = number[k]!));
    return { place, index: triangles, low, high };
  });
  return { middle, pieces };
}

/** Where corner `k` of a face is drawn when the camera is near: the same formula as in cragShader.ts. */
export function drawnAt(base: CragMesh['base'], face: CragMesh['face'], k: number): Place {
  const [nx, nz, out] = [face[k * 4]! / 127, face[k * 4 + 1]! / 127, base[k * 4 + 3]! * STEP];
  const ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
  return [base[k * 4]! * STEP + nx * out, base[k * 4 + 1]! * STEP + ny * out, base[k * 4 + 2]! * STEP + nz * out];
}

/** The pieces of a face where they belong on the map: `x0` and `z0` are the north-west corner of its quarter of a tile. */
export const onMap = (key: string, x0: number, z0: number, { middle, pieces }: CragPieces): SolidPiece[] => (
  pieces.map((piece, n) => ({ ...piece, key: `${key}/${n}`, x: x0, y: middle, z: z0 })));

/** Metres from a place on the map to the box around a piece. */
export function distanceTo({ x, y, z, low, high }: SolidPiece, at: { x: number; y: number; z: number }): number {
  const [u, v, w] = [at.x - x, at.y - y, at.z - z];
  return Math.hypot(Math.max(low[0] - u, 0, u - high[0]), Math.max(low[1] - v, 0, v - high[1]), Math.max(low[2] - w, 0, w - high[2]));
}

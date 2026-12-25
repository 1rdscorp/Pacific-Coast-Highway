/**
 * Pictures of a model without a browser: what stands in front in every pixel. That gives as many lines of sight as pixels, for tests that would miss a gap as
 * thin as a hair with some thousand rays.
 */
import * as THREE from 'three';
import { allRound, type Shapes } from './lookInside';

const { Vector3 } = THREE;
/** Nothing is painted that is closer to the eye, metres. */
const NEAR = 0.002;

/** What a line of sight meets first in every pixel, row by row. */
interface Picture {
  /** The number of its triangle, or -1. */
  triangle: Int32Array;
  /** How far ahead of the eye that is, metres. */
  ahead: Float32Array;
  /** Where the thing is that a pixel shows. */
  place(pixel: number): THREE.Vector3;
}

/**
 * A square picture, `size` pixels wide, of the triangles that `wanted` picks by their numbers. The `eye` looks along `way` and sees so many degrees from left
 * to right. As in the game, a triangle is not there for somebody who looks at its back, unless `backs`.
 */
export function picture(
  { corners }: Shapes, eye: THREE.Vector3, way: THREE.Vector3, degrees: number, size: number, wanted: (triangle: number) => boolean, backs = false,
): Picture {
  const triangle = new Int32Array(size * size).fill(-1);
  const ahead = new Float32Array(size * size).fill(Infinity);
  // every corner to the right, up and ahead of the eye
  const f = way.clone().normalize();
  const r = new Vector3().crossVectors(f, Math.abs(f.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0)).normalize();
  const u = new Vector3().crossVectors(r, f);
  const placed = new Float64Array(corners.length);
  for (let k = 0; k < corners.length; k += 3) {
    const x = corners[k]! - eye.x;
    const y = corners[k + 1]! - eye.y;
    const z = corners[k + 2]! - eye.z;
    placed[k] = x * r.x + y * r.y + z * r.z;
    placed[k + 1] = x * u.x + y * u.y + z * u.z;
    placed[k + 2] = x * f.x + y * f.y + z * f.z;
  }
  const half = size / 2;
  const scale = half / Math.tan((degrees * Math.PI) / 360);
  /** Paints the triangle with this number, whose nine numbers begin at `k` in the list. This runs some million times, so it makes no lists of its own. */
  const paint = (number: number, list: ArrayLike<number>, k: number): void => {
    const z0 = 1 / list[k + 2]!;
    const z1 = 1 / list[k + 5]!;
    const z2 = 1 / list[k + 8]!;
    const x0 = half + list[k]! * z0 * scale;
    const y0 = half - list[k + 1]! * z0 * scale;
    // the two other corners, seen from the first one
    const ux = half + list[k + 3]! * z1 * scale - x0;
    const uy = half - list[k + 4]! * z1 * scale - y0;
    const vx = half + list[k + 6]! * z2 * scale - x0;
    const vy = half - list[k + 7]! * z2 * scale - y0;
    const area = ux * vy - vx * uy;
    if (area === 0 || (area > 0 && !backs)) return; // rows are counted downwards, so a front runs the other way round than on paper
    const left = Math.max(0, Math.ceil(x0 + Math.min(0, ux, vx) - 0.5));
    const right = Math.min(size - 1, Math.floor(x0 + Math.max(0, ux, vx) - 0.5));
    const top = Math.max(0, Math.ceil(y0 + Math.min(0, uy, vy) - 0.5));
    const bottom = Math.min(size - 1, Math.floor(y0 + Math.max(0, uy, vy) - 0.5));
    for (let row = top; row <= bottom; row++) {
      const y = row + 0.5 - y0;
      for (let column = left; column <= right; column++) {
        const x = column + 0.5 - x0;
        const b = (x * vy - vx * y) / area;
        const c = (ux * y - x * uy) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const far = 1 / (z0 + b * (z1 - z0) + c * (z2 - z0));
        const pixel = row * size + column;
        if (far >= ahead[pixel]!) continue;
        ahead[pixel] = far;
        triangle[pixel] = number;
      }
    }
  };
  for (let t = 0, k = 0; k < corners.length; t++, k += 9) {
    if (!wanted(t)) continue;
    const behind = Number(placed[k + 2]! < NEAR) + Number(placed[k + 5]! < NEAR) + Number(placed[k + 8]! < NEAR);
    if (behind === 0) paint(t, placed, k);
    else if (behind < 3) for (const part of cut([0, 3, 6].map((i) => [...placed.subarray(k + i, k + i + 3)]))) paint(t, part, 0);
  }
  const place = (pixel: number): THREE.Vector3 => {
    const far = ahead[pixel]!;
    const [x, y] = [(pixel % size) + 0.5 - half, half - Math.floor(pixel / size) - 0.5];
    return eye.clone().addScaledVector(f, far).addScaledVector(r, (x * far) / scale).addScaledVector(u, (y * far) / scale);
  };
  return { triangle, ahead, place };
}

/** The one or two triangles that are left of one when what lies behind the eye is cut off. */
function cut(shape: number[][]): number[][] {
  const [a, b, c, d] = shape.flatMap((p, k) => {
    const q = shape[(k + 1) % 3]!;
    const share = (NEAR - p[2]!) / (q[2]! - p[2]!);
    const edge = p[2]! < NEAR === q[2]! < NEAR ? [] : [p.map((v, i) => v + (q[i]! - v) * share)];
    return p[2]! < NEAR ? edge : [p, ...edge];
  }) as [number[], number[], number[], number[]?];
  return [[a, b, c].flat(), ...(d ? [[a, c, d].flat()] : [])];
}

/** The directions of six pictures that show everything round a place. */
const SIDES = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map(([x, y, z]) => new Vector3(x, y, z));

/** Something that a pixel shows where it should not: what it is, or what is beside it, and where. */
export interface Spot { what: string; at: THREE.Vector3 }
/** Where most of them are, for a message. */
export function most(spots: Spot[]): string {
  const places = new Map<string, number>();
  for (const { what, at } of spots) {
    const place = `${what} near ${at.toArray().map((v) => v.toFixed(1)).join(', ')}`;
    places.set(place, (places.get(place) ?? 0) + 1);
  }
  return [...places].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([place, pixels]) => `${place} (${pixels} pixels)`).join('; ');
}

/**
 * Looks at a vehicle from all round, from near and far, from above and below, for what is `inside` but can be seen without looking through a window: it comes
 * out of the bodywork. Windows are whatever has a material called glass.
 */
export function comingOut(shapes: Shapes, inside: (object: string) => boolean): Spot[] {
  const isInside = shapes.owner.map(({ object }) => inside(object));
  const box = (wanted: (t: number) => boolean): THREE.Box3 => {
    const all = new THREE.Box3();
    for (let k = 0; k < shapes.corners.length; k += 3) if (wanted(Math.floor(k / 9))) all.expandByPoint(new Vector3().fromArray(shapes.corners, k));
    return all;
  };
  const half = box(() => true).getSize(new Vector3()).multiplyScalar(0.5);
  const cabin = box((t) => isInside[t]!).getBoundingSphere(new THREE.Sphere());
  const out: Spot[] = [];
  for (const [places, away] of [[36, 1.2], [12, 8]] as const) { // so many places, about so many metres from the sides of the vehicle
    for (const way of allRound(places)) {
      const eye = way.multiply(half.clone().addScalar(away)).add(cabin.center);
      const ahead = cabin.center.clone().sub(eye);
      const degrees = (Math.asin(Math.min(0.75, cabin.radius / ahead.length())) * 360) / Math.PI;
      const { triangle, place } = picture(shapes, eye, ahead, degrees, 700, () => true);
      triangle.forEach((t, pixel) => { if (isInside[t]) out.push({ what: shapes.owner[t]!.object, at: place(pixel) }); });
    }
  }
  return out;
}

/**
 * Looks all round from a place in a cabin for holes: directions in which neither anything `inside` can be seen nor a window that lies in front of the bodywork.
 * Sheets are drawn from one side only, so whoever sees the back of the bodywork sees the world through it.
 */
export function holesFrom(shapes: Shapes, eye: THREE.Vector3, inside: (object: string) => boolean): Spot[] {
  const kind = shapes.owner.map(({ object, material }) => (inside(object) ? 'inside' : material === 'glass' ? 'window' : 'body'));
  return SIDES.flatMap((way) => {
    const drawn = picture(shapes, eye, way, 90, 700, (t) => kind[t] !== 'window');
    const shell = picture(shapes, eye, way, 90, 700, (t) => kind[t] !== 'inside', true);
    const holes: Spot[] = [];
    let beside = 0; // the last pixel that showed something inside
    drawn.triangle.forEach((t, pixel) => {
      if (kind[t] === 'inside') beside = pixel;
      else if (kind[shell.triangle[pixel]!] !== 'window' || shell.ahead[pixel]! > drawn.ahead[pixel]!) holes.push({ what: 'hole', at: drawn.place(beside) });
    });
    return holes;
  });
}

/**
 * Where light that has got into a hollow between a lining and the bodywork would fall on the side of something `inside` that faces the cabin, one place for each
 * pixel of six pictures that are `size` pixels wide. Both sides of everything are in the way of light.
 */
export function litFrom(shapes: Shapes, hollow: THREE.Vector3, inside: (object: string) => boolean, size: number): THREE.Vector3[] {
  return SIDES.flatMap((way) => {
    const { triangle, place } = picture(shapes, hollow, way, 90, size, () => true, true);
    const fronts = picture(shapes, hollow, way, 90, size, (t) => inside(shapes.owner[t]!.object)).triangle;
    return Array.from(triangle.keys()).filter((pixel) => triangle[pixel]! >= 0 && triangle[pixel] === fronts[pixel]).map(place);
  });
}

/** The shape of the water of a creek: level across, from one point of its line to the next downstream, and a little way on under the banks. */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import type { Creek } from '../../map/trail/Creeks';
import type { Rock } from '../rocks/scatter';
import { FILM } from './creekShader';

/** Corners across, and metres that the strip goes on under the banks. */
const ACROSS = 13;
const UNDER = 0.9;
/** Rows for each point of the creek, which lie a metre apart. */
const ROWS = 3;
/** Water this far below the ground is not drawn, metres. */
const BURIED = 0.05;
/**
 * Where a creek falls by more than the first number per metre it foams, so much more for every metre more, and up to `most`. From `film` on, fully from the second number on, it does not stand level between its
 * banks any more but runs over the ground as a film, and is narrower by this share.
 */
const FALLS = { from: 0.06, foam: 1.3, most: 0.6, film: [0.08, 0.25], narrower: 0.35 } as const;
/** Foam reaches so many half widths of a stone around it, if that comes within so many half widths of the surface. */
const STONES = { around: 2.4, under: 0.6 };
/** At both of its ends it seeps away over so many metres. */
const SEEPS = 3;
/** What is done at a time has so many rows: half a millisecond. */
const STEP = 6;

/** Makes the shape in small steps. `origin` is the place on the map from which x and z are counted, `ground` the height of the ground at a place there. */
export function* creekStrip(creek: Creek, origin: { x: number; z: number }, ground: (x: number, z: number) => number, stones: readonly Rock[]): Generator<void, THREE.BufferGeometry> {
  const { points, time } = creek;
  const last = points.length - 1;
  const rows = last * ROWS + 1;
  const n = rows * ACROSS;
  const [place, water, flow, normal] = [new Float32Array(n * 3), new Float32Array(n * 4), new Float32Array(n * 2), new Float32Array(n * 3)];
  const at = (r: number, c: number): number => {
    const k = Math.min(Math.floor(r / ROWS), last - 1);
    return lerp(points[k]![c]!, points[k + 1]![c]!, r / ROWS - k);
  };
  for (let r = 0; r < rows; r++) {
    const [a, b] = [Math.max(0, r - ROWS), Math.min(rows - 1, r + ROWS)];
    const [dx, dz] = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1)];
    const far = Math.hypot(dx, dz) || 1;
    const [tx, tz] = [dx / far, dz / far];
    const falls = Math.max(0, (at(a, 2) - at(b, 2)) / far);
    const film = smoothstep(...FALLS.film, falls);
    const k = Math.min(Math.floor(r / ROWS), last - 1);
    const seconds = lerp(time[k]!, time[k + 1]!, r / ROWS - k);
    const [x0, z0, y, half] = [at(r, 0), at(r, 1), at(r, 2), (at(r, 3) / 2) * (1 - FALLS.narrower * film)];
    const ends = smoothstep(0, SEEPS, Math.min(r, rows - 1 - r) / ROWS);
    for (let c = 0; c < ACROSS; c++) {
      const v = r * ACROSS + c;
      const d = ((c / (ACROSS - 1)) * 2 - 1) * (half + UNDER);
      const [x, z] = [x0 - tz * d, z0 + tx * d];
      const bed = ground(x, z);
      const level = lerp(y, Math.min(y, bed + FILM * (1 - (Math.abs(d) / (half + 0.01)) ** 2)), film);
      const deep = (level - bed) * ends;
      let foam = deep > 0 ? clamp(FALLS.foam * (falls - FALLS.from), 0, FALLS.most) : 0;
      for (const q of stones) {
        const [u, w] = [x - q.x, z - q.z];
        const away = Math.hypot(u, w) / q.size;
        if (away > STONES.around || q.y + STONES.under * q.size < y) continue;
        foam = Math.max(foam, 0.8 * (1.2 - 0.5 * away) * (0.6 + 0.5 * ((u * tx + w * tz) / Math.max(Math.hypot(u, w), 0.01)))); // most of it behind the stone
      }
      place.set([x - origin.x, level, z - origin.z], v * 3);
      normal.set([tx * falls, 1, tz * falls], v * 3);
      flow.set([tx, tz], v * 2);
      water.set([seconds, d, deep, foam], v * 4);
    }
    if (r % STEP === STEP - 1) yield;
  }
  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < ACROSS - 1; c++) {
    const a = r * ACROSS + c, b = a + 1, d = a + ACROSS, e = d + 1;
    if (Math.max(water[a * 4 + 2]!, water[b * 4 + 2]!, water[d * 4 + 2]!, water[e * 4 + 2]!) < -BURIED) continue;
    index.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(place, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aCreek', new THREE.BufferAttribute(water, 4));
  g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 2));
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

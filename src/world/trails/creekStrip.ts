/** The shape of the water of a creek: level across, from one point of its line to the next downstream, and a little way on under the banks. Where there is no bank it runs down to the ground. */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import { AROUND } from '../../map/openness';
import type { Creek } from '../../map/trail/Creeks';
import type { Rock } from '../rocks/scatter';
import { noise } from '../../map/trail/obstacles';
import { FILM } from './creekShader';

/** Corners across, and metres that the strip goes on under the banks. */
const ACROSS = 13;
const UNDER = 0.9;
/** Rows for each point of the creek, which lie a metre apart. */
const ROWS = 3;
/** Water this far below the ground is not drawn, metres. */
const BURIED = 0.05;
/** A pool may be wider than the creek says: its bank is looked for up to so much further out, in steps of so much, metres. Where there is none, the water runs out over the last metre, by so much per metre. */
const BANKS = { within: 3, step: 0.3, falls: 0.35 };
/**
 * Where a creek falls by more than the first number per metre it foams, so much more for every metre more, and up to `most`. From `film` on, fully from the second number on, it does not stand level between its
 * banks any more but runs over the ground as a film. That is narrower by a share between the two of `narrower`, from one place to the next, and swings to either side by up to so many metres.
 */
const FALLS = { from: 0.06, foam: 1.3, most: 0.6, film: [0.08, 0.25], narrower: [0.1, 0.65], swings: 0.5 } as const;
/** Foam reaches so many half widths of a stone around it, if that comes within so many half widths of the surface. */
const STONES = { around: 2.4, under: 0.6 };
/** At both of its ends it seeps away over so many metres. */
const SEEPS = 3;
/** What is done at a time has so many rows: half a millisecond. */
const STEP = 6;

/** What the water has to know of the land at a place on the map: how high the ground is, and how high the skyline stands in the directions of openness.ts, as sines times 255, if that is known. */
export interface Banks { height(x: number, z: number): number; skyline?(x: number, z: number): ArrayLike<number> | null }

/** Makes the shape in small steps. `origin` is the place on the map from which x and z are counted. */
export function* creekStrip(creek: Creek, origin: { x: number; z: number }, land: Banks, stones: readonly Rock[]): Generator<void, THREE.BufferGeometry> {
  const { points, time } = creek;
  const last = points.length - 1;
  const rows = last * ROWS + 1;
  const n = rows * ACROSS;
  const [place, water, flow, normal, banks] = [new Float32Array(n * 3), new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 3), new Float32Array(n * 4)];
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
    const metres = r / ROWS;
    const y = at(r, 2);
    const half = (at(r, 3) / 2) * (1 - film * lerp(...FALLS.narrower, noise(2, metres, 5, 21)));
    const middle = film * FALLS.swings * 2 * (noise(1, metres, 3, 17) - 0.5);
    const [x0, z0] = [at(r, 0) - tz * middle, at(r, 1) + tx * middle];
    const ends = smoothstep(0, SEEPS, Math.min(r, rows - 1 - r) / ROWS);
    const reach = [-1, 1].map((side) => { // to either side, metres
      let far = half + UNDER;
      const dry = (): boolean => land.height(x0 - tz * side * far, z0 + tx * side * far) > y + BURIED;
      if (film < 1) while (!dry() && far < half + UNDER + BANKS.within) far += BANKS.step;
      return far;
    });
    const near = stones.filter((q) => Math.hypot(q.x - x0, q.z - z0) < Math.max(...reach) + STONES.around * q.size && q.y + STONES.under * q.size > y);
    const [sky, ...waves] = wavesOf(land.skyline?.(x0, z0) ?? null);
    for (let c = 0; c < ACROSS; c++) {
      const v = r * ACROSS + c;
      const share = (c / (ACROSS - 1)) * 2 - 1;
      const out = reach[share < 0 ? 0 : 1]!;
      const d = share * out;
      const [x, z] = [x0 - tz * d, z0 + tx * d];
      const bed = land.height(x, z);
      const level = Math.min(lerp(y, Math.min(y, bed + FILM * (1 - (Math.abs(d) / (half + 0.01)) ** 2)), film), bed + BANKS.falls * (out - Math.abs(d)) - 0.01);
      const deep = (level - bed) * ends;
      let foam = deep > 0 ? clamp(FALLS.foam * (falls - FALLS.from), 0, FALLS.most) : 0;
      for (const q of near) {
        const [u, w] = [x - q.x, z - q.z];
        const away = Math.hypot(u, w) / q.size;
        if (away > STONES.around) continue;
        foam = Math.max(foam, 0.8 * (1.2 - 0.5 * away) * (0.6 + 0.5 * ((u * tx + w * tz) / Math.max(Math.hypot(u, w), 0.01)))); // most of it behind the stone
      }
      place.set([x - origin.x, level, z - origin.z], v * 3);
      normal.set([tx * falls, 1, tz * falls], v * 3);
      flow.set([tx, tz, metres, sky], v * 4);
      banks.set(waves, v * 4);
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
  g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 4));
  g.setAttribute('aBanks', new THREE.BufferAttribute(banks, 4));
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** The skyline as five numbers: its average height all round, and its first two waves, each along the cosine and the sine of the direction, from the east by way of the south. */
function wavesOf(skyline: ArrayLike<number> | null): [mean: number, c1: number, s1: number, c2: number, s2: number] {
  const out: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (let k = 0; skyline && k < AROUND; k++) {
    const high = skyline[k]! / 255 / AROUND, angle = (k * 2 * Math.PI) / AROUND;
    out[0] += high;
    out[1] += 2 * high * Math.cos(angle);
    out[2] += 2 * high * Math.sin(angle);
    out[3] += 2 * high * Math.cos(2 * angle);
    out[4] += 2 * high * Math.sin(2 * angle);
  }
  return out;
}

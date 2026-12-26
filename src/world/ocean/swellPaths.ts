/**
 * When the swell gets where. Out at sea its crests are straight lines. Near the shore a wave runs slower the shallower the water is, so the crests turn towards
 * the beach, bend round headlands and rocks and meet again behind them.
 *
 * For a grid of places along the shore this works out how much later a crest gets there than it would over deep water. It follows one crest from cell to cell,
 * always the place first that it reaches first (the fast marching method, J. Sethian 1996). Plain numbers only: a worker does this, and tests can.
 */
import { shoreMetres } from '../../map/decode';
import type { SurfMap } from '../../map/surf';
import type { MapFrame } from '../../map/types';

const GRAVITY = 9.81;
/** Farther than this from the mainland the sea counts as deep, metres. */
export const SWELL_BENDS = 700;
/** So many cells the numbers go on under the land. Water that runs up a beach belongs to the wave that has reached its edge. */
const ASHORE = 9;
/** Water where nearly every wave breaks is this shallow, and where hardly one does this deep, metres. The map knows reefs only by their white water. */
const REEF = { shallow: 1.1, deep: 9 };
/** The least depth that a wave still runs over, metres. */
const LEAST = 0.45;

/** Depth of the sea at a distance from the mainland: the formula that the map tool shapes the sea floor with. The shader has the same one. */
export const floorDepth = (shore: number): number => (shore > 0 ? 0.35 + shore * (0.055 + 0.00012 * shore) : 0.35 + 0.06 * shore);

/** Speed of waves that come every `period` seconds, over water of this depth: metres per second, right to 2% (J. Fenton and W. McKee, 1990). */
export function waveSpeed(depth: number, period: number): number {
  const turn = (2 * Math.PI) / period;
  return (GRAVITY / turn) * Math.tanh((turn * Math.sqrt(depth / GRAVITY)) ** 1.5) ** (2 / 3);
}

export interface CoastRequest {
  shore: Uint8Array;
  shoreFrame: MapFrame;
  surf: SurfMap;
  /** Way of the swell out at sea, one unit long: east, south. And the seconds between two crests. */
  towards: [east: number, south: number];
  period: number;
}

export interface Coast {
  /** Metres from the mainland, positive over water, without the steps of the map file. */
  distance: Float32Array;
  /** How much later than over deep water a crest gets here, in shares of the time between two crests. */
  delay: Float32Array;
}

/** Both for every cell of shore.bin. */
export function followSwell(request: CoastRequest): Coast {
  const { shoreFrame: { w, h } } = request;
  const distance = smoothDistance(request.shore, w, h);
  return { distance, delay: march(request, distance) };
}

/** The map file has one byte per cell, and its steps would show as jagged surf. */
function smoothDistance(bytes: Uint8Array, w: number, h: number): Float32Array {
  const weights = [-2, -1, 0, 1, 2].map((k) => Math.exp(-0.4 * k * k));
  const total = weights.reduce((a, b) => a + b, 0);
  const metres = Float32Array.from({ length: 256 }, (_, v) => shoreMetres(v));
  const across = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let sum = 0;
      for (let q = 0; q < 5; q++) sum += weights[q]! * metres[bytes[r * w + Math.min(Math.max(c + q - 2, 0), w - 1)]!]!;
      across[r * w + c] = sum / total;
    }
  }
  for (let r = 0; r < h; r++) {
    const rows = [0, 1, 2, 3, 4].map((q) => Math.min(Math.max(r + q - 2, 0), h - 1) * w);
    for (let c = 0; c < w; c++) {
      let sum = 0;
      for (let q = 0; q < 5; q++) sum += weights[q]! * across[rows[q]! + c]!;
      out[r * w + c] = sum / total;
    }
  }
  return out;
}

/** What is known of a cell: 0 is land, or water that nothing leads to. */
const [WAITING, DONE] = [1, 2];

function march({ shoreFrame: { x0, z0, step, w, h }, surf, towards: [east, south], period }: CoastRequest, distance: Float32Array): Float32Array {
  const deepSpeed = waveSpeed(1e4, period);
  const n = w * h;
  /** Seconds at which the crest is there, and when it would be if all water were deep. */
  const at = new Float32Array(n);
  const plain = (k: number) => ((x0 + (k % w) * step) * east + (z0 + Math.floor(k / w) * step) * south) / deepSpeed;
  /** Seconds that it takes from one cell to the next. */
  const slow = new Float32Array(n);
  const state = new Uint8Array(n);
  let waiting = 0;
  for (let r = 0, k = 0; r < h; r++) {
    for (let c = 0; c < w; c++, k++) {
      const away = distance[k]!;
      if (away <= 0) continue;
      if (away >= SWELL_BENDS) {
        state[k] = DONE;
        at[k] = plain(k);
        continue;
      }
      let depth = floorDepth(away);
      const q = Math.round((x0 + c * step - surf.x0) / surf.step);
      const p = Math.round((z0 + r * step - surf.z0) / surf.step);
      if (q >= 0 && q < surf.w && p >= 0 && p < surf.h) {
        const here = (p * surf.w + q) * 4;
        const line = (surf.bytes[here]! - 128) / 4;
        if (line <= 0) continue; // a rock
        const breaks = surf.bytes[here + 1]! / 255;
        depth = Math.min(depth, 0.2 + 0.9 * line, REEF.deep + (REEF.shallow - REEF.deep) * breaks);
      }
      state[k] = WAITING;
      slow[k] = step / waveSpeed(Math.max(depth, LEAST), period);
      waiting++;
    }
  }

  // cells that the crest may reach next, the earliest on top
  const heap = new Int32Array(waiting * 4 + 1);
  const key = new Float32Array(waiting * 4 + 1);
  let size = 0;
  const push = (k: number, t: number) => {
    let i = ++size;
    for (; i > 1 && key[i >> 1]! > t; i >>= 1) {
      key[i] = key[i >> 1]!;
      heap[i] = heap[i >> 1]!;
    }
    key[i] = t;
    heap[i] = k;
  };
  const pop = (): number => {
    const top = heap[1]!;
    const t = key[size]!;
    const k = heap[size--]!;
    let i = 1;
    for (let next = 2; next <= size; i = next, next *= 2) {
      if (next < size && key[next + 1]! < key[next]!) next++;
      if (key[next]! >= t) break;
      key[i] = key[next]!;
      heap[i] = heap[next]!;
    }
    key[i] = t;
    heap[i] = k;
    return top;
  };
  const known = (k: number, there: boolean): number => (there && state[k] === DONE ? at[k]! : Infinity);
  /** When the crest gets to a cell from the neighbours that it has passed already. */
  const reach = (k: number): number => {
    const c = k % w;
    const a = Math.min(known(k - 1, c > 0), known(k + 1, c < w - 1));
    const b = Math.min(known(k - w, k >= w), known(k + w, k < n - w));
    const s = slow[k]!;
    return Math.abs(a - b) < s ? (a + b + Math.sqrt(2 * s * s - (a - b) ** 2)) / 2 : Math.min(a, b) + s;
  };
  for (let k = 0; k < n; k++) {
    if (state[k] !== WAITING) continue;
    const t = reach(k);
    if (t < Infinity) push(k, t);
  }
  while (size) {
    const t = key[1]!;
    const k = pop();
    if (state[k] !== WAITING) continue;
    state[k] = DONE;
    at[k] = t;
    const c = k % w;
    if (c > 0 && state[k - 1] === WAITING) push(k - 1, reach(k - 1));
    if (c < w - 1 && state[k + 1] === WAITING) push(k + 1, reach(k + 1));
    if (k >= w && state[k - w] === WAITING) push(k - w, reach(k - w));
    if (k < n - w && state[k + w] === WAITING) push(k + w, reach(k + w));
  }

  const delay = new Float32Array(n);
  for (let k = 0; k < n; k++) if (state[k] === DONE && distance[k]! < SWELL_BENDS) delay[k] = (at[k]! - plain(k)) / period;
  goAshore(delay, state, w, h);
  return evened(delay, state, w, h);
}

/** The numbers of the nearest water, a few cells deep into the land. */
function goAshore(delay: Float32Array, state: Uint8Array, w: number, h: number): void {
  let edge: number[] = [];
  for (let k = w + 1; k < w * h - w - 1; k++) {
    if (state[k] !== DONE && (state[k - 1] === DONE || state[k + 1] === DONE || state[k - w] === DONE || state[k + w] === DONE)) edge.push(k);
  }
  const around = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
  for (let layer = 0; layer < ASHORE; layer++) {
    const values = edge.map((k) => {
      let [sum, count] = [0, 0];
      for (const d of around) if (state[k + d] === DONE) [sum, count] = [sum + delay[k + d]!, count + 1];
      return sum / count;
    });
    edge.forEach((k, i) => {
      delay[k] = values[i]!;
      state[k] = DONE;
    });
    const next = new Set<number>();
    for (const k of edge) {
      for (const d of [-1, 1, -w, w]) {
        const q = k + d;
        const c = q % w;
        if (state[q] !== DONE && q > w && q < w * h - w && c > 0 && c < w - 1) next.add(q);
      }
    }
    edge = [...next];
  }
}

/** Takes out the corners that a grid of square cells leaves in the crests. */
function evened(delay: Float32Array, state: Uint8Array, w: number, h: number): Float32Array {
  const out = delay.slice();
  const around = [[0, 4], [-1, 2], [1, 2], [-w, 2], [w, 2], [-w - 1, 1], [-w + 1, 1], [w - 1, 1], [w + 1, 1]] as const;
  for (let r = 1; r < h - 1; r++) {
    for (let k = r * w + 1; k < r * w + w - 1; k++) {
      if (state[k] !== DONE || delay[k] === 0) continue;
      let [sum, weight] = [0, 0];
      for (const [d, share] of around) if (state[k + d] === DONE) [sum, weight] = [sum + share * delay[k + d]!, weight + share];
      out[k] = sum / weight;
    }
  }
  return out;
}

const float = new Float32Array(1);
const bits = new Uint32Array(float.buffer);
/** A number as a graphics card stores it in two bytes. */
export function halfFloat(value: number): number {
  float[0] = Math.max(-65504, Math.min(65504, value));
  const b = bits[0]!;
  const sign = (b >>> 16) & 0x8000;
  const rounded = (b & 0x7fffffff) + 0x1000;
  if (rounded < 0x33000000) return sign;
  if (rounded < 0x38800000) return sign | Math.round(Math.abs(float[0]!) * 0x1000000);
  return sign | ((rounded - 0x38000000) >>> 13);
}

/** The coast as the two channels of a picture. `every` = 2 takes every other cell only, for a quarter of the memory. */
export function packCoast({ distance, delay }: Coast, w: number, h: number, every: 1 | 2): Uint16Array {
  const [cols, rows] = [w / every, h / every];
  const out = new Uint16Array(cols * rows * 2);
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = r * every * w + c * every;
      out[i++] = halfFloat(distance[k]!);
      out[i++] = halfFloat(delay[k]!);
    }
  }
  return out;
}

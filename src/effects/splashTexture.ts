/**
 * Four pieces of water that has been thrown and comes apart, side by side in one picture. It flies from the lower to the upper edge. Red are the threads that it is torn into, and green
 * the drops that are left in the end. How it goes over from one to the other says the shader (Sheets.ts).
 */
import * as THREE from 'three';
import { clamp, lerp, random, smoothstep } from '../core/math';

export const PIECES = 4;
/** Pixels of one piece, across its flight and along it. */
const [WIDE, LONG] = [128, 256];
/**
 * Threads in a piece: half their width and how far to the side they begin, as shares of its width, and how long they are, as a share of its length. They fan out by so much of that
 * distance over its whole length, and waver a little.
 */
const THREADS = { many: 30, half: [0.007, 0.028], aside: 0.23, long: [0.25, 0.85], fans: 0.6, wavers: 0.025 } as const;
/** Drops fly further to the sides and ahead than the threads. They are so many times as long as they are wide. */
const DROPS = { many: 110, half: [0.006, 0.02], aside: 0.3, long: [1, 2.6] } as const;

type Dice = () => number;
/** Around 0, most of them within half of the way to -1.5 and 1.5. */
const near = (dice: Dice): number => dice() + dice() + dice() - 1.5;

export function makeSplashes(): THREE.DataTexture {
  const data = new Uint8Array(PIECES * WIDE * LONG * 2);
  for (let n = 0; n < PIECES; n++) {
    const dice = random(5100 + n);
    const layers = [threads(dice), drops(dice)];
    for (let y = 0, k = 0; y < LONG; y++) {
      for (let x = 0; x < WIDE; x++, k++) {
        const [u, v] = [Math.abs((2 * x + 1) / WIDE - 1), Math.abs((2 * y + 1) / LONG - 1)];
        const rim = smoothstep(0.97, 0.8, u) * smoothstep(0.98, 0.86, v); // whatever reached the edge would show that this is a square
        layers.forEach((layer, c) => { data[(y * PIECES * WIDE + n * WIDE + x) * 2 + c] = 255 * clamp(layer[k]! * rim, 0, 1); });
      }
    }
  }
  const t = new THREE.DataTexture(data, PIECES * WIDE, LONG, THREE.RGFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Threads begin close together. Towards their ends they swell and shrink, and come apart into beads. */
function threads(dice: Dice): Float32Array {
  const out = new Float32Array(WIDE * LONG);
  for (let n = 0; n < THREADS.many; n++) {
    const [from, half, long] = [0.5 + THREADS.aside * near(dice), lerp(...THREADS.half, dice() ** 2), lerp(...THREADS.long, dice())];
    const start = 0.04 + dice() * (0.9 - long);
    const [strength, wave, turn, beads, beat] = [0.55 + 0.45 * dice(), 6 + 10 * dice(), 6.3 * dice(), 40 + 60 * dice(), 6.3 * dice()];
    for (let y = Math.floor(start * LONG); y < (start + long) * LONG; y++) {
      const [v, share] = [y / LONG, (y / LONG - start) / long];
      const x = from + (from - 0.5) * THREADS.fans * (v - 0.3) + THREADS.wavers * Math.sin(wave * v + turn);
      const bead = 1 - 0.8 * smoothstep(0.35, 1, share) * (0.5 + 0.5 * Math.sin(beads * v + beat + 2 * Math.sin(17 * v + turn)));
      paint(out, x, y, half * smoothstep(0, 0.12, share) * smoothstep(1, 0.75, share) ** 0.5 * bead, strength * bead);
    }
  }
  return out;
}

function drops(dice: Dice): Float32Array {
  const out = new Float32Array(WIDE * LONG);
  for (let n = 0; n < DROPS.many; n++) {
    const [x, v] = [0.5 + DROPS.aside * near(dice), 0.55 + 0.3 * near(dice)];
    const [half, long, strength] = [lerp(...DROPS.half, dice() ** 2), lerp(...DROPS.long, dice()), 0.6 + 0.4 * dice()];
    const reach = (half * long * WIDE) / LONG;
    for (let y = Math.floor((v - reach) * LONG); y <= (v + reach) * LONG; y++) {
      const off = (y / LONG - v) / reach;
      if (off * off < 1) paint(out, x, y, half * Math.sqrt(1 - off * off), strength);
    }
  }
  return out;
}

/** One row of a thread or a drop: thick in the middle and thin at the sides. What is there already stays if it is thicker. */
function paint(out: Float32Array, x: number, y: number, half: number, strength: number): void {
  if (y < 0 || y >= LONG) return;
  const wide = Math.max(half, 0.6 / WIDE);
  const weaker = half / wide;
  for (let i = Math.max(0, Math.floor((x - wide) * WIDE)); i <= Math.min(WIDE - 1, (x + wide) * WIDE); i++) {
    const off = ((i + 0.5) / WIDE - x) / wide;
    if (off * off < 1) out[y * WIDE + i] = Math.max(out[y * WIDE + i]!, strength * weaker * (1 - off * off));
  }
}

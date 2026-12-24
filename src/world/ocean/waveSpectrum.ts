/** Chooses the waves that make up one tile of sea. Plain numbers only, so it can be tested on its own. */
import { random } from '../../core/math';
import { SWELL, WIND_WAVES, type WaveTileInfo } from './seaSettings';

const GRAVITY = 9.81;

export interface Wave {
  /** Whole waves that fit across the tile along its two sides. Whole numbers make the tile repeat without a seam. */
  across: number;
  along: number;
  /** Metres from mean level to crest. */
  height: number;
  /** Radians: where it starts, and how fast it runs per second. */
  phase: number;
  speed: number;
}

/** Turns a compass direction (degrees from north, clockwise) into map axes x = east, z = south. */
export const compass = (degrees: number): [x: number, z: number] => {
  const a = (degrees * Math.PI) / 180;
  return [Math.sin(a), -Math.cos(a)];
};

/** How strongly waves of a given direction and length are present, per unit of wave number squared. */
function energy(kx: number, kz: number): number {
  const k = Math.hypot(kx, kz);
  const lean = (towards: number, spread: number) => {
    const [x, z] = compass(towards);
    const angle = Math.acos(Math.min(1, Math.max(-1, (kx * x + kz * z) / k)));
    const s = (spread * Math.PI) / 180;
    return Math.exp(-0.5 * (angle / s) ** 2) / (Math.sqrt(2 * Math.PI) * s);
  };
  // swell: long, regular waves from storms far away, gathered round one length
  const ks = (2 * Math.PI) / SWELL.length;
  const swell = ((SWELL.height / 4) ** 2 * Math.exp(-0.5 * ((k - ks) / (0.28 * ks)) ** 2) * lean(SWELL.towards, SWELL.spread)) / (k * 0.28 * ks * Math.sqrt(2 * Math.PI));
  // waves raised by the local wind: every length down to ripples, the short ones running in all directions
  const kw = (2 * Math.PI) / WIND_WAVES.length;
  const crisp = 1 + 0.16 * Math.log(Math.max(1, k / (6 * kw))) ** 2; // ripples are steeper than the longer waves that carry them
  const wind = ((crisp * WIND_WAVES.steepness) / k ** 4) * Math.exp(-1.25 * (kw / k) ** 2) * lean(WIND_WAVES.towards, WIND_WAVES.spread * Math.min(2.2, 1 + 0.3 * Math.log(Math.max(1, k / kw))));
  return swell + wind;
}

/** Average of the slope squared of a set of waves: how rough the water looks from far away. */
export const roughnessOf = (waves: Wave[], size: number): number =>
  waves.reduce((sum, w) => sum + (w.height * Math.hypot(w.across, w.along) * ((2 * Math.PI) / size)) ** 2 / 2, 0);

export function chooseWaves(tile: WaveTileInfo, seed: number): Wave[] {
  const rnd = random(seed);
  const step = (2 * Math.PI) / tile.size;
  const turn = (tile.turn * Math.PI) / 180;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const most = Math.ceil(tile.size / tile.shortest);
  const all: { across: number; along: number; k: number; energy: number }[] = [];
  for (let across = -most; across <= most; across++) {
    for (let along = -most; along <= most; along++) {
      const k = Math.hypot(across, along) * step;
      if (k < (2 * Math.PI) / tile.longest || k >= (2 * Math.PI) / tile.shortest) continue;
      const e = energy((across * c - along * s) * step, (across * s + along * c) * step) * step * step;
      if (e > 0) all.push({ across, along, k, energy: e });
    }
  }
  // cut the list, long waves first, into equal shares of steepness and let one wave stand for each share
  all.sort((a, b) => a.k - b.k);
  const total = all.reduce((sum, w) => sum + w.energy * w.k * w.k, 0);
  const waves: Wave[] = [];
  let at = 0;
  let passed = 0;
  for (let n = 1; n <= tile.waves && at < all.length; n++) {
    const from = at;
    let share = 0;
    while (at < all.length && (at === from || passed < (total * n) / tile.waves)) {
      passed += all[at]!.energy * all[at]!.k ** 2;
      share += all[at]!.energy;
      at++;
    }
    let pick = rnd() * share;
    let w = all[from]!;
    for (let q = from; q < at && pick >= 0; q++) {
      w = all[q]!;
      pick -= w.energy;
    }
    waves.push({ across: w.across, along: w.along, height: Math.sqrt(2 * share), phase: rnd() * 2 * Math.PI, speed: Math.sqrt(GRAVITY * w.k) });
  }
  return waves;
}

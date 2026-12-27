/**
 * Noise that goes on for ever: wind, tyres, rain, escaping air. It is put together from waves that all fit a whole number of times into the loop, so its end joins its beginning without a seam, and it
 * has the spectrum that one asks for. Whoever needs it to be louder, brighter or higher turns that on a `Loop` (Desk.ts). The samples are made without Web Audio, so tests can look at them.
 */
import { STORED } from '../config/sound';
import { transform } from './fourier';

/** Middles of the octaves for which a spectrum gives levels, hertz. */
export const OCTAVES = [63, 125, 250, 500, 1000, 2000, 4000, 8000] as const;
/** Level of the sound in each of those octaves, dB. Only the differences count. Between them it changes evenly, and it goes on like that at both ends. */
export type Spectrum = readonly [number, number, number, number, number, number, number, number];

export interface NoiseOptions {
  /** At least so long, seconds. The waves of low notes make a pattern that can be recognised when it comes back after a second or two. */
  seconds?: number;
  /** 2 for a sound that is all around: its two sides have nothing in common but the spectrum. */
  channels?: 1 | 2;
  /** Loudness of the whole, LUFS. */
  stored?: number;
  /** Next to nothing is left below this, hertz: loudspeakers cannot play it, and it would only use up the room that others need. */
  low?: number;
  high?: number;
  /** Two loops of the same spectrum with another number have nothing else in common. With the same number they would cancel each other here and there. */
  seed?: number;
}

/** How much louder the ear finds a frequency than others: the two filters of ITU-R BS.1770, worked out for 48 kHz, as a gain. */
const RATED = 48000;
const filter = (b: readonly number[], a: readonly number[], hertz: number): number => {
  const w = (2 * Math.PI * hertz) / RATED;
  const size = (c: readonly number[]): number => Math.hypot(c[0]! + c[1]! * Math.cos(w) + c[2]! * Math.cos(2 * w), c[1]! * Math.sin(w) + c[2]! * Math.sin(2 * w));
  return size(b) / size(a);
};
export const loudnessAt = (hertz: number): number =>
  filter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], hertz) * filter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], hertz);
/** A mean square of 1 has this loudness, LUFS. */
const FULL = -0.691;
/** Waves whose frequencies lie within this factor get the same strength on average. */
const NEIGHBOURS = 1.01;
/** No noise is made longer than this, seconds: it would take minutes, and all the memory that there is. */
const LONGEST = 40;

/** The samples of each channel. Their number is a power of two. */
export function noiseSamples(rate: number, spectrum: Spectrum, { seconds = 5, channels: sides = 1, stored = STORED, low = 35, high = 16000, seed = 1 }: NoiseOptions = {}): Float32Array<ArrayBuffer>[] {
  const channels = Math.min(sides, 2);
  const n = 2 ** Math.ceil(Math.log2(Math.min(seconds, LONGEST) * rate));
  let state = Math.imul(seed, 48271) & 0x7fffffff || 1;
  const dice = (): number => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const power = [0, 0];
  const last = Math.min(n / 2 - 1, Math.floor((Math.min(high, rate * 0.45) * n) / rate));
  let size = 0;
  let loud = 0;
  for (let k = 1, next = 1; k <= last; k++) {
    if (k >= next) { // neighbours are so much alike that one in a hundred has to be worked out
      next = k * NEIGHBOURS;
      const hertz = (k * rate) / n;
      const place = Math.log2(hertz / OCTAVES[0]);
      const i = Math.min(OCTAVES.length - 2, Math.max(0, Math.floor(place)));
      const level = spectrum[i]! + (spectrum[i + 1]! - spectrum[i]!) * (place - i);
      // the same power anywhere within an octave, whose upper half has more waves than the lower one
      size = 10 ** (level / 20) / Math.sqrt(hertz * (1 + (low / hertz) ** 6));
      loud = loudnessAt(hertz) ** 2;
    }
    for (let channel = 0; channel < channels; channel++) {
      const strong = size * Math.sqrt(-2 * Math.log(dice()));
      const turn = 2 * Math.PI * dice();
      const c = strong * Math.cos(turn);
      const s = strong * Math.sin(turn);
      power[channel]! += 2 * strong * strong * loud;
      // one transform makes two sounds that have nothing to do with each other: the second one is its imaginary part
      if (channel === 0) { re[k]! += c; im[k]! += s; re[n - k]! += c; im[n - k]! -= s; } else { re[k]! -= s; im[k]! += c; re[n - k]! += s; im[n - k]! += c; }
    }
  }
  transform(re, im);
  return [re, im].slice(0, channels).map((x, channel) => {
    const gain = 10 ** ((stored - FULL) / 20) / Math.sqrt(power[channel]! * channels);
    return Float32Array.from(x, (v) => v * gain);
  });
}

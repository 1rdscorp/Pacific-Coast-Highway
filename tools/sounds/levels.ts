/** Measures sounds: how loud they are, how much of that lies where, and whether a loop closes. For the tools and for the tests. */

import { transform } from '../../src/sound/fourier';

type Samples = Float32Array;
/** b0, b1, b2 and a1, a2 of a filter of second order. */
type Filter = readonly [b: readonly [number, number, number], a: readonly [number, number]];

/** One filter over a whole sound. */
function pass(x: Samples, [b, a]: Filter): Samples {
  const y = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const now = b[0] * x[i]! + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = now;
    y[i] = now;
  }
  return y;
}
const meanSquare = (x: Samples): number => x.reduce((sum, v) => sum + v * v, 0) / x.length;
const dB = (power: number): number => 10 * Math.log10(Math.max(power, 1e-15));

/** The two filters of ITU-R BS.1770 for 48,000 samples per second. */
const K_WEIGHTING: readonly Filter[] = [
  [[1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]],
  [[1, -2, 1], [-1.99004745483398, 0.99007225036621]],
];
const only48 = (rate: number): void => { if (rate !== 48000) throw new Error('The filters are those for 48 kHz'); };

/** Follows the loudness of a sound: one channel as BS.1770 weighs it. */
export function weighed(x: Samples, rate: number): Samples {
  only48(rate);
  return K_WEIGHTING.reduce(pass, x);
}
/** Loudness of the whole, LUFS, without the gates that leave out silence. */
export function lufs(channels: readonly Samples[], rate: number): number {
  return -0.691 + dB(channels.reduce((all, x) => all + meanSquare(weighed(x, rate)), 0));
}

/** Power of a sound in pieces of 0.1 s, as BS.1770 weighs it, all channels together. */
function pieces(channels: readonly Samples[], rate: number): Float64Array {
  const step = rate / 10;
  const power = new Float64Array(Math.floor(channels[0]!.length / step));
  for (const x of channels) {
    const y = weighed(x, rate);
    for (let k = 0; k < power.length; k++) power[k]! += meanSquare(y.subarray(k * step, (k + 1) * step));
  }
  return power;
}
/** What a loudness meter shows over the time, LUFS: ten values a second, each for the last 0.4 s. */
export function course(channels: readonly Samples[], rate: number): number[] {
  const power = pieces(channels, rate);
  return Array.from(power, (_, k) => {
    const last = power.subarray(Math.max(0, k - 3), k + 1);
    return -0.691 + dB(last.reduce((a, b) => a + b, 0) / last.length);
  });
}
/** Loudness of a whole programme, LUFS, with the gates of BS.1770: silence, and what is 10 LU below the rest, does not count. */
export function programme(channels: readonly Samples[], rate: number): number {
  const mean = (list: number[]): number => 10 * Math.log10(list.reduce((sum, l) => sum + 10 ** (l / 10), 0) / Math.max(list.length, 1) || 1e-10);
  const loud = course(channels, rate).slice(3).filter((l) => l > -70);
  const gate = mean(loud) - 10;
  return mean(loud.filter((l) => l > gate));
}
/** The highest sample, dBFS. */
export function peak(channels: readonly Samples[]): number {
  let most = 1e-9;
  for (const x of channels) for (const v of x) most = Math.max(most, Math.abs(v));
  return 20 * Math.log10(most);
}

/** Thirds of an octave from 200 Hz to 8 kHz: what lies below, the loudspeakers of a laptop do not play. */
const THIRDS = Array.from({ length: 17 }, (_, k) => 200 * 2 ** (k / 3));
const WINDOW = 8192;
/** Power in each of them, ten times a second, of both channels together. */
function thirds([left, right]: readonly Samples[], rate: number): Float64Array[] {
  const [re, im] = [new Float64Array(WINDOW), new Float64Array(WINDOW)];
  return Array.from({ length: Math.floor((left!.length - WINDOW) / (rate / 10)) }, (_, k) => {
    const from = k * (rate / 10);
    for (let i = 0; i < WINDOW; i++) re[i] = (left![from + i]! + right![from + i]!) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
    im.fill(0);
    transform(re, im);
    return Float64Array.from(THIRDS, (hertz) => {
      let sum = 0;
      for (let i = Math.ceil((hertz / EDGE / rate) * WINDOW); i < (hertz * EDGE * WINDOW) / rate; i++) sum += re[i]! ** 2 + im[i]! ** 2;
      return sum;
    });
  });
}
/**
 * Whether each of several sounds can be heard among the others: ten times a second, how many dB it is above all the others together in the third of an octave where it stands out most. Above about 0 one
 * notices it when one listens for it, and from 6 on everybody does.
 */
export function standsOut(sounds: Record<string, readonly Samples[]>, rate: number): Record<string, number[]> {
  const bands = Object.entries(sounds).map(([name, channels]) => [name, thirds(channels, rate)] as const);
  return Object.fromEntries(bands.map(([name, own]) => [name, own.map((powers, t) => Math.max(...powers.map((power, band) => {
    let rest = 1e-6;
    for (const [other, theirs] of bands) if (other !== name) rest += theirs[t]![band]!;
    return dB(power) - dB(rest);
  })))]));
}

/** Level of one frequency in a sound, dB. */
export function tone(x: Samples, rate: number, hertz: number): number {
  let [re, im, all] = [0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length);
    re += x[i]! * w * Math.cos((2 * Math.PI * hertz * i) / rate);
    im += x[i]! * w * Math.sin((2 * Math.PI * hertz * i) / rate);
    all += w;
  }
  return 20 * Math.log10((2 * Math.hypot(re, im)) / all + 1e-12);
}

/** Moments with a click in them, seconds: 3 ms in which there is far more above 9 kHz than in the quarter second around them, and enough to be heard. */
export function clicks(x: Samples, rate: number, { over = 12, least = -75 } = {}): { at: number; level: number }[] {
  const y = between(x, rate, 9000, 19000);
  const n = Math.round(rate * 0.003);
  const level = Array.from({ length: Math.floor(y.length / n) }, (_, k) => dB(meanSquare(y.subarray(k * n, (k + 1) * n))));
  const [far, near] = [42, 3];
  return level.flatMap((l, k) => {
    if (l < least) return [];
    const around = [...level.slice(Math.max(0, k - far), Math.max(0, k - near)), ...level.slice(k + near + 1, k + far)].sort((a, b) => a - b);
    return l > around[around.length >> 1]! + over ? [{ at: (k * n) / rate, level: l }] : [];
  });
}

/** A-weighting (IEC 61672): its poles, hertz, two by two, and whether the pair takes away what is below or what is above. */
const A_WEIGHTING = [[20.6, 20.6, 'below'], [107.7, 737.9, 'below'], [12194, 12194, 'above']] as const;
/** Sound level, dB(A), of samples in pascals. */
export function dBA(channels: readonly Samples[], rate: number): number {
  const k = 2 * rate;
  const filters = A_WEIGHTING.map(([first, second, takes]): Filter => {
    const [p, q] = [2 * Math.PI * first, 2 * Math.PI * second];
    const whole = (k + p) * (k + q);
    const [side, middle] = takes === 'below' ? [k * k, -2 * k * k] : [p * q, 2 * p * q];
    return [[side / whole, middle / whole, side / whole], [(2 * (p * q - k * k)) / whole, ((k - p) * (k - q)) / whole]];
  });
  // 1.2589 makes it 0 dB at 1 kHz, and 94 dB are one pascal
  return 94 + 20 * Math.log10(1.2589) + dB(channels.reduce((all, x) => all + meanSquare(filters.reduce(pass, x)), 0));
}

/** From the middle of a third of an octave to its ends. */
const EDGE = 2 ** (1 / 6);
/** What is left of a sound between two frequencies. */
export function between(x: Samples, rate: number, from: number, to: number): Samples {
  const steep = (type: 'high' | 'low', at: number): Filter => {
    const w = (2 * Math.PI * Math.min(at, rate * 0.49)) / rate;
    const alpha = Math.sin(w) / Math.SQRT2;
    const c = Math.cos(w);
    const k = (type === 'low' ? (1 - c) / 2 : (1 + c) / 2) / (1 + alpha);
    return [[k, type === 'low' ? 2 * k : -2 * k, k], [(-2 * c) / (1 + alpha), (1 - alpha) / (1 + alpha)]];
  };
  let y = x;
  for (let k = 0; k < 4; k++) y = pass(pass(y, steep('high', from)), steep('low', to));
  return y;
}
/** Level of the third of an octave around a frequency, dB. */
export function bandLevel(x: Samples, rate: number, hertz: number): number {
  const y = between(x, rate, hertz / EDGE, hertz * EDGE);
  return dB(meanSquare(y.subarray(y.length >> 3)));
}

/** The step from the last sample of a loop to its first one, compared with the greatest step anywhere in it. */
export function seam(x: Samples): number {
  let most = 0;
  for (let i = 1; i < x.length; i++) most = Math.max(most, Math.abs(x[i]! - x[i - 1]!));
  return Math.abs(x[0]! - x.at(-1)!) / most;
}

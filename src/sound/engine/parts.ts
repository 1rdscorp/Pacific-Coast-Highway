/**
 * Small building blocks for sound that is worked out sample by sample: resonances, pipes, echoes, pulses and random numbers.
 * Each of them goes through a whole piece of sound at a time. Called for every sample it would leave rubbish in memory each time, and
 * the audio thread has no time to clean up.
 */
import type { Echo, Tone } from './EngineSpec';

/** A piece of sound. */
export type Piece = Float64Array;

/** Several resonances side by side that ring with the same sound. Each lets through what lies around its frequency. */
export class Tones {
  /** For each: three factors, and its last two samples. */
  private readonly tones: { b: number; p: number; q: number; last: Float64Array }[];
  private readonly heard = new Float64Array(2);

  constructor(list: readonly Tone[], rate: number) {
    this.tones = list.map(([frequency, sharp, gain]) => {
      const w = 2 * Math.PI * Math.min(frequency / rate, 0.45);
      const alpha = Math.sin(w) / (2 * sharp);
      return { b: (gain * alpha) / (1 + alpha), p: (2 * Math.cos(w)) / (1 + alpha), q: (1 - alpha) / (1 + alpha), last: new Float64Array(2) };
    });
  }

  /** Adds what rings with `x` to `out`. */
  add(x: Piece, out: Piece, n: number): void {
    const { tones, heard } = this;
    for (let k = 0; k < tones.length; k++) {
      const { b, p, q, last } = tones[k]!;
      let x1 = heard[0]!;
      let x2 = heard[1]!;
      let y1 = last[0]!;
      let y2 = last[1]!;
      for (let i = 0; i < n; i++) {
        const now = x[i]!;
        const y = b * (now - x2) + p * y1 - q * y2;
        x2 = x1;
        x1 = now;
        y2 = y1;
        y1 = y;
        out[i] = out[i]! + y;
      }
      last[0] = y1;
      last[1] = y2;
    }
    heard[1] = n > 1 ? x[n - 2]! : heard[0]!;
    heard[0] = x[n - 1]!;
  }
}

/** Lets through what lies below a frequency, and takes away more and more above it. */
export class Muffle {
  private readonly b: number;
  private readonly p: number;
  private readonly q: number;
  private readonly last = new Float64Array(4);

  constructor([frequency, sharp]: readonly [number, number], rate: number) {
    const w = 2 * Math.PI * Math.min(frequency / rate, 0.45);
    const alpha = Math.sin(w) / (2 * sharp);
    this.b = (1 - Math.cos(w)) / 2 / (1 + alpha);
    this.p = (2 * Math.cos(w)) / (1 + alpha);
    this.q = (1 - alpha) / (1 + alpha);
  }

  add(x: Piece, out: Piece, n: number): void {
    const { b, p, q, last } = this;
    let x1 = last[0]!;
    let x2 = last[1]!;
    let y1 = last[2]!;
    let y2 = last[3]!;
    for (let i = 0; i < n; i++) {
      const now = x[i]!;
      const y = b * (now + 2 * x1 + x2) + p * y1 - q * y2;
      x2 = x1;
      x1 = now;
      y2 = y1;
      y1 = y;
      out[i] = out[i]! + y;
    }
    last[0] = x1;
    last[1] = x2;
    last[2] = y1;
    last[3] = y2;
  }
}

/** A pipe with an open end: what arrives there partly comes back upside down and duller, and rings with what follows. */
export class Pipe {
  private readonly line: Float64Array;
  private at = 0;
  private readonly dull = new Float64Array(1);

  /** `echo` is the share that comes back, 0 to 1, `brightness` how much of the high notes does, 0 to 1. */
  constructor(seconds: number, private readonly echo: number, private readonly brightness: number, rate: number) {
    this.line = new Float64Array(Math.max(2, Math.round(seconds * rate)));
  }

  /** Sends a piece through. */
  pass(x: Piece, n: number): void {
    const { line, echo, brightness } = this;
    let { at } = this;
    let dull = this.dull[0]!;
    for (let i = 0; i < n; i++) {
      dull += (line[at]! - dull) * brightness;
      const y = x[i]! - echo * dull;
      line[at] = y;
      x[i] = y;
      if (++at === line.length) at = 0;
    }
    this.at = at;
    this.dull[0] = dull;
  }
}

/** The same sound arriving again from walls, windows or the ground: some notes grow by it and others go. */
export class Echoes {
  private readonly line: Float64Array;
  private readonly later: { samples: number; gain: number }[];
  private at = 0;

  constructor(list: readonly Echo[], rate: number) {
    this.later = list.map(([ms, gain]) => ({ samples: Math.max(1, Math.round((ms / 1000) * rate)), gain }));
    this.line = new Float64Array(2 ** Math.ceil(Math.log2(Math.max(64, ...this.later.map((e) => e.samples + 64)))));
  }

  /** Adds the echoes of `x` to `out`. */
  add(x: Piece, out: Piece, n: number): void {
    const { line, later, at } = this;
    const mask = line.length - 1;
    for (let i = 0; i < n; i++) line[(at + i) & mask] = x[i]!;
    for (let k = 0; k < later.length; k++) {
      const { samples, gain } = later[k]!;
      const from = at - samples;
      for (let i = 0; i < n; i++) out[i] = out[i]! + gain * line[(from + i) & mask]!;
    }
    this.at = (at + n) & mask;
  }
}

/** Points in a pulse shape. More would not be heard. */
const POINTS = 1024;
export type Shape = Float32Array;

/** A shape given as a function of 0 to 1, stored so that it can be read between points. */
export function shape(f: (x: number) => number): Shape {
  return Float32Array.from({ length: POINTS + 2 }, (_, i) => f(Math.min(1, i / POINTS)));
}

/** Pulses of the same shape that overlap, each with its own strength and length: up to `VOICES` at a time. */
const VOICES = 4;
export class Pulses {
  /** How far each has got, 0 to 1; below 0 it has not begun; 1 and more is over. */
  private readonly x = new Float64Array(VOICES).fill(1);
  private readonly step = new Float64Array(VOICES);
  private readonly size = new Float64Array(VOICES);
  private next = 0;

  constructor(private readonly table: Shape) {}

  /** Starts one: its strength, its length and how long it waits, both in samples. */
  start(size: number, length: number, wait: number): void {
    const v = this.next;
    this.next = (v + 1) % VOICES;
    this.size[v] = size;
    this.step[v] = 1 / length;
    this.x[v] = -wait / length;
  }

  add(out: Piece, n: number): void {
    const { table } = this;
    for (let v = 0; v < VOICES; v++) {
      let x = this.x[v]!;
      if (x >= 1) continue;
      const step = this.step[v]!;
      const size = this.size[v]!;
      for (let i = 0; i < n && x < 1; i++, x += step) {
        if (x < 0) continue;
        const p = x * POINTS;
        const k = p | 0;
        const a = table[k]!;
        out[i] = out[i]! + size * (a + (table[k + 1]! - a) * (p - k));
      }
      this.x[v] = x;
    }
  }
}

/** Random numbers that are the same in every run with the same seed, so that tests can compare. */
export class Chance {
  private readonly s = new Int32Array(1);

  constructor(seed: number) {
    this.s[0] = (seed * 2654435761) | 0 || 1;
  }

  /** Evenly spread between -1 and 1. */
  even(): number {
    this.s[0] = (Math.imul(this.s[0]!, 1664525) + 1013904223) | 0;
    return this.s[0]! * 4.656612873077393e-10;
  }

  /** Mostly near 0, with a spread of about 1 and never beyond 2.5. */
  normal(): number {
    return (this.even() + this.even() + this.even()) * 0.85;
  }

  /** Hiss of the loudness that `even` has. */
  fill(out: Piece, n: number): void {
    let s = this.s[0]!;
    for (let i = 0; i < n; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      out[i] = s * 4.656612873077393e-10;
    }
    this.s[0] = s;
  }
}

/** A steady tone whose pitch may change. */
export class Whistle {
  private readonly turn = new Float64Array(1);

  /** `step` is the share of a wave that passes in one sample. */
  add(out: Piece, n: number, step: number, gain: number): void {
    let turn = this.turn[0]!;
    for (let i = 0; i < n; i++) {
      turn += step;
      if (turn >= 1) turn -= 1;
      // a sine to within a thousandth, for a fraction of what Math.sin costs
      const x = turn * 2 - 1;
      const y = -4 * x * (1 - Math.abs(x));
      out[i] = out[i]! + gain * y * (0.775 + 0.225 * Math.abs(y));
    }
    this.turn[0] = turn;
  }
}

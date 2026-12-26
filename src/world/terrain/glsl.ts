/** Small helpers for writing settings from groundLook.ts into shader source. */
import { lattice, PATTERN_PERIOD } from './groundLook';

export const num = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);
export const vec3 = (c: readonly number[]): string => `vec3(${c.map(num).join(', ')})`;
/** 0 at the first distance, 1 at the second, which may be the smaller one: smoothstep() alone promises nothing about edges that run backwards. */
export const ramp = ([from, to]: readonly [number, number], v = 'away'): string =>
  (from < to ? `smoothstep(${num(from)}, ${num(to)}, ${v})` : `(1.0 - smoothstep(${num(to)}, ${num(from)}, ${v}))`);
/** Matrix that turns metres into repeats of a pattern. */
export const repeats = (tile: number, turn: number): string => {
  const [a, b] = lattice(tile, turn);
  return `(mat2(${num(a)}, ${num(b)}, ${num(-b)}, ${num(a)}) / ${num(PATTERN_PERIOD)})`;
};
export const table = (type: string, name: string, rows: string[]): string =>
  `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.join(', ')});`;
/** Cosine of an angle in degrees: the y of a surface normal leaning that far. */
export const leaning = (degrees: number): string => num(Math.round(Math.cos((degrees * Math.PI) / 180) * 1e4) / 1e4);

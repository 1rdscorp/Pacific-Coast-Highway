/**
 * Reads a grid of numbers as a surface without any edges. Between the four nearest numbers, as graphics cards read a picture by themselves, a surface has a
 * crease along every line of the grid, and in fog one sees that. A cubic curve through four times four of them (a B-spline) has none; it lies a little below
 * the peaks and above the hollows.
 */
import { clamp } from '../../core/math';

const weights = (f: number): [number, number, number, number] => {
  const g = 1 - f;
  return [(g * g * g) / 6, 2 / 3 - 0.5 * f * f * (2 - f), 2 / 3 - 0.5 * g * g * (2 - g), (f * f * f) / 6];
};

/** At `u` columns and `v` rows from the first number. Beyond the edge the grid goes on as it is there. */
export function smoothLook(grid: ArrayLike<number>, columns: number, rows: number, u: number, v: number): number {
  const [c, r] = [Math.floor(u), Math.floor(v)];
  const [across, down] = [weights(u - c), weights(v - r)];
  let sum = 0;
  for (let j = 0; j < 4; j++) {
    const row = clamp(r + j - 1, 0, rows - 1) * columns;
    for (let i = 0; i < 4; i++) sum += down[j]! * across[i]! * grid[row + clamp(c + i - 1, 0, columns - 1)]!;
  }
  return sum;
}

/**
 * The same for shaders, which get by with four looks (C. Sigg and M. Hadwiger, 2005). `smoothPlaces(at, size, low)`: from a place on a picture of so many
 * pixels, 0 to 1, to the four places to look at, as two times two coordinates, and the share of the first ones. `smoothMix` puts them together: looks at xy,
 * zy, xw and zw.
 */
export const SMOOTH_LOOK_GLSL = /* glsl */ `
#ifndef SMOOTH_LOOK
#define SMOOTH_LOOK
vec4 smoothPlaces(vec2 at, vec2 size, out vec2 low) {
  vec2 p = at * size - 0.5, f = fract(p), g = 1.0 - f;
  p -= f;
  vec2 w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w3 = f * f * f / 6.0;
  low = g * g * g / 6.0 + w1;
  return vec4((p - 0.5 + w1 / low) / size, (p + 1.5 + w3 / (1.0 - low)) / size);
}
vec4 smoothMix(vec4 a, vec4 b, vec4 c, vec4 d, vec2 low) { return mix(mix(d, c, low.x), mix(b, a, low.x), low.y); }
#endif`;

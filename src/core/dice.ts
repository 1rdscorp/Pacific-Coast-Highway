/**
 * Dice that fall the same way every time: random numbers for whole numbers, such as a square of land, a stretch of road or a drop of rain. `dice` is for scripts, DICE_GLSL for
 * shaders. Both reckon with whole numbers only, which gives the same result on every computer and every graphics card.
 *
 * A number is multiplied, so that its neighbours land far apart, and then stirred until every bit has a say in all others. The stirring is that at the end of MurmurHash3, which its
 * author Austin Appleby has put into the public domain. For random numbers in a row see `random` in math.ts.
 */
const [FIRST, SECOND] = [0x85ebca6b, 0xc2b2ae35];

function stir(h: number): number {
  h = Math.imul(h ^ (h >>> 16), FIRST);
  h = Math.imul(h ^ (h >>> 13), SECOND);
  return h ^ (h >>> 16);
}

/** A number from 0 up to 1 for one, two or three whole numbers. */
export const dice = (i: number, j = 0, k = 0): number => (stir(stir(stir(i + 1) + j) + k) >>> 0) / 4294967296;

const hex = (n: number): string => `0x${n.toString(16)}u`;
/**
 * What the four numbers of a shader are multiplied by. All are odd, and none has a pattern: 2^32 divided by the golden ratio, as D. Knuth advises, and the roots of 2, 3 and 5 behind
 * the point, as shares of 2^32.
 */
const FACTORS = [0x9e3779b1, 0x6a09e667, 0xbb67ae85, 0x3c6ef373];

/** GLSL: `vec4 dice(n)` gives four numbers from 0 up to 1 for an int, an ivec2 or an ivec3. */
export const DICE_GLSL = /* glsl */ `
#ifndef DICE
#define DICE
int stirred(int n) {
  uint h = uint(n);
  h = (h ^ (h >> 16)) * ${hex(FIRST)};
  h = (h ^ (h >> 13)) * ${hex(SECOND)};
  return int(h ^ (h >> 16));
}
vec4 dice(int n) {
  uvec4 h = uint(n) * uvec4(${FACTORS.map(hex).join(', ')}) + uvec4(1u, 2u, 3u, 4u);
  h = (h ^ (h >> 16)) * ${hex(FIRST)};
  h = (h ^ (h >> 13)) * ${hex(SECOND)};
  return vec4((h ^ (h >> 16)) >> 8) / 16777216.0;
}
vec4 dice(ivec2 n) { return dice(stirred(n.x + 1) + n.y); }
vec4 dice(ivec3 n) { return dice(stirred(stirred(n.x + 1) + n.y) + n.z); }
#endif`;

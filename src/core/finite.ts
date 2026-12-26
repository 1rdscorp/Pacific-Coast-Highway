/**
 * Shader code that keeps values which are no numbers (NaN) out of a picture that another shader reads. One pixel of that kind hardly shows by itself, but whoever mixes it with its neighbours makes a
 * large spot of it, and a picture that feeds on the last one never gets rid of it again.
 *
 * It is the last line of defence. A shader must not make such values in the first place: GLSL leaves open what comes out of pow() below 0, of the square root or the logarithm of a negative number, of
 * normalize() for nothing, of atan(0, 0) and of 0 / 0. Many a program gives an ordinary number there, and the graphics card in front of the player none. `tests/e2e/numbers.mjs` finds such places.
 */

/**
 * As bright as a colour can get. A picture of half floats ends at 65,504, and what is brighter is infinite in it, like the glint of a low sun in chrome. That still looks right, but whatever hides a
 * part of it then makes infinity times 0 of it, which is no number.
 */
const BRIGHTEST = 60_000;

/**
 * GLSL: `finite(colour)` is the colour, or black if it is no number, and never infinite. `finite(numbers)` for four numbers that are no colour gives zeros if any of them is infinite or no number.
 *
 * It looks at the bits, for two reasons. Compilers may take it for granted that isnan() is never true, and leave it out. And cards do not agree about min() and max(): of a value that is no number and
 * a limit, many hand on the limit, which makes the brightest light of the whole picture out of the broken pixel.
 */
export const FINITE_GLSL = /* glsl */ `
#ifndef FINITE
#define FINITE
vec3 finite(vec3 c) { return (floatBitsToUint(c.r + c.g + c.b) & 0x7fffffffu) > 0x7f800000u ? vec3(0.0) : clamp(c, 0.0, ${BRIGHTEST.toFixed(1)}); }
vec4 finite(vec4 v) { return (floatBitsToUint(v.x + v.y + v.z + v.w) & 0x7f800000u) == 0x7f800000u ? vec4(0.0) : v; }
#endif`;

/**
 * GLSL: `heldBack(light, most)` is light that would be too bright for a picture, made weaker as a whole. Where red, green and blue are cut off one by one, amber becomes lemon yellow. What
 * is no number comes out black.
 */
import { FINITE_GLSL } from '../core/finite';

export const HELD_BACK_GLSL = /* glsl */ `
${FINITE_GLSL}
#ifndef HELD_BACK
#define HELD_BACK
vec3 heldBack(vec3 light, float most) {
  light = finite(light);
  return light * min(1.0, most / max(max(light.r, light.g), max(light.b, 1e-6)));
}
#endif`;

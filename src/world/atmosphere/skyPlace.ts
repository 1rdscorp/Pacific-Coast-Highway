/**
 * How the round picture of the whole sky is laid out: overhead is in the middle, and the horizon at the rim. A degree near the horizon, where one looks most, gets five times
 * as much room as one overhead. Both ways are cheap to work out.
 */

/** Half the width of the round picture, as a share of the square that it is in. */
const RIM = 0.49;

/** `skyPlace(direction)`: from a direction, one unit long, to its place on the picture. Below the horizon it stays at the horizon. */
export const SKY_PLACE_GLSL = /* glsl */ `
vec2 skyPlace(vec3 dir) {
  return 0.5 + ${RIM.toFixed(2)} * (dir.y > 0.0 ? dir.xz / (1.0 + sqrt(dir.y)) : dir.xz / max(length(dir.xz), 1e-5));
}`;

/** `skyDirection(place)`: the way back. */
export const SKY_DIRECTION_GLSL = /* glsl */ `
vec3 skyDirection(vec2 place) {
  vec2 q = (place - 0.5) / ${RIM.toFixed(2)};
  float r2 = dot(q, q);
  if (r2 >= 1.0) return vec3(q.x, 0.0, q.y) / sqrt(r2);
  float s = 1.0 - sqrt(r2); // the square root of the height: s^4 + r^2 (1 + s)^2 = 1, solved with Newton's method
  for (int k = 0; k < 3; k++) s -= (s * s * s * s + r2 * (1.0 + s) * (1.0 + s) - 1.0) / (4.0 * s * s * s + 2.0 * r2 * (1.0 + s));
  return normalize(vec3(q.x * (1.0 + s), s * s, q.y * (1.0 + s)));
}`;

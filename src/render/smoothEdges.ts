/**
 * Softens jagged edges in a picture that was painted with one sample per pixel, as on Low: it averages along every edge, after "FXAA" by Timothy Lottes. Bright colours count for less in that, or they
 * would swallow the dark side.
 *
 * What has smooth edges of its own would only get blurred, and round dots would turn into little crosses. It says so in the alpha of the picture, which nothing else needs: lettering on a dashboard
 * makes it 0 (vehicles/cockpit/glow.ts). Stars, reflectors and lamps far away are added to what is there, alpha and all, so where one of these points of light has been painted it is 2.
 */
import { EXPOSURE } from './film';

/** GLSL: `smoothed(at, found)`, where `found` is what the picture has at that place. It needs `seen(at)`, which reads the colour at any place, and `finite` (core/finite.ts). */
export const SMOOTH_EDGES_GLSL = /* glsl */ `
uniform vec2 pixel;
/** How bright a colour looks, roughly: enough to find edges by. */
float lightness(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)) * ${EXPOSURE.toFixed(3)};
  return sqrt(l / (1.0 + l));
}
vec4 weighed(vec2 at) {
  vec3 c = seen(at);
  return vec4(c, 1.0) / (1.0 + ${EXPOSURE.toFixed(3)} * max(c.r, max(c.g, c.b)));
}
vec3 smoothed(vec2 at, vec4 found) {
  vec3 centre = finite(found.rgb);
  if (found.a < 0.5 || found.a > 1.5) return centre;
  float nw = lightness(seen(at + pixel * vec2(-1.0, 1.0)));
  float ne = lightness(seen(at + pixel));
  float sw = lightness(seen(at - pixel));
  float se = lightness(seen(at + pixel * vec2(1.0, -1.0)));
  float here = lightness(centre);
  float low = min(here, min(min(nw, ne), min(sw, se)));
  float high = max(here, max(max(nw, ne), max(sw, se)));
  if (high - low < max(0.03, 0.12 * high)) return centre;
  vec2 along = vec2(sw + se - nw - ne, ne + se - nw - sw); // at right angles to the way in which it gets brighter
  float level = max((nw + ne + sw + se) * 0.03, 0.008);
  along = clamp(along / (min(abs(along.x), abs(along.y)) + level), -8.0, 8.0) * pixel;
  vec4 near = weighed(at - along / 6.0) + weighed(at + along / 6.0);
  vec4 wide = near + weighed(at - 0.5 * along) + weighed(at + 0.5 * along);
  vec3 result = wide.rgb / wide.a, close = near.rgb / near.a;
  float l = lightness(result);
  // reached across another edge, or past the end of this one: stay close, or a distant sign in the headlights would become a small cross
  return l < low || l > high || abs(l - lightness(close)) > 0.2 * (high - low) ? close : result;
}`;

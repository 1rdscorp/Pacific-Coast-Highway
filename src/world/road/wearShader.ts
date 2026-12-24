/**
 * What decades of traffic and landslides do to asphalt (GLSL): tar-filled cracks, dug-up and refilled
 * rectangles, and crazed old pullouts. Every spot is picked by a repeatable random number for its stretch
 * of road, so the same crack is in the same place on every visit. Left out on the Low setting.
 */
import { LOOK } from './roadLook';
import { f } from './glsl';

export const ROAD_WEAR = /* glsl */ `
#ifndef ROAD_SIMPLE
// Number of the 'length' metre block we are in, counted from the start of the route.
float blockOf(float length) {
  return floor(at.y / length) + floor(vStart / length + 0.5);
}

// Cracks sealed with tar. Returns how much of the pixel is tar.
float tarLines(float amount) {
  // across the road, wandering a little
  vec4 h = random4(blockOf(6.4));
  float bend = textureLod(uNoise, vec2(at.x / 14.0 + 9.0 * h.y, h.z), 3.0).r - 0.5; // the blurred noise bends gently
  float jag = textureLod(uNoise, vec2(at.x / 4.0, h.w), 0.0).b - 0.5;
  float y = mod(at.y, 6.4) - (0.3 + 0.4 * h.y) * 6.4 - 1.1 * bend - 0.11 * jag - 0.25 * (h.z - 0.5) * at.x;
  float reach = h.w < 0.4 ? 1.0 : smoothstep(-0.3, 0.1, at.x * (h.w < 0.7 ? 1.0 : -1.0));
  float lines = stripe(y, ${f(LOOK.tar.width)} * (0.75 + 1.3 * jag) * reach, pixel.y) * step(h.x, amount);
  // along the road, beside the wheel paths
  vec4 g = random4(2.0 * blockOf(32.0) + step(0.0, at.x) + 900.0);
  float run = fract(at.y / 32.0);
  vec4 slow = textureLod(uNoise, vec2(run, g.z), 2.0);
  float x = side - mix(0.7, 3.1, g.y) - 0.6 * (slow.r - 0.5) - 0.09 * (slow.b - 0.5) - 0.01 * (fine.a - 0.5);
  float taper = smoothstep(0.03, 0.07, run - 0.35 * g.w) * smoothstep(0.97, 0.93, run + 0.3 * g.z); // to a point at both ends
  lines = max(lines, stripe(x, ${f(LOOK.tar.width)} * (0.6 + 0.9 * slow.b) * taper, pixel.x) * step(g.x, 1.4 * amount));
  // a pixel that spans several cracks cannot show one of them
  return lines * smoothstep(3.0, 1.0, pixel.y);
}

// Rectangles dug up and refilled. x = inside one, y = the tar sealing its edge.
vec2 repairs(float amount) {
  vec4 h = random4(blockOf(16.0) + 3000.0);
  if (h.x > amount) return vec2(0.0);
  vec2 halfSize = vec2(mix(0.5, 1.6, h.z), mix(0.7, 4.0, h.w * h.w));
  vec2 centre = vec2(sign(h.y - 0.5) * mix(2.4, 1.8, h.z), mix(4.5, 11.5, fract(h.y * 7.0)));
  vec2 beyond = abs(vec2(at.x, mod(at.y, 16.0)) - centre) - halfSize + 0.05 * (fine.a - 0.5);
  vec2 inside = clamp(0.5 - beyond / pixel, 0.0, 1.0);
  vec2 rim = clamp(0.5 - (beyond - 0.035) / pixel, 0.0, 1.0);
  return vec2(inside.x * inside.y, rim.x * rim.y - inside.x * inside.y);
}

// A net of fine open cracks in patches, as in old asphalt that has carried too much weight.
float crazing() {
  float where = 0.8 * smoothstep(0.5, 0.66, mid.r) * smoothstep(0.06, 0.02, pixel.y);
  if (where <= 0.0) return 0.0;
  // the cracks run halfway between the nearest two of a scatter of points, about a hand's width apart
  vec2 q = at / 0.125 + 1.2 * (fine.rg - 0.5);
  vec2 cell = floor(q);
  float nearest = 9.0;
  float second = 9.0;
  for (int k = 0; k < 9; k++) {
    vec2 c = cell + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0);
    vec4 h = random4(mod(c.y, 1024.0) * 157.0 + c.x + 500.0); // 1024 cells fill 128 m, so pieces join up
    float d = length(c + 0.15 + 0.7 * h.xy - q);
    if (d < nearest) {
      second = nearest;
      nearest = d;
    } else second = min(second, d);
  }
  // some have not opened yet, or have filled with dirt
  float open = smoothstep(0.38, 0.6, 0.6 * fine.b + 0.4 * mid.b);
  return where * open * stripe((second - nearest) * 0.125, 0.006, max(pixel.x, pixel.y));
}
#endif`;

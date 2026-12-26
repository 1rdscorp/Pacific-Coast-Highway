/**
 * From the aerial photo to the light that the land throws back. The camera was set for dark woods, so the photo shows everything too bright, and what is bright much
 * more so: scrub comes out three times as bright as it is, bare soil twice. Plants far away melt into the ground and use the same curve, in PlantMaterial.ts.
 */
import { num, vec3 } from './glsl';

export const TONE = {
  /** Brightness (linear light) = scale x photo ^ power, held back above. Measured shares of light thrown back: scrub 0.06, straw 0.12 to 0.2, bare soil 0.2, pale rock 0.3. */
  scale: 0.81, power: 1.45, holdBack: 1.1,
  /** The photo has shadows of its own. What is darker than the limit is lifted towards this colour, because our sun makes the shadows. */
  shadowLimit: 0.075, shadowFill: [0.022, 0.0205, 0.013],
  /** On land, blue only means shadow: it is never more than this share of red or green. */
  blue: 0.82,
  /** Leaves on the photo are greener than to the eye: they keep this share of their colour where green is stronger than red by so much, compared with the brightness. */
  leaves: 0.68, green: 0.2,
} as const;

const { scale, power, holdBack, shadowLimit, shadowFill, blue, leaves, green } = TONE;

export const LAND_TONE_GLSL = /* glsl */ `
#ifndef LAND_TONE
#define LAND_TONE
vec3 landTone(vec3 c) {
  c.b = min(c.b, ${num(blue)} * max(c.r, c.g));
  float light = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  c = mix(c, vec3(light), ${num(1 - leaves)} * smoothstep(0.0, ${num(green)}, (c.g - c.r) / light));
  float real = ${num(scale)} * pow(light, ${num(power)});
  float dark = max(0.0, 1.0 - light / ${num(shadowLimit)});
  return c * (real / (light * (1.0 + ${num(holdBack)} * real))) + ${vec3(shadowFill)} * dark * dark;
}
#endif`;

/**
 * What throws the light of a lamp back to where it came from. At night in one's own headlights that decides how bright things are: without it a road would be
 * twenty times too dark, and signs would not stand out at all. It depends on the angle between the lamp and the eye, as seen from the thing itself. So a sign
 * shines from far ahead and goes out when one gets close, and sooner for the driver of a truck, who sits high above his lamps.
 *
 * Each law is here twice: for scripts and tests, and as GLSL for lampPatch.ts. The angle comes as the square of its sine.
 */

/** Sheeting on signs of ASTM type XI, as California wants it: candela per lux and square metre of new white sheet. */
const SHEET = { most: 622, narrow: 5341, shape: 1.025, always: 5 };
/** It does so for lamps right in front of it, and hardly any more for those at the side: the cosine of that angle to this power. */
const SHEET_FACING = 6.7;
/** Glass beads in paint: the angle at which 37% are left, as a sine. */
const BEADS = 0.0645;
/** Share of light that water mirrors when it comes from straight above. */
const WATER = 0.02;
/** From this roughness on grains begin to stand up out of a surface, and from the second on they cover all of it. */
const GRAINS = [0.5, 0.85] as const;

/** Candela per lux and square metre of a white sign that has not aged, for a lamp in front of it. */
export const sheeting = (sine2: number): number => SHEET.most * Math.exp(-((sine2 * SHEET.narrow) ** SHEET.shape)) + SHEET.always;

/** Share of the light of beads that is left at this angle. */
export const beads = (sine2: number): number => Math.exp(-Math.sqrt(sine2) / BEADS);

/**
 * Light on ground made of rough grains, such as asphalt, gravel and dry grass, after Oren and Nayar in the short form of Fujii: 1 is a white surface in full
 * light. `nl` and `nv` are the cosines of the angles between its normal and the lamp and the eye, `lv` that between lamp and eye. `grain` is 0 for a smooth
 * matte surface.
 */
export function roughGround(nl: number, nv: number, lv: number, grain: number): number {
  const s = lv - nl * nv;
  return (nl * (1 + grain * (s > 0 ? s / Math.max(nl, nv, 1e-4) : s))) / (1 + 0.2878 * grain);
}

/**
 * Share of light that gets through the surface of still water, by the cosine of the angle between its way and the one straight up (C. Schlick, 1994). The rest is mirrored: further down the road nearly
 * all of the light of headlights goes on, away from whoever sits behind them. And what lies under the water throws its light back through the same surface.
 */
export const throughWater = (facing: number): number => (1 - WATER) * (1 - Math.min(1, Math.max(0, 1 - facing)) ** 5);

export const THROW_BACK_GLSL = /* glsl */ `
/** The square of the sine of the angle between two ways that are one unit long, and 1 if they lead away from each other. */
float sine2(vec3 a, vec3 b) { vec3 c = cross(a, b); return dot(a, b) > 0.0 ? dot(c, c) : 1.0; }
float sheeting(float sine2) { return ${SHEET.most.toFixed(1)} * exp(-pow(sine2 * ${SHEET.narrow.toFixed(1)}, ${SHEET.shape.toFixed(3)})) + ${SHEET.always.toFixed(1)}; }
float beads(float sine2) { return exp(-sqrt(sine2) * ${(1 / BEADS).toFixed(3)}); }
float roughGround(float nl, float nv, float lv, float grain) {
  float s = lv - nl * nv;
  return nl * (1.0 + grain * (s > 0.0 ? s / max(max(nl, nv), 1e-4) : s)) / (1.0 + 0.2878 * grain);
}
float grainsOf(float rough) { return smoothstep(${GRAINS[0].toFixed(2)}, ${GRAINS[1].toFixed(2)}, rough); }
float throughWater(float facing) {
  float slant = clamp(1.0 - facing, 0.0, 1.0);
  return ${(1 - WATER).toFixed(2)} * (1.0 - slant * slant * slant * slant * slant);
}
float sheetFacing(float nl) { return pow(max(nl, 0.0), ${SHEET_FACING.toFixed(1)}); }
`;

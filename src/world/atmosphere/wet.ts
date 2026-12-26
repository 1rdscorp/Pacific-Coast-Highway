/**
 * What rain does to the look of things. Everything made of three.js's standard material gets wet by itself: wetPatch.ts. A material that wants to do it in its
 * own way includes WET_GLSL and calls `wetten`. All of them share the same numbers (render/sharedNumbers.ts), which World.ts sets once per frame.
 */
import type { Conditions } from '../../conditions/Conditions';
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';

/** How rough a film of water is that rain falls on. */
const FILM = 0.07;
/** Up to here things are only damp, as in fog: no drop stands on them. */
const DAMP = 0.2;
/** Light that gets into wet pores goes astray in there: what soaks up water keeps this share of its brightness. */
const SOAKED = 0.45;

/** How wet everything is that lies in the open, how full the hollows are, how hard it rains (all 0 to 1), and the time in seconds for drops and rings. */
export const { wetNow } = sharedNumbers;

export function setWet({ wet, puddles, raining }: Pick<Conditions, 'wet' | 'puddles' | 'raining'>, seconds: number): void {
  wetNow.set([wet, puddles, raining, seconds % 1000]);
}

export const WETTEN_GLSL = /* glsl */ `
#ifndef WETTEN
#define WETTEN
${SHARED_GLSL}
/** \`wet\`: 0 dry, 1 a film of water. \`porous\`: 0 for metal, paint and glass, 1 for old asphalt, soil and rock that soak it up and get dark. */
void wetten(inout vec3 colour, inout float rough, float porous, float wet) {
  colour *= mix(1.0, ${SOAKED.toFixed(2)}, porous * min(1.0, 1.6 * wet));
  rough = mix(rough, ${FILM.toFixed(2)}, wet * wet);
}
/** Share of all its drops that something smooth in the open bears. It has none while it is only damp, as in fog. */
float dropsNow() { return clamp((wetNow.x - ${DAMP.toFixed(2)}) / ${(1 - DAMP).toFixed(2)}, 0.0, 1.0); }
#endif`;

/** For whatever stays dry, or gets wet in its own way: wetPatch.ts leaves it alone. */
export const NO_RAIN = /* glsl */ `
#ifndef NO_RAIN
#define NO_RAIN
#endif`;
export const WET_GLSL = NO_RAIN + WETTEN_GLSL;

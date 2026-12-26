/**
 * Rain on the road (GLSL). First the pores fill and the surface gets dark, in patches. Then a film of water closes over the stones and begins to shine. Then the
 * hollows fill, exactly where the tyres feel it: map/puddles.ts. When the rain is over all that goes back again, the wheel tracks first and the hollows last.
 *
 * The road itself (roadShader.ts) and what is mirrored in it (WetMirror.ts) are painted one after the other, and both ask here.
 */
import { PHYSICS } from '../../config/physics';
import { PUDDLE_GLSL } from '../../map/puddles';
import { WET_GLSL } from '../atmosphere/wet';
import { f } from './glsl';
import { LOOK } from './roadLook';

const { rain } = LOOK;

/** From afar the noise that says where puddles are would be averaged until none is left. So its finer copies are used: those for pixels of this share of their size. */
const SHARPER = 0.31;
const lookup = 'texture(noise, puddlePlace(d, s))';
const puddles = PUDDLE_GLSL.replace(lookup, 'lowSpots(noise, d, s)');
if (puddles === PUDDLE_GLSL) throw new Error('puddles.ts looks its noise up in another way; waterShader.ts needs a look');

export const WATER_GLSL = /* glsl */ `
${WET_GLSL}
vec2 puddlePlace(float d, float s);
// Works inside of branches, too: the way to the next pixel is that of 'at'.
vec4 lowSpots(sampler2D noise, float d, float s) {
  vec2 none = puddlePlace(0.0, 0.0);
  return textureGrad(noise, puddlePlace(d, s), (puddlePlace(stepX.x, stepX.y) - none) * ${f(SHARPER)}, (puddlePlace(stepY.x, stepY.y) - none) * ${f(SHARPER)});
}
${puddles}

// damp: how full the pores are; film: share of the surface with water over the stones; pool: the same for water that stands; depth in millimetres
struct Water { float damp; float film; float pool; float depth; };

// 'high' is the height of the stones, 'inside' how many metres it is to the edge of the asphalt, below 0 beyond it.
Water waterHere(vec2 worn, float high, float inside, float deck) {
  Water w = Water(0.0, 0.0, 0.0, 0.0);
  float wet = wetNow.x;
  if (wet + wetNow.y <= 0.0) return w;
  // 1 where it dries first
  float dries = clamp(0.42 + 0.95 * (mid.g - 0.5) + 0.4 * (fine.g - 0.5) + 0.34 * worn.x - 0.4 * (1.0 - smoothstep(0.0, 0.9, inside)), 0.03, 0.97);
  w.damp = smoothstep(0.0, 0.2, 1.2 * wet - dries);
  w.film = smoothstep(0.0, 0.4, 1.45 * wet - 0.5 - 0.5 * dries);
  if (wetNow.y > 0.0) {
    float level = puddleLevel(uNoise, at.x, route, vRoad.z, vRoad.w, vHard, vSoft, deck, wetNow.y);
    float loose = 1.0 - smoothstep(-0.5, 0.0, inside);
    w.depth = clamp(level, 0.0, mix(${f(PHYSICS.water.puddles.deepest)}, ${f(4 * PHYSICS.water.puddles.deepest)}, loose));
    w.damp = max(w.damp, smoothstep(${f(-rain.seeps)}, 0.0, level)); // puddles outlive the damp road, and stand in a dark rim then
    // at the rim single stones look out
    w.pool = smoothstep(-0.5, 1.5, level - ${f(rain.stones)} * (high - 0.5) * (1.0 + loose));
  }
  return w;
}

// Share of the surface that mirrors like water. Between loose stones a film runs away.
float waterShare(Water w, float paved) { return max(w.film * paved, w.pool); }
// How rough the water is: on a film the stones still show, more here and less there, and drops ruffle what stands.
float waterRough(Water w, vec2 worn, float streak) {
  float film = ${f(rain.film)} - ${f(rain.smoother)} * worn.x + 0.05 * (mid.a - 0.5) + 0.1 * streak;
  return mix(film, ${f(rain.pool)} + ${f(rain.ruffled)} * wetNow.z, w.pool);
}

// Share of the light from a direction that comes back, for all of what a rough surface mirrors together (B. Karis 2013, "Physically Based Shading on Mobile").
float mirrorShare(float rough, float facing) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * facing)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return 0.02 * ab.x + ab.y;
}

// Up to this share the mirror pass takes over what the road mirrors. 0 where that has ended.
float mirrorReach(float away) { return 1.0 - smoothstep(${f(0.7 * rain.mirrors)}, ${f(rain.mirrors)}, away); }`;

/**
 * Gets everything wet that is made of three.js's standard material and lies in the open: rails, bridges, signs, posts, houses, plants and the outside of
 * vehicles. It is added once to the shader code of three.js, before anything is compiled, behind a comparison that is false while everything is dry.
 *
 * Water stays on what faces the sky, runs down walls, and does not get under a ledge. Rough things soak it up and turn dark, as concrete and wood do; metal and
 * paint only get a film that shines. Whoever has wet looks of its own, or is under a roof, includes WET_GLSL or NO_RAIN of wet.ts.
 */
import * as THREE from 'three';
import { WETTEN_GLSL } from './wet';

/** How far up a surface has to face to get any water, and all of it: 1 is level, 0 a wall, -1 a ceiling. */
const OPEN = [-0.6, 0.45] as const;
/**
 * From this roughness on things soak up water, up to the second one, and the share of the darkness of soaked soil that they get then. Their grains still stand
 * out of the film, so they never get smoother than the last number.
 */
const POROUS = { from: 0.55, to: 0.95, most: 0.72, grains: 0.42 };

const PARS = /* glsl */ `
#ifdef STANDARD
${WETTEN_GLSL}
#endif
`;
const CODE = /* glsl */ `
#if defined( STANDARD ) && ! defined( NO_RAIN )
if (wetNow.x > 0.0) {
  float open = smoothstep(${OPEN[0].toFixed(2)}, ${OPEN[1].toFixed(2)}, dot(viewMatrix[1].xyz, nonPerturbedNormal)); // the column that turns view axes back into up
  float porous = smoothstep(${POROUS.from.toFixed(2)}, ${POROUS.to.toFixed(2)}, roughnessFactor) * (1.0 - metalnessFactor);
  wetten(diffuseColor.rgb, roughnessFactor, ${POROUS.most.toFixed(2)} * porous, wetNow.x * open);
  roughnessFactor = max(roughnessFactor, ${POROUS.grains.toFixed(2)} * porous);
}
#endif
`;

const chunks = THREE.ShaderChunk as Record<string, string>;
function put(chunk: string, at: string, code: string): void {
  const before = chunks[chunk]!;
  chunks[chunk] = before.replace(at, () => `${code}${at}`);
  if (chunks[chunk] === before) throw new Error(`three.js r${THREE.REVISION} changed its chunk ${chunk}; wetPatch.ts needs a look`);
}
put('lights_pars_begin', 'uniform bool receiveShadow;', PARS);
put('lights_physical_fragment', 'PhysicalMaterial material;', CODE);

/**
 * Light on everything inside a cabin: whatever has a material called `interior` or `interior_something`.
 *
 * The game lights every surface as if it stood in the open. In a cabin, daylight comes only through the windows. How much of it reaches a
 * surface was worked out when the model was made (tools/models/shared/bake.mjs) and is the fourth number of its vertex colours. A
 * model of your own without that number gets the same share everywhere. The sun shines only on what it reaches through a window: a small
 * shadow picture of the vehicle itself tells where that is (render/CabinSun.ts).
 *
 * All that is for an eye close by. From further away, behind dark glass, nobody can tell, and the cabin is lit like everything else.
 */
import * as THREE from 'three';

const INSIDE = /^interior(_|$)/;
/** Share of the daylight that reaches a surface of which the model says nothing. */
const USUAL_SHARE = 0.25;
/** What the glass of the windows lets through. */
const THROUGH_GLASS = 0.8;
/**
 * Whoever sits inside gets used to the dark. So the light in the shade counts for so much more, there is always a little of it, and the sun is a little
 * brighter too. From beside the vehicle the cabin looks darker.
 */
const SEEN_FROM = { inside: { gain: 4.5, least: 0.8, sun: 1.25 }, outside: { gain: 1.8, least: 0.15, sun: 1 } };
/** In there light comes from all sides and bounces about, so this share of it has no colour of its own any more, not even the sky's blue. */
const MIXED = 0.85;
/** What looks white in the finished picture (WHITE_BALANCE in render/FinalPass.ts). */
const WHITE = [1.05, 1, 0.94];
/** The nine looks at the shadow picture that soften an edge are this far apart, as a share of its width. */
const SOFT = 1.15 / 1024;

/** One of the numbers above for the shader. */
const seen = (what: keyof typeof SEEN_FROM.inside): string => `mix(${SEEN_FROM.outside[what].toFixed(2)}, ${SEEN_FROM.inside[what].toFixed(2)}, cabinInside)`;

/** Set by render/CabinSun.ts for all such materials together. */
export const cabinUniforms = {
  /** From a place in the scene to one on the picture: across, up and depth, each from 0 to 1. */
  cabinView: { value: new THREE.Matrix4() },
  cabinPicture: { value: null as THREE.Texture | null },
  /** 1 while there is such a picture, 0 while the camera is further away. */
  cabinSeen: { value: 0 },
  /** 1 while the camera is inside. */
  cabinInside: { value: 0 },
  /**
   * Towards the sun, metres. The coarse shadows of the world (SunShadows) are looked up that far away, outside the vehicle. So they still tell
   * whether a hill or a tree stands in the way of the sun, but the roof is left to the finer picture. And they are looked up as if that place were
   * so many metres ahead of the camera, in a picture that is large enough to have it.
   */
  cabinAway: { value: new THREE.Vector4() },
  /** Places are moved off their surface by so much, or it would shade itself. Metres. */
  cabinLift: { value: 0 },
};

const VERTEX_HEAD = /* glsl */ `
uniform mat4 cabinView;
uniform vec4 cabinAway;
uniform float cabinLift;
varying vec3 vCabin;
`;
const VERTEX = /* glsl */ `
vec3 cabinFacing = normalize(mat3(modelMatrix) * objectNormal);
vCabin = (cabinView * (modelMatrix * vec4(transformed, 1.0) + vec4(cabinFacing * (cabinLift * sign(dot(cabinFacing, cabinAway.xyz))), 0.0))).xyz;
#if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
  vSunShadowWorldPosition.xyz += cabinAway.xyz;
  vSunShadowWorldPosition.w = max(vSunShadowWorldPosition.w, cabinAway.w);
#endif
`;
const FRAGMENT_HEAD = /* glsl */ `
uniform highp sampler2DShadow cabinPicture;
uniform float cabinSeen, cabinInside;
varying vec3 vCabin;
vec3 mixed(vec3 light) {
  return mix(light, dot(light, vec3(0.2126, 0.7152, 0.0722)) * vec3(${WHITE.map((v) => v.toFixed(2)).join(', ')}), ${MIXED.toFixed(2)});
}
/** How much of the sun gets in here. */
float cabinSun() {
  if (cabinSeen < 0.5) return 1.0;
  float open = 0.0;
  for (int k = 0; k < 9; k++) open += texture(cabinPicture, vCabin + vec3(vec2(k % 3 - 1, k / 3 - 1) * ${SOFT.toFixed(6)}, 0.0));
  return open / 9.0 * ${THROUGH_GLASS.toFixed(2)} * ${seen('sun')};
}
`;
const DAYLIGHT = /* glsl */ `
if (cabinSeen > 0.5) {
  #ifdef USE_COLOR_ALPHA
    float share = vColor.a;
  #else
    float share = ${USUAL_SHARE.toFixed(2)};
  #endif
  share *= ${THROUGH_GLASS.toFixed(2)} * ${seen('gain')};
  irradiance = mixed(irradiance) * (share + ${seen('least')});
  radiance = mixed(radiance) * share;
}
#include <lights_fragment_end>
`;
const SUN_INFO = 'getSunLightInfo( sunLight, directLight );';

const patch: THREE.Material['onBeforeCompile'] = (shader) => {
  Object.assign(shader.uniforms, cabinUniforms);
  shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>\n${VERTEX}`);
  const lights = THREE.ShaderChunk.lights_fragment_begin;
  if (!lights.includes(SUN_INFO)) throw new Error(`three.js r${THREE.REVISION} changed how the sun is added up; cabinLight.ts needs a look`);
  shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader
    .replace('#include <lights_fragment_begin>', lights.replace(SUN_INFO, `${SUN_INFO}\ndirectLight.color *= cabinSun();`))
    .replace('#include <lights_fragment_end>', DAYLIGHT);
};

/** Tells whether a material belongs to the cabin. */
export const isInside = (material: THREE.Material): boolean => INSIDE.test(material.name);

/** Gives a material of the cabin the light of a cabin. Once is enough: vehicles of one kind share their materials. */
export function lightCabin(material: THREE.Material): void {
  if (material.onBeforeCompile === patch) return;
  material.onBeforeCompile = patch;
  material.needsUpdate = true;
}

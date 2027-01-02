/**
 * Light on everything inside a cabin: whatever has a material called `interior` or `interior_something`.
 *
 * The game lights every surface as if it stood in the open. In a cabin, daylight comes only through the windows. How much of it reaches a
 * surface was worked out when the model was made (tools/models/shared/bake.mjs) and is the fourth number of its vertex colours. A
 * model of your own without that number gets the same share everywhere. The sun shines only on what it reaches through a window: a small
 * shadow picture of the vehicle itself tells where that is (render/CabinSun.ts).
 *
 * That picture is for an eye close by. From further away the shadows of the world will do. A cabin without that number is lit like everything else then.
 *
 * A cabin that is open to the sky is lit as the outside is: only the shares count there, because a footwell is dark without a roof too. And rain falls into it.
 */
import * as THREE from 'three';
import { shadowLook } from '../render/shadowLook';
import { WET_GLSL } from '../world/atmosphere/wet';

const INSIDE = /^interior(_|$)/;
/** Share of the daylight that reaches a surface of which the model says nothing. */
const USUAL_SHARE = 0.25;
/** What the glass of the windows lets through. `open`, here and below: in a cabin that is open to the sky. */
const THROUGH_GLASS = { closed: 0.8, open: 1 };
/**
 * On Low the world has no shadows. From further away the sun is spread evenly there: a place gets so many times its share of the daylight. With this
 * number the inside is as bright on average as it is close by, seen from all around and for all headings.
 */
const SPREAD = { closed: 0.55, open: 1 };
/**
 * Whoever sits inside gets used to the dark. So the light in the shade counts for so much more, there is always a little of it, and the sun is a little
 * brighter too. From beside the vehicle the cabin looks darker.
 */
const SEEN_FROM = { inside: { gain: 4.5, least: 0.8, sun: 1.25 }, outside: { gain: 1.8, least: 0.15, sun: 1 } };
/** In the open nobody has to get used to anything. What little there is where no light falls comes from seats and doors, on which it does. */
const OPEN = { gain: 1, least: 0.06, sun: 1 };
/** At night eyes find their way in the dark of the cabin too, although it gets so little light: it counts for so much more then. */
const NIGHT = { closed: 2.2, open: 1 };
/** In there light comes from all sides and bounces about, so this share of it has no colour of its own any more, not even the sky's blue. */
const MIXED = { closed: 0.85, open: 0 };
/**
 * Rain gets to what has more than the first of these shares of the daylight, and wets it fully from the second one on. Seats, mats and plastic soak up so much of it, and never shine more than so:
 * a soaked seat is half as bright as a dry one, and its edges shine.
 */
const RAIN = { from: 0.3, to: 0.65, porous: 0.85, grains: 0.2 };
/** What looks white in the finished picture (WHITE_BALANCE in render/film.ts). */
const WHITE = [1.05, 1, 0.94];

/** One of the numbers above for the shader. */
const either = ({ closed, open }: { closed: number; open: number }): string => `mix(${closed.toFixed(2)}, ${open.toFixed(2)}, cabinOpen)`;
const seen = (what: keyof typeof OPEN): string => (
  `mix(mix(${SEEN_FROM.outside[what].toFixed(2)}, ${SEEN_FROM.inside[what].toFixed(2)}, cabinInside), ${OPEN[what].toFixed(2)}, cabinOpen)`);

/** Set by render/CabinSun.ts for all such materials together. */
export const cabinUniforms = {
  /** From a place in the scene to one on the picture: across, up and depth, each from 0 to 1. */
  cabinView: { value: new THREE.Matrix4() },
  cabinPicture: { value: null as THREE.Texture | null },
  /** How much that picture counts: 1 close by, 0 while the camera is further away and there is none. */
  cabinSeen: { value: 0 },
  /** 1 while the camera is inside. */
  cabinInside: { value: 0 },
  /** 1 for a cabin that is open to the sky. */
  cabinOpen: { value: 0 },
  /** 0 by day, and 1 when eyes have got used to the night. */
  cabinDark: { value: 0 },
  /**
   * Towards the sun, metres. The coarse shadows of the world (SunShadows) are looked up that far away, outside the vehicle. So they still tell
   * whether a hill or a tree stands in the way of the sun, but the roof is left to the finer picture. And they are looked up as if that place were
   * so many metres ahead of the camera, in a picture that is large enough to have it.
   */
  cabinAway: { value: new THREE.Vector4() },
  /** Places are moved off their surface by so much, or it would shade itself. Metres. */
  cabinLift: { value: 0 },
  /** The dials and the map screen: where they are in the scene, and their light at one metre. And which way they face. Set by Cockpit.ts. */
  dashGlow: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  dashFaces: { value: new THREE.Vector3(0, 0, -1) },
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
${WET_GLSL}
uniform highp sampler2DShadow cabinPicture;
uniform float cabinSeen, cabinInside, cabinOpen, cabinDark;
uniform vec4 dashGlow[2];
uniform vec3 dashFaces;
varying vec3 vCabin;
vec3 mixed(vec3 light) {
  return mix(light, dot(light, vec3(0.2126, 0.7152, 0.0722)) * vec3(${WHITE.map((v) => v.toFixed(2)).join(', ')}), ${either(MIXED)});
}
/** What counts of the light of the sky where this share of it arrives, and so much of it for whoever looks at the surface there. */
float daylight(float share) {
  return share * ${either(THROUGH_GLASS)} * ${seen('gain')};
}
vec3 litBy(vec3 sky, float light) {
  return mixed(sky) * ((light + ${seen('least')}) * mix(1.0, ${either(NIGHT)}, cabinDark));
}
/** Light of the instruments at a place in the scene. They are not small, and the light bounces about, so it also gets a little round corners. */
vec3 instruments(vec3 place, vec3 normal) {
  float sum = 0.0;
  for (int k = 0; k < 2; k++) {
    if (dashGlow[k].w <= 0.0) continue;
    vec3 to = dashGlow[k].xyz - place;
    float far2 = max(dot(to, to), 1e-6);
    to *= inversesqrt(far2);
    sum += dashGlow[k].w * max(0.0, 0.3 - dot(to, dashFaces)) * max(0.0, 0.25 + 0.75 * dot(to, normal)) / (far2 + 0.03);
  }
  return sum * vec3(0.86, 1.0, 1.06);
}
/**
 * How much of the sun gets in at a place that a share of the daylight reaches. Near by the shadow picture tells: the average over a square of 5 x 5 of its
 * pixels around this place. The square slides along between the pixels, and so do the edges of light and shade. Each look takes the average of two or
 * four pixels by itself, so nine are enough.
 */
float cabinSun(float share) {
  #if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
    float sun = 1.0; // from further away the shadows of the world tell where it shines
  #else
    float sun = share * ${either(SPREAD)};
  #endif
  if (cabinSeen > 0.0) {
    vec2 size = vec2(textureSize(cabinPicture, 0));
    vec2 at = vCabin.xy * size - 0.5;
    vec2 past = fract(at); // so far past the middle of the pixel to the left and below
    vec2 weight[3] = vec2[3](2.0 - past, vec2(2.0), 1.0 + past);
    vec2 place[3] = vec2[3](1.0 / weight[0] - 2.0, vec2(0.5), past / weight[2] + 2.0);
    float open = 0.0;
    for (int i = 0; i < 3; i++) {
      for (int j = 0; j < 3; j++) {
        vec2 look = (at - past + vec2(place[i].x, place[j].y) + 0.5) / size;
        open += weight[i].x * weight[j].y * ${shadowLook('cabinPicture', 'vec3(look, vCabin.z)')};
      }
    }
    sun = mix(sun, open / 25.0 * ${seen('sun')}, cabinSeen);
  }
  return sun * ${either(THROUGH_GLASS)};
}
`;
const SOAKS = /* glsl */ `
if (cabinOpen * wetNow.x > 0.0) {
  #ifdef USE_COLOR_ALPHA
    float reached = smoothstep(${RAIN.from.toFixed(2)}, ${RAIN.to.toFixed(2)}, vColor.a);
  #else
    float reached = 1.0;
  #endif
  wetten(diffuseColor.rgb, roughnessFactor, ${RAIN.porous.toFixed(2)}, wetNow.x * reached);
  roughnessFactor = max(roughnessFactor, ${RAIN.grains.toFixed(2)});
}
#include <lights_physical_fragment>
`;
const SHARE = /* glsl */ `
#ifdef USE_COLOR_ALPHA
  float share = vColor.a;
  bool indoors = true;
#else
  float share = ${USUAL_SHARE.toFixed(2)};
  bool indoors = cabinSeen > 0.5;
#endif
if (indoors) lampShare = share * ${either(THROUGH_GLASS)}; // of the headlights of others
`;
const DAYLIGHT = /* glsl */ `
if (indoors) {
  float light = daylight(share);
  irradiance = litBy(irradiance, light);
  radiance = mixed(radiance) * light;
  mat3 toScene = mat3(viewMatrix);
  irradiance += instruments((geometryPosition - viewMatrix[3].xyz) * toScene, geometryNormal * toScene);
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
    .replace('#include <lights_physical_fragment>', SOAKS)
    .replace('#include <lights_fragment_begin>', SHARE + lights.replace(SUN_INFO, `${SUN_INFO}\nif (indoors) directLight.color *= cabinSun(share);`))
    .replace('#include <lights_fragment_end>', DAYLIGHT);
};

/** Tells whether a shape has its shares of the daylight. */
export const knowsDaylight = (shape: THREE.BufferGeometry): boolean => shape.getAttribute('color')?.itemSize === 4;

/** Tells whether a material belongs to the cabin. */
export const isInside = (material: THREE.Material): boolean => INSIDE.test(material.name);

/** Gives a material of the cabin the light of a cabin. Once is enough: vehicles of one kind share their materials. */
export function lightCabin(material: THREE.Material): void {
  if (material.onBeforeCompile === patch) return;
  material.onBeforeCompile = patch;
  material.needsUpdate = true;
}

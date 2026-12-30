/**
 * What dust and smoke look like (GLSL). Each puff is one soft picture that always faces the camera. The graphics card
 * works out by itself where a puff has drifted to since it was thrown up, so the script only deals with new ones.
 *
 * Puffs get the light of the place where they are: sky, lamps, and sun if no hill or tree is in the way. Fine dust throws much
 * of the light forwards, so a cloud lights up when you look towards the sun or into headlights. All puffs of a cloud have nearly the
 * same colour, so it does not matter in which order they are painted and nothing has to be sorted.
 */
import * as THREE from 'three';
import { shadowLook } from '../render/shadowLook';
import type { VehicleBody } from '../vehicles/Vehicle';
import { hazeUniforms, HAZE_GLSL } from '../world/atmosphere/haze';
import { SHADE_GLSL, shadeUniforms } from '../world/atmosphere/ShadeMap';
import { SLICES } from '../world/atmosphere/SunShadows';
import type { WorldContext } from '../world/context';
import { LAMP_GLSL, lampUniforms } from '../world/light/lampShader';
import { makePuffs } from './puffTexture';

/** Light sea breeze that carries the dust inland, metres per second to the east and south. */
const BREEZE = { east: 1.7, south: 0.3 };
/** The air takes away the speed a puff was thrown up with over about this many seconds. */
const BRAKE = 0.45;
/** Seconds in which a new puff appears. */
const APPEARS = 0.07;
/** Share of its picture that has worn away in the end, thinnest parts first. */
const WEAR = 0.3;
/** Puffs fade between these distances from the camera, metres. Close up they would cover the whole picture, which is slow. */
const NEAR = [1.3, 3.4] as const;
/**
 * Share of the sunlight that a cloud throws in all directions, as a white card does, and share it throws mostly forwards.
 * The glow close to the sun is cut off at `most`.
 */
const SCATTER = { evenly: 0.66, forwards: 0.4, most: 0.7 };
/** Share of the light of the sky that it throws back. A white card on the ground: 1 / pi = 0.32. */
const SKY = 0.28;
/**
 * Most light of lamps that a puff gets, units of the game. Right behind a brake lamp it is lit a hundred times as well as the road in the headlights, and
 * would look like fire.
 */
const LAMPS = 2;
/** How much brighter the side towards the sun is than the middle. */
const ROUND = 0.35;
/** Puffs are soft where they meet the ground and the bodywork, over this share of their width. */
const SOFT = { ground: 0.25, vehicle: 0.3 };
/** Most rigid parts of a vehicle, a tractor and its trailer, and most boxes that all of them are made of. */
const MOST_BODIES = 2;
const MOST_BOXES = 20;

/** For every shader of puffs: how far a place is from the bodywork, and what light a puff gets there. */
export const PUFF_GLSL = /* glsl */ `
${HAZE_GLSL}
${SHADE_GLSL}
${LAMP_GLSL}
uniform vec3 sun, sunlight, skylight;
uniform mat4 intoBody[${MOST_BODIES}]; // from local coordinates into the frame of each part of the vehicle
uniform int boxes;            // what these are made of: how many boxes, their middles and which part they belong to, half their sizes
uniform vec4 middles[${MOST_BOXES}];
uniform vec3 halves[${MOST_BOXES}];

#ifdef USE_SHADOWMAP
uniform sampler2DShadow sunShadowMap[1];
uniform mat4 sunShadowMatrix[${SLICES}];
uniform vec4 sunShadowCascade[${SLICES}];
/** Share of the sun that gets to a place. ahead = metres in front of the camera. */
float sunAt(vec3 p, float ahead) {
  for (int k = 0; k < ${SLICES}; k++) {
    if (ahead < sunShadowCascade[k].y) return ${shadowLook('sunShadowMap[0]', '(sunShadowMatrix[k] * vec4(p, 1.0)).xyz')};
  }
  return 1.0;
}
#endif

/** Metres from the outside of the vehicle, negative inside. */
float besideVehicle(vec3 p) {
  float nearest = 1000.0;
  for (int k = 0; k < ${MOST_BOXES}; k++) {
    if (k >= boxes) break;
    vec3 past = abs((intoBody[int(middles[k].w)] * vec4(p, 1.0)).xyz - middles[k].xyz) - halves[k];
    nearest = min(nearest, length(max(past, 0.0)) + min(max(past.x, max(past.y, past.z)), 0.0));
  }
  return nearest;
}

/** The light of a puff at one of its corners, seen through the haze: in the shade, and what the sun adds. \`right\` and \`up\` are those of the picture. */
void puffLight(vec3 middle, vec3 corner, vec3 right, vec3 up, float width, vec3 colour, out vec3 shady, out vec3 sunny) {
  vec3 ray = middle - cameraPosition;
  float away = length(ray);
  float shine = 1.0;
  #ifdef USE_SHADOWMAP
    // four places in this part of the puff, so that it does not light up all at once when it leaves the shade
    float ahead = -(viewMatrix * vec4(middle, 1.0)).z;
    vec3 lift = 0.3 * width * up;
    vec3 aside = 0.3 * width * right;
    shine = 0.25 * (sunAt(middle + 0.35 * corner, ahead) + sunAt(middle + 0.7 * corner, ahead)
      + sunAt(middle + 0.35 * corner + lift, ahead) + sunAt(middle + 0.35 * corner - aside, ahead));
  #endif
  shine *= sunReaches(middle);
  float glow = min(hazePhase(dot(ray, sun) / away), ${SCATTER.most.toFixed(2)});
  vec3 toLamp;
  vec3 lamps = lampLight(middle + corner, toLamp);
  lamps *= lampSoft(max(lamps.r, lamps.g), ${LAMPS.toFixed(1)});
  float lampwards = min(hazePhase(dot(ray, toLamp) / away), ${SCATTER.most.toFixed(2)});
  vec3 dark = colour * (skylight * ${SKY.toFixed(2)} + lamps * (${(SCATTER.evenly / Math.PI).toFixed(4)} + ${SCATTER.forwards.toFixed(2)} * lampwards));
  vec3 direct = sunlight * shine * (${(SCATTER.evenly / Math.PI).toFixed(4)} + ${SCATTER.forwards.toFixed(2)} * glow);
  shady = throughHaze(dark, ray);
  sunny = throughHaze(dark + colour * direct, ray) - shady;
}
`;

const vertexShader = /* glsl */ `
${PUFF_GLSL}
attribute vec4 aBirth;  // where it came up, local metres, and when
attribute vec4 aPush;   // the speed it was thrown up with, and how many seconds it lasts
attribute vec4 aLook;   // width at first and at last, opacity, turn in radians
attribute vec4 aColour; // share of light it throws back; which of the four pictures
attribute vec4 aGround; // rise of the ground to the east and south, height above it at first, speed at which it keeps rising
uniform float time;
varying vec2 vPlace;    // in the picture
varying vec4 vPuff;     // opacity, share worn away, height above the ground, distance from the vehicle (1 = all there)
varying vec3 vShady;    // colour in the shade, and what the sun adds
varying vec3 vSunny;
varying vec2 vToSun;    // the way to the sun as seen in the picture

void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  float age = time - aBirth.w;
  float share = age / max(aPush.w, 1e-3); // 0 where no puff has been so far
  if (share >= 1.0 || age < 0.0) return;

  // thrown up, then carried along the slope of the ground by the breeze
  float pushed = ${BRAKE.toFixed(2)} * (1.0 - exp(-age / ${BRAKE.toFixed(2)}));
  vec2 breeze = vec2(${BREEZE.east.toFixed(2)}, ${BREEZE.south.toFixed(2)});
  vec3 drift = vec3(breeze.x, dot(aGround.xy, breeze) + aGround.w, breeze.y);
  vec3 middle = aBirth.xyz + aPush.xyz * pushed + drift * (age - pushed);
  float width = mix(aLook.x, aLook.y, sqrt(share));

  vec3 ray = middle - cameraPosition;
  float away = length(ray);
  float opacity = aLook.z * smoothstep(0.0, ${APPEARS.toFixed(2)}, age) * pow(1.0 - share, 1.6);
  opacity *= smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, away);
  if (opacity < 0.004) return;

  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 corner = (right * position.x + up * position.y) * width;
  vec3 at = middle + corner;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);

  vec3 off = at - aBirth.xyz;
  float height = off.y - dot(aGround.xy, off.xz) + aGround.z;
  vPuff = vec4(opacity, ${WEAR.toFixed(2)} * share, height, besideVehicle(at));
  vPuff.zw /= vec2(${SOFT.ground.toFixed(2)}, ${SOFT.vehicle.toFixed(2)}) * width;

  // each puff turns slowly, one way or the other
  float turn = aLook.w + (fract(aLook.w * 7.0) - 0.5) * 0.7 * age;
  mat2 spin = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
  vPlace = (spin * position.xy + 0.5 + vec2(mod(aColour.w, 2.0), floor(aColour.w * 0.5))) * 0.5;
  vToSun = spin * (viewMatrix * vec4(sun, 0.0)).xy;

  puffLight(middle, corner, right, up, width, aColour.rgb, vShady, vSunny);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D puffs; // see puffTexture.ts
varying vec2 vPlace;
varying vec4 vPuff;
varying vec3 vShady;
varying vec3 vSunny;
varying vec2 vToSun;

void main() {
  vec4 puff = texture2D(puffs, vPlace);
  float density = clamp((puff.a - vPuff.y) / (1.0 - vPuff.y), 0.0, 1.0);
  // neither the ground nor the bodywork may slice through a puff with a hard edge
  float opacity = vPuff.x * density * smoothstep(0.0, 1.0, vPuff.z) * smoothstep(0.0, 1.0, vPuff.w);
  float lit = 1.0 + ${ROUND.toFixed(2)} * dot(puff.rg * 2.0 - 1.0, vToSun);
  gl_FragColor = vec4((vShady + vSunny * lit) * opacity, opacity);
}`;

/** The uniforms that PUFF_GLSL wants, the pictures of puffs, and the time. */
export function puffUniforms(ctx: WorldContext): Record<string, THREE.IUniform> {
  const { sunDirection, sunlight, skylight } = ctx.atmosphere;
  const some = <T>(length: number, make: () => T): T[] => Array.from({ length }, make);
  return {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...hazeUniforms, ...shadeUniforms, ...lampUniforms,
    puffs: { value: makePuffs() }, time: { value: 0 },
    sun: { value: sunDirection }, sunlight: { value: sunlight }, skylight: { value: skylight },
    intoBody: { value: some(MOST_BODIES, () => new THREE.Matrix4()) },
    boxes: { value: 0 }, middles: { value: some(MOST_BOXES, () => new THREE.Vector4()) }, halves: { value: some(MOST_BOXES, () => new THREE.Vector3()) },
  };
}

export function makeDustMaterial(ctx: WorldContext): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'Dust', vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
    lights: true, // so that three.js hands us the shadow maps
    uniforms: puffUniforms(ctx),
  });
}

/** Tells the shader where the bodywork is. A car counts from the ground up; there is no room for dust under it. */
export function showBodies({ uniforms }: THREE.ShaderMaterial, bodies: readonly VehicleBody[]): void {
  const { intoBody, boxes, middles, halves } = uniforms as {
    intoBody: { value: THREE.Matrix4[] }; boxes: { value: number }; middles: { value: THREE.Vector4[] }; halves: { value: THREE.Vector3[] };
  };
  boxes.value = 0;
  bodies.slice(0, MOST_BODIES).forEach(({ object, parts, middle, width, length }, k) => {
    intoBody.value[k]!.compose(object.position, object.quaternion, UNSCALED).invert();
    for (const b of parts ?? [{ x: middle.x, y: 0, z: middle.z, width, height: TALL, length }]) {
      if (boxes.value >= MOST_BOXES) return;
      middles.value[boxes.value]!.set(b.x, b.y, b.z, k);
      halves.value[boxes.value++]!.set(b.width / 2, b.height / 2, b.length / 2);
    }
  });
}

const UNSCALED = new THREE.Vector3(1, 1, 1);
/** Metres. */
const TALL = 100;

/**
 * What dust and smoke look like (GLSL). Each puff is one soft picture that always faces the camera. The graphics card
 * works out by itself where a puff has drifted to since it was thrown up, so the script only deals with new ones.
 *
 * Puffs get the light of the place where they are: sky, and sun if no hill or tree is in the way. Fine dust throws much
 * of the sunlight forwards, so a cloud lights up when you look towards the sun. All puffs of a cloud have nearly the
 * same colour, so it does not matter in which order they are painted and nothing has to be sorted.
 */
import * as THREE from 'three';
import { hazeUniforms, HAZE_GLSL } from '../world/atmosphere/haze';
import { SLICES } from '../world/atmosphere/SunShadows';
import type { WorldContext } from '../world/context';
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
/** How much brighter the side towards the sun is than the middle. */
const ROUND = 0.35;
/** Puffs are soft where they meet the ground and the bodywork, over this share of their width. */
const SOFT = { ground: 0.25, vehicle: 0.3 };
/** Most rigid parts of a vehicle: a tractor and its trailer. */
export const MOST_BODIES = 2;

const vertexShader = /* glsl */ `
${HAZE_GLSL}
attribute vec4 aBirth;  // where it came up, local metres, and when
attribute vec4 aPush;   // the speed it was thrown up with, and how many seconds it lasts
attribute vec4 aLook;   // width at first and at last, opacity, turn in radians
attribute vec4 aColour; // share of light it throws back; which of the four pictures
attribute vec4 aGround; // rise of the ground to the east and south, height above it at first, speed at which it keeps rising
uniform float time;
uniform vec3 sun, sunlight, skylight;
uniform mat4 intoBody[${MOST_BODIES}]; // from local coordinates into the frame of each part of the vehicle
uniform vec4 body[${MOST_BODIES}];     // half its width and length, its middle to the left and forward; all 0 if there is none
varying vec2 vPlace;    // in the picture
varying vec4 vPuff;     // opacity, share worn away, height above the ground, distance from the vehicle (1 = all there)
varying vec3 vShady;    // colour in the shade, and what the sun adds
varying vec3 vSunny;
varying vec2 vToSun;    // the way to the sun as seen in the picture

#ifdef USE_SHADOWMAP
uniform sampler2DShadow sunShadowMap[1];
uniform mat4 sunShadowMatrix[${SLICES}];
uniform vec4 sunShadowCascade[${SLICES}];
/** Share of the sun that gets to a place. ahead = metres in front of the camera. */
float sunAt(vec3 p, float ahead) {
  for (int k = 0; k < ${SLICES}; k++) {
    if (ahead < sunShadowCascade[k].y) return textureLod(sunShadowMap[0], (sunShadowMatrix[k] * vec4(p, 1.0)).xyz, 0.0);
  }
  return 1.0;
}
#endif

/** Metres from the outline of the vehicle as seen from above, negative inside. */
float besideVehicle(vec3 p) {
  float nearest = 1000.0;
  for (int k = 0; k < ${MOST_BODIES}; k++) {
    if (body[k].y <= 0.0) continue;
    vec2 past = abs((intoBody[k] * vec4(p, 1.0)).xz - body[k].zw) - body[k].xy;
    nearest = min(nearest, length(max(past, 0.0)) + min(max(past.x, past.y), 0.0));
  }
  return nearest;
}

void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  float age = time - aBirth.w;
  float share = age / aPush.w;
  if (share >= 1.0) return;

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

  float shine = 1.0;
  #ifdef USE_SHADOWMAP
    // four places in this part of the puff, so that it does not light up all at once when it leaves the shade
    float ahead = -(viewMatrix * vec4(middle, 1.0)).z;
    vec3 lift = 0.3 * width * up;
    vec3 aside = 0.3 * width * right;
    shine = 0.25 * (sunAt(middle + 0.35 * corner, ahead) + sunAt(middle + 0.7 * corner, ahead)
      + sunAt(middle + 0.35 * corner + lift, ahead) + sunAt(middle + 0.35 * corner - aside, ahead));
  #endif
  float glow = min(hazePhase(dot(ray, sun) / away), ${SCATTER.most.toFixed(2)});
  vec3 shady = aColour.rgb * skylight * ${SKY.toFixed(2)};
  vec3 direct = sunlight * shine * (${(SCATTER.evenly / Math.PI).toFixed(4)} + ${SCATTER.forwards.toFixed(2)} * glow);
  vShady = throughHaze(shady, ray);
  vSunny = throughHaze(shady + aColour.rgb * direct, ray) - vShady;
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

export function makeDustMaterial(ctx: WorldContext): THREE.ShaderMaterial {
  const { sunDirection, sunlight, skylight } = ctx.atmosphere;
  const some = <T>(make: () => T): T[] => Array.from({ length: MOST_BODIES }, make);
  return new THREE.ShaderMaterial({
    name: 'Dust', vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
    lights: true, // so that three.js hands us the shadow maps
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...hazeUniforms,
      puffs: { value: makePuffs() }, time: { value: 0 },
      sun: { value: sunDirection }, sunlight: { value: sunlight }, skylight: { value: skylight },
      intoBody: { value: some(() => new THREE.Matrix4()) }, body: { value: some(() => new THREE.Vector4()) },
    },
  });
}

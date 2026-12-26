/**
 * What the mist behind the tyres looks like (GLSL): soft puffs that are dragged along behind the vehicle, grow, rise and drift away with the wind. They get the
 * light of dust (dustShader.ts), so mist is grey in the light of a cloudy sky, white in the headlights of whoever is behind, and red over the tail lamps.
 */
import * as THREE from 'three';
import type { WorldContext } from '../world/context';
import { PUFF_GLSL, puffUniforms } from './dustShader';

/** The air takes away the speed that it was thrown up with over so many seconds. */
const BRAKE = 0.55;
/** It rises fast at first and hangs in the air after so many seconds. */
const RISES = 1.6;
/** Seconds in which it appears. */
const APPEARS = 0.3;
/** Puffs fade between these distances from the camera, metres. */
const NEAR = [1.6, 5] as const;
/** Share of its picture that has worn away in the end. */
const WEAR = 0.3;
/** Puffs are soft where they meet the ground and the bodywork, over this share of their width. */
const SOFT = { ground: 0.3, vehicle: 0.22 };
/** Share of the light that water in the air throws back. */
export const WATER = 0.92;

const vertexShader = /* glsl */ `
${PUFF_GLSL}
attribute vec4 aBirth; // where it came up, local metres, and when
attribute vec4 aPush;  // the speed it was thrown up with, and how many seconds it lasts
attribute vec4 aLook;  // width at first and at last, opacity, a random number
attribute vec3 aKind;  // height of the road there, speed at which it rises, which of the four pictures
uniform float time;
uniform vec2 wind;     // that carries it, metres per second to the east and to the south
varying vec2 vPlace;
varying vec4 vPuff;    // opacity, share worn away, height above the ground, distance from the vehicle (1 = all there)
varying vec3 vShady;
varying vec3 vSunny;

void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  float age = time - aBirth.w;
  float share = age / max(aPush.w, 1e-3); // 0 where no puff has been so far
  if (share >= 1.0 || age < 0.0) return;
  float pushed = ${BRAKE.toFixed(2)} * (1.0 - exp(-age / ${BRAKE.toFixed(2)}));
  vec3 middle = aBirth.xyz + aPush.xyz * pushed;
  middle.xz += wind * (age - pushed);
  middle.y += aKind.y * ${RISES.toFixed(2)} * (1.0 - exp(-age / ${RISES.toFixed(2)}));
  float width = mix(aLook.x, aLook.y, 1.0 - pow(1.0 - share, 1.7));

  vec3 ray = middle - cameraPosition;
  float away = length(ray);
  float opacity = aLook.z * smoothstep(0.0, ${APPEARS.toFixed(2)}, age) * pow(1.0 - share, 1.5);
  opacity *= smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, away);
  if (opacity < 0.004) return;

  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float turn = 6.2831853 * aLook.w + (aLook.w - 0.5) * age;
  vec2 place = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * position.xy;
  vec3 corner = (right * position.x + up * position.y) * width;
  vec3 at = middle + corner;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  vPlace = (place + 0.5 + vec2(mod(aKind.z, 2.0), floor(aKind.z * 0.5))) * 0.5;
  vPuff = vec4(opacity, share * ${WEAR.toFixed(2)}, at.y - aKind.x, besideVehicle(at));
  vPuff.zw /= vec2(${SOFT.ground.toFixed(2)}, ${SOFT.vehicle.toFixed(2)}) * width;
  puffLight(middle, corner, right, up, width, vec3(${WATER.toFixed(2)}), vShady, vSunny);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D puffs;
varying vec2 vPlace;
varying vec4 vPuff;
varying vec3 vShady;
varying vec3 vSunny;
void main() {
  float density = clamp((texture2D(puffs, vPlace).a - vPuff.y) / (1.0 - vPuff.y), 0.0, 1.0);
  float opacity = vPuff.x * density * smoothstep(0.0, 1.0, vPuff.z) * smoothstep(0.0, 1.0, vPuff.w);
  gl_FragColor = vec4((vShady + vSunny) * opacity, opacity);
}`;

export const makeSprayMaterial = (ctx: WorldContext): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  name: 'Spray', vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true, depthWrite: false,
  lights: true, // so that three.js hands us the shadow maps
  uniforms: { ...puffUniforms(ctx), wind: { value: new THREE.Vector2() } },
});

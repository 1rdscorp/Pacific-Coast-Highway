/**
 * The Milky Way as a picture, painted once: all round the galaxy from left to right, with its middle in the middle, and from pole to pole. Red is the brightness, where the
 * brightest part is 1, and green tells how much of it comes from the yellowish stars around the middle.
 *
 * The shape follows what the space probe Pioneer 10 measured from beyond the dust of the solar system (G. N. Toller, 1981, in C. Leinert and others, 1998). Its clouds and its dark
 * lane are made of noise.
 */
import * as THREE from 'three';
import { DICE_GLSL } from '../../core/dice';
import { PaintedOnce, Painter } from '../ocean/Painter';

/** In these units of the measurements the brightest part has 570, which is 4.8e-4 candela per square metre. */
const BRIGHTEST = 570;
export const MILKY_WAY = 4.8e-4;

const fragmentShader = /* glsl */ `
${DICE_GLSL}
float onEdge(ivec3 from, float t) { return mix(dice(from).x, dice(from + ivec3(1, 0, 0)).x, t); }
/** Smooth hills from 0 to 1, with a random height at every whole place. */
float noise(vec3 at) {
  ivec3 cell = ivec3(floor(at));
  vec3 t = smoothstep(0.0, 1.0, at - floor(at));
  float front = mix(onEdge(cell, t.x), onEdge(cell + ivec3(0, 1, 0), t.x), t.y);
  float back = mix(onEdge(cell + ivec3(0, 0, 1), t.x), onEdge(cell + ivec3(0, 1, 1), t.x), t.y);
  return mix(front, back, t.z);
}
float clouds(vec3 p) {
  float sum = 0.0, much = 0.5;
  for (int k = 0; k < 5; k++) { sum += much * noise(p); p = p * 2.03 + 7.1; much *= 0.55; }
  return sum;
}
float square(float x) { return x * x; }
void main() {
  float l = (vUv.x - 0.5) * 360.0, b = (vUv.y - 0.5) * 180.0; // galactic longitude and latitude, degrees
  vec3 dir = vec3(cos(radians(b)) * cos(radians(l)), cos(radians(b)) * sin(radians(l)), sin(radians(b)));
  float lumps = clouds(dir * 7.0), strands = clouds(dir * 11.0 + 3.0 * clouds(dir * 5.0));
  float halo = 35.4 / (0.225 + abs(sin(radians(b))));
  float disc = (144.0 + 78.0 * cos(radians(l + 23.0))) * exp(-abs(b + 2.5) / 15.0);
  float bulge = 370.0 * exp(-square(l / 15.0) - square((b + 4.3) / 7.6));
  float lane = 0.64 * exp(-square((b - 1.2 - 9.0 * (lumps - 0.5)) / 8.8)) * exp(-square((l - 18.5) / 46.0));
  lane = clamp(lane * smoothstep(0.32, 0.62, strands) * 1.7, 0.0, 0.9);
  float light = (halo + (disc + bulge) * (0.35 + 1.4 * lumps)) * (1.0 - lane);
  gl_FragColor = vec4(light / ${BRIGHTEST.toFixed(1)}, bulge / (halo + disc + bulge), 0.0, 1.0);
}`;

export const milkyWay = (): PaintedOnce => new PaintedOnce(new Painter('MilkyWay', {}, fragmentShader), (gl, painter) => {
  const target = new THREE.WebGLRenderTarget(1024, 512, { format: THREE.RGFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  painter.paint(gl, target);
  return target;
});

/** From a place among the stars (see starsTurn in conditions/sunPath.ts) to one of the galaxy: rows for its middle, for a quarter turn along it, and for its pole. */
export const TO_GALAXY: readonly (readonly [number, number, number])[] = (() => {
  const towards = (ascension: number, declination: number): [number, number, number] => {
    const [a, d] = [(ascension * Math.PI) / 180, (declination * Math.PI) / 180];
    return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  };
  const middle = towards(266.4, -28.94);
  const pole = towards(192.86, 27.13);
  const cross = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!] as [number, number, number];
  return [middle, cross(pole, middle), pole];
})();

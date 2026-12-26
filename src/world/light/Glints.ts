/**
 * Reflectors that are too small to be seen as a shape from afar: the amber ones on the road, and those on marker posts and guardrails. In the light of
 * headlights each of them is a point of light, never so small that it would flicker, and weaker instead. All those of a map section are one draw call, at
 * night only; the graphics card works out by itself which of them are in the beam and how much of that comes back.
 */
import * as THREE from 'three';
import { HELD_BACK_GLSL } from '../../render/heldBack';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { HAZE_GLSL, hazeUniforms } from '../atmosphere/haze';
import { LAMP_GLSL, lampUniforms, ROWS, SPOT_REACH } from './lampShader';

/** Least size of a point, pixels: from its middle to where 61% are left. And as bright as its middle gets, units. */
const LEAST = 0.8;
const BRIGHTEST = 30;
/** Beyond this nobody finds them, metres. */
const REACH = 420;
/** The angle at which so many of them throw back only 37% of the most, degrees; and how quickly it falls. */
const FALLS = { at: 0.7, shape: 1.4 };
/** They are drawn so much nearer to the eye than they are, metres, or what they are mounted on would hide half of the point. */
const NEARER = 0.25;

export const GLINT_COLOURS = { white: [1, 1, 1], amber: [1.6, 0.62, 0.02], red: [1.4, 0.03, 0.02] } as const;

export interface Glint {
  /** On the map, metres. */
  x: number;
  y: number;
  z: number;
  /** One of the two ways that it faces, clockwise from north, radians. It throws light back both ways. */
  heading: number;
  /** Candela for each lux on it, at best: 0.2 for a marker on the road that has been driven over for some years, 5 for a palm of reflecting sheet. */
  power: number;
  colour: keyof typeof GLINT_COLOURS;
  /** From this distance on a point takes the place of its shape in the model, metres. */
  from: number;
}

const vertexShader = /* glsl */ `
${HAZE_GLSL}
${LAMP_GLSL}
${HELD_BACK_GLSL}
attribute vec4 aGlint; // where it is, and its power
attribute vec4 aLooks; // colour, and which way it faces
attribute float aFrom;
uniform vec2 size;     // of the picture, pixels
varying vec2 vAt;
varying vec3 vLight;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  vec3 place = (modelMatrix * vec4(aGlint.xyz, 1.0)).xyz;
  vec3 ray = place - cameraPosition;
  float far = length(ray);
  if (far > ${REACH.toFixed(1)} || far < 0.7 * aFrom) return;
  vec4 at = viewMatrix * vec4(place, 1.0);
  if (at.z > -0.5) return;
  vec3 eye = normalize(lampEye - place);
  vec3 facing = vec3(sin(aLooks.w), 0.0, -cos(aLooks.w));
  vec3 back = vec3(0.0); // candela towards the eye
  for (int k = 0; k < int(lampCounts.x); k++) {
    vec4 middle = lampValues[${ROWS} * k], aside = lampValues[${ROWS} * k + 1], ahead = lampValues[${ROWS} * k + 2], colour = lampValues[${ROWS} * k + 3];
    for (float side = -1.0; side < 2.0; side += 2.0) {
      vec3 way = place - middle.xyz - aside.xyz * (side * abs(aside.w));
      float forth = dot(way, ahead.xyz);
      if (forth < 1.0) continue;
      float far2 = dot(way, way);
      float candela = headlight(vec2(dot(way, aside.xyz), dot(way, cross(aside.xyz, ahead.xyz))) / forth, ahead.w);
      way *= inversesqrt(far2);
      vec3 off = cross(way, eye);
      float degrees = 57.29578 * asin(min(1.0, length(off)));
      float square = abs(dot(way, facing)); // it is made for light from ahead
      back += colour.rgb * (middle.w * candela * lampAir(sqrt(far2)) / far2 * exp(-pow(degrees * ${(1 / FALLS.at).toFixed(4)}, ${FALLS.shape.toFixed(2)})) * square * square * square);
    }
  }
  back *= aGlint.w * aLooks.rgb;
  if (back.r + back.g <= 0.0) return;
  back *= throughHaze(vec3(1.0), ray) - throughHaze(vec3(0.0), ray);
  float pixels = 0.5 * size.y * projectionMatrix[1][1]; // for one unit of slope
  vLight = back / (far * far) * (pixels * pixels / ${(2 * Math.PI * LEAST ** 2).toFixed(4)});
  vLight *= smoothstep(0.7 * aFrom, aFrom, far) * (1.0 - smoothstep(${(0.8 * REACH).toFixed(1)}, ${REACH.toFixed(1)}, far));
  if (vLight.r + vLight.g < 0.002) return;
  vLight = heldBack(vLight, ${BRIGHTEST.toFixed(1)});
  vAt = position.xy * ${SPOT_REACH.toFixed(1)};
  at.xyz *= 1.0 - ${NEARER.toFixed(2)} / far;
  gl_Position = projectionMatrix * at;
  gl_Position.xy += vAt * ${LEAST.toFixed(2)} * 2.0 / size * gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
varying vec2 vAt;
varying vec3 vLight;
void main() { gl_FragColor = vec4(vLight * exp(-0.5 * dot(vAt, vAt)), 1.0); }`;

export class Glints {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly list: Glint[] = [];
  private changed = false;

  constructor(private readonly root: THREE.Object3D) {
    const { geometry } = this;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = 0;
    const size = new THREE.Vector2();
    const material = new THREE.ShaderMaterial({
      name: 'Glints', vertexShader, fragmentShader, uniforms: { ...hazeUniforms, ...lampUniforms, size: { value: size } },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'reflectors';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4; // after glass, and before dust
    this.mesh.layers.set(ONLY_MAIN_VIEW); // nothing in a mirror is in the beam
    this.mesh.onBeforeRender = (gl) => { gl.getDrawingBufferSize(size); const target = gl.getRenderTarget(); if (target) size.set(target.width, target.height); };
    root.add(this.mesh);
  }

  /** Whoever puts up reflectors calls this once with all of them. */
  add(glints: readonly Glint[]): void {
    this.list.push(...glints);
    this.changed = true;
  }

  /** Once per frame: `on` while headlights are lit. */
  show(on: boolean): void {
    if (this.changed) this.fill();
    this.mesh.visible = on && this.list.length > 0;
  }

  private fill(): void {
    this.changed = false;
    const { geometry, list } = this;
    const put = (name: string, size: number, numbers: (g: Glint) => readonly number[]) => {
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(numbers)), size));
    };
    put('aGlint', 4, ({ x, y, z, power }) => [x, y, z, power]);
    put('aLooks', 4, ({ colour, heading }) => [...GLINT_COLOURS[colour], heading]);
    put('aFrom', 1, ({ from }) => [from]);
    geometry.instanceCount = list.length;
  }

  dispose(): void {
    this.root.remove(this.mesh);
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}

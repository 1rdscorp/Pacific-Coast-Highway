/**
 * Lamps so far away that their lens is smaller than a pixel: a soft point of light for each, never so small that it would flicker, and weaker instead. All of
 * them take one draw call. In the mirrors, whose pictures have no glare of their own (render/Glare.ts), every lamp gets a plain halo here as well.
 */
import * as THREE from 'three';
import { HELD, scattered } from '../../render/Glare';
import { HELD_BACK_GLSL } from '../../render/heldBack';
import { HAZE_GLSL, hazeUniforms } from '../atmosphere/haze';
import { SEEN_GLSL, type LampList } from './LampList';
import { lampUniforms, SPOT_REACH } from './lampShader';

/** Least size of a point, pixels: from its middle to where 61% are left. And as bright as its middle gets, units: more would only make its edge hard. */
const LEAST = 0.8;
const BRIGHTEST = 30;
/** In the mirrors a lamp has a halo that reaches so far, degrees, and holds this share of its light. */
const HALO = { degrees: 3, share: 0.5 };
/**
 * Close by the lens of a lamp shows by itself: the point goes as half the size of the lens grows from the first to the second number, pixels, in the main view and in a mirror. Otherwise the headlights of a
 * follower would be two white balls that fill the glass.
 */
const LENS_SHOWS = { main: [4, 11], mirror: [1, 2.2] } as const;
/** The point is drawn so much nearer to the eye than the lamp is, or the lens would cut into it, metres. */
const NEARER = 0.12;

const vertexShader = /* glsl */ `
${HAZE_GLSL}
${SEEN_GLSL}
${HELD_BACK_GLSL}
uniform vec2 size;   // of the picture, pixels
uniform float halo;  // 1 in a mirror
varying vec2 vAt;    // from the middle of the point, pixels
varying vec2 vWide;  // one over its size, pixels; pixels for one degree
varying vec3 vLight;
varying vec3 vHalo;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  vec3 ray = aPlace.xyz - cameraPosition;
  vec4 at = viewMatrix * vec4(aPlace.xyz, 1.0);
  if (at.z > -0.2) return;
  vec3 light = lampAtEye(ray);
  light *= throughHaze(vec3(1.0), ray) - throughHaze(vec3(0.0), ray);
  if (light.r + light.g <= 1e-9) return;
  float pixels = 0.5 * size.y * projectionMatrix[1][1]; // for one unit of slope
  float wide = max(${LEAST.toFixed(2)}, 0.5 * aPlace.w * pixels / -at.z);
  float cosine = -at.z / length(at.xyz);
  float perPixel = cosine * cosine * cosine / (pixels * pixels);
  vLight = heldBack(light / (perPixel * 6.2831853 * wide * wide), ${BRIGHTEST.toFixed(1)});
  float degree = pixels * 0.0174533;
  float lens = aPlace.w * pixels / -at.z;
  vLight *= 1.0 - (halo > 0.0 ? smoothstep(${LENS_SHOWS.mirror.map((v) => v.toFixed(1)).join(', ')}, lens) : smoothstep(${LENS_SHOWS.main.map((v) => v.toFixed(1)).join(', ')}, lens));
  if (halo > 0.0) {
    light /= 1.0 + sqrt(max(light.r, light.g) * ${(1 / HELD).toFixed(2)}); // as in the glare of the main view
  }
  // light / square degree, falling with the square of the angle: that is what the eye scatters
  vHalo = halo * light * ${(HALO.share * (scattered(2) / Math.log(2)) / (2 * Math.PI) * (180 / Math.PI) ** 2).toFixed(4)};
  vWide = vec2(1.0 / wide, 1.0 / degree);
  float reach = max(${SPOT_REACH.toFixed(1)} * wide, halo * ${HALO.degrees.toFixed(1)} * degree);
  vAt = position.xy * reach;
  at.xyz *= 1.0 - (${NEARER.toFixed(2)} + aPlace.w) / max(length(at.xyz), 1.0);
  gl_Position = projectionMatrix * at;
  gl_Position.xy += vAt * 2.0 / size * gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
varying vec2 vAt;
varying vec2 vWide;
varying vec3 vLight;
varying vec3 vHalo;
void main() {
  vec2 d = vAt * vWide.x;
  float degrees = length(vAt) * vWide.y;
  float veil = max(0.0, 1.0 / (0.06 + degrees * degrees) - ${(1 / (0.06 + HALO.degrees ** 2)).toFixed(4)});
  gl_FragColor = vec4(vLight * exp(-0.5 * dot(d, d)) + vHalo * veil, 1.0);
}`;

export class LampSpots {
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(private readonly scene: THREE.Scene, private readonly list: LampList) {
    const size = new THREE.Vector2();
    const halo = { value: 0 };
    const material = new THREE.ShaderMaterial({
      name: 'LampSpots', vertexShader, fragmentShader, uniforms: { ...hazeUniforms, ...lampUniforms, size: { value: size }, halo },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(list.geometry, material);
    this.mesh.name = 'lamps';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5; // after glass, and before dust
    this.mesh.onBeforeRender = (gl) => {
      const target = gl.getRenderTarget();
      if (target) size.set(target.width, target.height);
      const inMirror = !!target && !target.depthTexture; // the main picture keeps its depths
      halo.value = inMirror ? 1 : 0;
      list.geometry.instanceCount = inMirror ? list.count : list.spots;
      material.uniformsNeedUpdate = true;
    };
    scene.add(this.mesh);
  }

  /** Nothing to draw while no lamp is lit; the first frames draw it anyway, so that its shader is ready. */
  set visible(on: boolean) {
    this.mesh.visible = on;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.material.dispose();
    this.list.dispose();
  }
}

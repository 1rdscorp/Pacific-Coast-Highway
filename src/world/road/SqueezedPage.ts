/**
 * The page as it has been painted so far, squeezed to an eighth of its height, and smaller copies of that. A film of water on stones draws out what is mirrored in it, straight up and
 * down. Whoever wants to know how bright a tall and narrow patch of the page is on average finds it here in one look. Out of single looks a lamp would become a blotch of dots that is
 * another one in every frame.
 *
 * What is close to the eye stays out of it: the cabin and the hood hide what the road mirrors, and are not mirrored themselves. Alpha is the share of a patch that is further away, and
 * the colours are multiplied by that.
 */
import * as THREE from 'three';
import { HELD_BACK_GLSL } from '../../render/heldBack';
import type { LandView } from '../../render/LandView';
import { Painter } from '../ocean/Painter';

/** One of its pixels is so many pixels of the page wide and high. */
export const SQUEEZED = { wide: 2, high: 8 };
/** What is nearer than this to the eye stays out, metres. */
const NEAR = 2.5;
/** Nothing in it is brighter than this: lamps have streaks of their own on the road (roadShader.ts). A white wall in the sun is 1 by day. */
export const BRIGHTEST = 6;

const fragmentShader = /* glsl */ `
uniform sampler2D landColour;
uniform highp sampler2D landDepth;
uniform vec2 landPixel;
uniform vec2 near; // depth of what is just far enough away; 1 if larger depths are nearer, -1 if smaller ones are
${HELD_BACK_GLSL}
void main() {
  vec4 sum = vec4(0.0);
  for (int k = 0; k < ${SQUEEZED.high / 2}; k++) { // each look lies between two times two pixels
    vec2 at = vUv + vec2(0.0, float(2 * k + 1) - ${(SQUEEZED.high / 2).toFixed(1)}) * landPixel;
    float there = step((textureLod(landDepth, at, 0.0).r - near.x) * near.y, 0.0);
    sum += vec4(heldBack(textureLod(landColour, at, 0.0).rgb, ${BRIGHTEST.toFixed(1)}), 1.0) * there;
  }
  gl_FragColor = sum * ${(2 / SQUEEZED.high).toFixed(4)};
}`;

export class SqueezedPage {
  /** Pass these to a shader that wants to look at it. */
  readonly uniforms = { squeezed: { value: null as THREE.Texture | null } };
  private readonly near = new THREE.Vector2();
  private readonly painter: Painter;
  private picture: THREE.WebGLRenderTarget | null = null;

  constructor(land: LandView) {
    this.painter = new Painter('SqueezedPage', { ...land.uniforms, near: { value: this.near } }, fragmentShader);
  }

  /** Makes it from what has been captured of the picture that is being painted. */
  paint(gl: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const { width, height } = gl.getRenderTarget() as THREE.WebGLRenderTarget;
    const [w, h] = [Math.ceil(width / SQUEEZED.wide), Math.ceil(height / SQUEEZED.high)];
    if (this.picture?.width !== w || this.picture.height !== h) {
      this.picture?.dispose();
      this.picture = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.uniforms.squeezed.value = this.picture.texture;
    }
    const reversed = gl.state.buffers.depth.getReversed();
    edge.set(0, 0, -NEAR).applyMatrix4(camera.projectionMatrix);
    this.near.set(reversed ? edge.z : edge.z * 0.5 + 0.5, reversed ? 1 : -1);
    this.painter.paint(gl, this.picture);
  }

  dispose(): void {
    this.painter.dispose();
    this.picture?.dispose();
  }
}

const edge = new THREE.Vector3();

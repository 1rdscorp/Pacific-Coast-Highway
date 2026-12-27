/**
 * Glare: bright things scatter a little of their light in the eye, and in every lens, so a lamp at night stands in a glow of its own, and the sun by day.
 *
 * The picture is made smaller and smaller, and all sizes are added up again. Each of them gets as much of the light as the eye scatters by that angle (CIE
 * 146:2002, for young eyes). There is no threshold: a lamp has a large glow simply because it is thousands of times brighter than the road, and nothing
 * begins to glow all at once.
 *
 * A picture cannot hold how bright a lamp really is without losing the smooth edges around it, and small lamps would flicker while they creep over the
 * pixels. So the lenses in the picture are only as bright as they look best, and the true light of each lamp is put into one of the smaller pictures, as a
 * soft spot that always holds the same amount. Whether something hides the lamp is read from the depths of the picture.
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../config/graphics';
import { FINITE_GLSL } from '../core/finite';
import { HAZE_GLSL, hazeUniforms } from '../world/atmosphere/haze';
import { LampList, SEEN_GLSL } from '../world/light/LampList';
import { Painter } from '../world/ocean/Painter';
import { stages } from './stages';

/**
 * Share of the light that is really scattered which the picture shows: at night, and by day. All of it would look like a dirty windshield. Where the setting has no glare by day it grows from
 * nothing as night falls.
 */
const STRENGTH = { night: 0.4, day: 0.3 };
/** By day light goes no less far than this, degrees, or the picture would only lose its sharpness. */
const FINE = 0.35;
/** Brighter than this no pixel counts, units. A picture of half-floats ends at 65,504. */
const BRIGHTEST = 4096;
const BRIGHTEST_LAMP = 20_000;
/**
 * Lamps go into the picture that is so many times smaller than the page: a finer one would hide the shape of their lenses. Their spot there is at least so
 * wide, pixels, and as wide as this share of half the lens: the pieces of a lamp that goes across the whole back flow into one band. It is drawn out to so
 * many times that.
 */
const SPOT = { smaller: 8, least: 0.85, lens: 0.9, reach: 3 };
/**
 * The brighter a lamp is, the more of its light is held back: half of it at so much light at the eye, in the units of the game. Otherwise brake lamps would
 * fill the page.
 */
export const HELD = 0.25;
/** So many frames are painted as if it were night, but not shown, so that no shader has to be made ready at the first dusk. */
const WARM_UP = 3;
/** A lamp is behind something that is so much nearer to the eye, metres: its own lens and what is around that do not hide it. */
const HIDDEN = 0.45;

const DOWN = /* glsl */ `
${FINITE_GLSL}
uniform sampler2D image;
uniform vec2 pixel;
// one pixel that is no number would become a white spot over half the page here
vec3 look(float x, float y) { return min(finite(textureLod(image, vUv + vec2(x, y) * pixel, 0.0).rgb), vec3(${BRIGHTEST.toFixed(1)})); }
void main() { // 13 looks as five overlapping squares, after Jimenez (2014)
  vec3 middle = look(0.0, 0.0);
  vec3 arms = look(0.0, 2.0) + look(-2.0, 0.0) + look(2.0, 0.0) + look(0.0, -2.0);
  vec3 corners = look(-2.0, 2.0) + look(2.0, 2.0) + look(-2.0, -2.0) + look(2.0, -2.0);
  vec3 near = look(-1.0, 1.0) + look(1.0, 1.0) + look(-1.0, -1.0) + look(1.0, -1.0);
  gl_FragColor = vec4(0.125 * (near + middle) + 0.0625 * arms + 0.03125 * corners, 1.0);
}`;
const UP = /* glsl */ `
uniform sampler2D image;
uniform vec2 pixel;
uniform float share;
vec3 look(float x, float y) { return textureLod(image, vUv + vec2(x, y) * pixel, 0.0).rgb; }
void main() {
  vec3 sum = 4.0 * look(0.0, 0.0) + 2.0 * (look(-1.0, 0.0) + look(1.0, 0.0) + look(0.0, -1.0) + look(0.0, 1.0))
    + look(-1.0, -1.0) + look(1.0, -1.0) + look(-1.0, 1.0) + look(1.0, 1.0);
  gl_FragColor = vec4(sum * (share / 16.0), 1.0);
}`;

/** Every lamp as a soft spot in the first small picture. */
const LAMPS = {
  vertexShader: /* glsl */ `
${HAZE_GLSL}
${SEEN_GLSL}
uniform sampler2D depths;
uniform vec2 size; // of the picture that this is painted into, pixels
varying vec2 vAt;
varying vec3 vLight;
/** Metres straight ahead of the camera for a value of the depth buffer. */
float ahead(float depth) {
  #ifdef USE_REVERSED_DEPTH_BUFFER
    return projectionMatrix[3][2] / max(depth + projectionMatrix[2][2], 1e-7);
  #else
    return projectionMatrix[3][2] / min(depth * 2.0 - 1.0 + projectionMatrix[2][2], -1e-7);
  #endif
}
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  vec4 at = viewMatrix * vec4(aPlace.xyz, 1.0);
  if (at.z > -0.2) return;
  vec3 ray = aPlace.xyz - cameraPosition;
  vec3 light = lampAtEye(ray) * (throughHaze(vec3(1.0), ray) - throughHaze(vec3(0.0), ray));
  if (light.r + light.g <= 0.0) return;
  vec4 place = projectionMatrix * at;
  vec2 middle = place.xy / place.w;
  // how large its lens looks, and how much of it is hidden
  float pixels = 0.5 * size.y * projectionMatrix[1][1]; // for one unit of slope
  float lens = aPlace.w * pixels / -at.z;
  float open = 0.0;
  for (int k = 0; k < 9; k++) {
    vec2 off = (vec2(k % 3, k / 3) - 1.0) * max(1.0, 0.7 * lens) / size;
    open += step(-at.z, ahead(textureLod(depths, 0.5 + 0.5 * middle + off, 0.0).r) + ${HIDDEN.toFixed(2)});
  }
  if (open == 0.0) return;
  float wide = max(${SPOT.least.toFixed(2)}, ${SPOT.lens.toFixed(2)} * max(lens, aLight.w * pixels / -at.z));
  float cosine = -at.z / length(at.xyz);
  // all the pixels together hold the light that arrives: each of them is so many square radians of the view
  float perPixel = cosine * cosine * cosine / (pixels * pixels);
  light *= open / 9.0 / (1.0 + sqrt(max(light.r, light.g) * ${(1 / HELD).toFixed(2)}));
  vLight = min(light / (perPixel * 6.2831853 * wide * wide), vec3(${BRIGHTEST_LAMP.toFixed(1)}));
  vAt = position.xy * ${SPOT.reach.toFixed(1)};
  gl_Position = vec4(middle + vAt * wide * 2.0 / size, 0.0, 1.0);
}`,
  fragmentShader: /* glsl */ `
varying vec2 vAt;
varying vec3 vLight;
void main() { gl_FragColor = vec4(vLight * exp(-0.5 * dot(vAt, vAt)), 1.0); }`,
};

/**
 * Share of a light that the eye scatters by the angles from half this one to this one, degrees. The formula of the CIE for glare, 10 / angle^3 + 5 / angle^2,
 * added up over that ring.
 */
export const scattered = (degrees: number): number => 0.01914 / Math.max(degrees, 0.2) + 0.0073;

export class Glare {
  /** What is left of the picture's own light once some of it has been scattered. */
  kept = 1;
  /** The scattered light, or black while there is none. */
  texture: THREE.Texture;
  private readonly black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private readonly down = new Painter('GlareDown', { image: { value: null }, pixel: { value: new THREE.Vector2() } }, DOWN);
  private readonly up = new Painter('GlareUp', { image: { value: null }, pixel: { value: new THREE.Vector2() }, share: { value: 1 } }, UP);
  private readonly lamps: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly stage = new THREE.Scene();
  private levels: THREE.WebGLRenderTarget[] = [];
  private preset: GraphicsPreset['glare'] = { first: 2, levels: 6, byDay: true };
  private warm = WARM_UP;

  constructor(uniforms: Record<string, THREE.IUniform>) {
    this.black.needsUpdate = true;
    this.texture = this.black;
    // the smaller pictures come on top of this one, of which only its own share stays
    Object.assign(this.up.material, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ConstantAlphaFactor, transparent: true });
    const material = new THREE.ShaderMaterial({
      name: 'GlareLamps', ...LAMPS, uniforms: { ...hazeUniforms, ...uniforms, depths: { value: null }, size: { value: new THREE.Vector2() } },
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.lamps = new THREE.Mesh(new LampList().geometry, material); // an empty list: for a shape without corners three.js would make another shader
    this.lamps.frustumCulled = false;
    this.stage.add(this.lamps);
    stages.add(this.stage);
  }

  setPreset({ glare }: GraphicsPreset): void {
    this.preset = glare;
    this.forget();
  }

  /** The picture has another size, or the graphics card has lost everything. */
  forget(): void {
    for (const level of this.levels) level.dispose();
    this.levels = [];
    this.texture = this.black;
    this.kept = 1;
  }

  /** Call when the picture is finished. \`dark\` is 0 by day and 1 at night. */
  paint(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera, list: LampList, dark: number): void {
    const { preset, down, up } = this;
    this.texture = this.black;
    this.kept = 1;
    const shown = preset.byDay || dark > 0;
    if (!shown && !this.warm) return;
    if (!this.levels.length) this.levels = this.sizes(picture).map(([w, h]) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }));
    const { levels } = this;
    const shares = this.shares(picture.height, camera.fov, dark);
    const { autoClear } = gl;
    gl.autoClear = false;
    const look = ({ material: { uniforms } }: Painter, from: THREE.WebGLRenderTarget) => {
      uniforms.image!.value = from.texture;
      (uniforms.pixel!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
    };
    levels.forEach((level, k) => {
      look(down, levels[k - 1] ?? picture);
      down.paint(gl, level);
      if (preset.first * 2 ** k === SPOT.smaller && (list.count || this.warm)) this.addLamps(gl, picture, camera, list, level);
    });
    for (let k = levels.length - 1; k > 0; k--) {
      look(up, levels[k]!);
      up.material.uniforms.share!.value = k === levels.length - 1 ? shares[k] : 1;
      up.material.blendAlpha = shares[k - 1]!;
      up.paint(gl, levels[k - 1]!);
    }
    gl.autoClear = autoClear;
    if (this.warm > 0) this.warm--;
    if (!shown) return;
    this.texture = levels[0]!.texture;
    this.kept = 1 - shares.reduce((sum, share) => sum + share, 0);
  }

  private addLamps(gl: THREE.WebGLRenderer, { depthTexture }: THREE.WebGLRenderTarget, camera: THREE.Camera, list: LampList, into: THREE.WebGLRenderTarget): void {
    const { lamps, stage } = this;
    lamps.geometry = list.geometry;
    list.geometry.instanceCount = Math.max(1, list.count);
    lamps.material.uniforms.depths!.value = depthTexture;
    (lamps.material.uniforms.size!.value as THREE.Vector2).set(into.width, into.height);
    const before = gl.getRenderTarget();
    gl.setRenderTarget(into);
    gl.render(stage, camera);
    gl.setRenderTarget(before);
  }

  private sizes({ width, height }: THREE.WebGLRenderTarget): [number, number][] {
    const { first, levels } = this.preset;
    return Array.from({ length: levels }, (_, k) => [width, height].map((side) => Math.max(1, Math.round(side / (first * 2 ** k)))) as [number, number]);
  }

  /** How much of the light goes into each of the small pictures. */
  private shares(height: number, fov: number, dark: number): number[] {
    const { first, levels, byDay } = this.preset;
    return Array.from({ length: levels }, (_, k) => {
      const degrees = (first * 2 ** k * fov) / height;
      const day = !byDay || degrees < FINE ? 0 : STRENGTH.day;
      return scattered(degrees) * (day + (STRENGTH.night - day) * dark);
    });
  }
}

/**
 * Two pictures of the bank of fog from above: a fine one for a few miles around the camera, and a coarse one for all that can be seen. Red is the height of its
 * top, metres above the sea, green how thick the fog is there compared with the usual. Blue is the sunlight that the top catches, as a share of that on a
 * surface facing the sun: its lumps have a bright side and a dark one, and throw shadows on each other. Alpha is the share of the sunlight that hills and
 * clouds let through to it.
 *
 * They are layers of the texture that all materials share (overhead.ts), painted in strips. While the weather changes the bank moves fast, and all of it is
 * painted in every frame.
 */
import * as THREE from 'three';
import { Painter } from '../ocean/Painter';
import { CLOUD_FIELD_GLSL } from './clouds.glsl';
import type { Clouds } from './Clouds';
import { BANK_FIELD_GLSL, type FogBank } from './FogBank';
import { FOG_NOISE_SIZE, fogNoise } from './fogNoise';
import { HILL_SHADE_GLSL } from './Hills';
import { LAYERS, type Overhead, PERIOD, PLACE_GLSL } from './overhead';
import { Strips } from './Strips';

/**
 * Small wisps, as noise around 0.5: red lifts the top and lightens it, green thickens the fog. Each number of repeats is a whole one, so the picture fits
 * together with itself.
 */
const wispShader = /* glsl */ `
uniform sampler2D bankNoise;
float look(float times, vec2 off, int channel) { return textureLod(bankNoise, (vUv + off) * times, 0.0)[channel]; }
void main() {
  float top = 0.62 * look(3.0, vec2(0.0), 2) + 0.38 * look(7.0, vec2(0.31, 0.17), 3);
  float thick = 0.6 * look(4.0, vec2(0.53, 0.29), 0) + 0.4 * look(5.0, vec2(0.11, 0.71), 2);
  gl_FragColor = vec4(top, thick, 0.0, 1.0);
}`;

/** Further than this in one frame is a jump, metres. */
const JUMP = 150;
/**
 * Where the top is in the shade of its own lumps: looked for at so many places towards the sun, from the first distance on, each so many times further away.
 * Metres.
 */
const SHADE = { looks: 5, from: 34, longer: 2.1 };
/** That shade is soft over this height, and more with distance; and so much light comes through the lumps. */
const EDGE = { least: 4, more: 0.05, through: 0.12 };
/** Light creeps round the lumps: they are lit as if the sun stood so much higher, as a sine. */
const WRAP = 0.1;
/**
 * Slopes are measured over so many metres to either side at least, and light counts them so many times steeper than they are: without that one would hardly see
 * them in bright white.
 */
const WIDE = 28;
const STEEP = 1.7;
/** In hollows that are so deep, metres, there is less light, and more on humps. */
const HOLLOW = { deep: 7, dark: 0.25 };
/** Hills are looked for in the same way. */
const HILLS = { looks: 14, from: 150, longer: 1.36, soft: 0.05 };

const fragmentShader = /* glsl */ `
${HILL_SHADE_GLSL}
${CLOUD_FIELD_GLSL}
${BANK_FIELD_GLSL}
${PLACE_GLSL}
uniform vec3 towards; // to the sun or the moon
void main() {
  vec2 place = placeHere();
  float grain = size.y;
  vec2 here = bankField(place, grain);
  float top = here.x;
  float level = max(length(towards.xz), 1e-5);
  vec2 way = towards.xz / level;
  float climb = max(towards.y, 0.0) / level;

  float wide = max(1.5 * grain, ${WIDE.toFixed(1)});
  vec2 east = vec2(wide, 0.0), south = vec2(0.0, wide);
  vec4 round = vec4(bankTop(place + east, grain), bankTop(place + south, grain), bankTop(place - east, grain), bankTop(place - south, grain));
  vec2 slope = (round.xy - round.zw) * ${STEEP.toFixed(2)} / (2.0 * wide);
  float lit = max(0.0, dot(normalize(vec3(-slope.x, 1.0, -slope.y)), towards) + ${WRAP.toFixed(2)}) / ${(1 + WRAP).toFixed(2)};
  lit *= 1.0 - ${HOLLOW.dark.toFixed(2)} * clamp((dot(round, vec4(0.25)) - top) / ${HOLLOW.deep.toFixed(1)}, -1.0, 1.0);
  float open = 1.0;
  float t = max(${SHADE.from.toFixed(1)}, 1.5 * grain);
  for (int k = 0; k < ${SHADE.looks}; k++) {
    float above = bankTop(place + way * t, grain) - top - climb * t;
    float soft = ${EDGE.least.toFixed(1)} + ${EDGE.more.toFixed(2)} * t;
    open = min(open, 1.0 - smoothstep(-soft, soft, above));
    t *= ${SHADE.longer.toFixed(2)};
  }
  float sun = smoothstep(-0.03, 0.02, towards.y);
  t = ${HILLS.from.toFixed(1)};
  for (int k = 0; k < ${HILLS.looks}; k++) {
    float above = hillHeight(place + way * t, 0.0) - top - climb * t;
    float soft = 6.0 + ${HILLS.soft.toFixed(3)} * t;
    sun = min(sun, 1.0 - smoothstep(-soft, soft, above));
    t *= ${HILLS.longer.toFixed(3)};
  }
  sun *= cloudShade(place, max(top, 0.0), towards, grain);
  gl_FragColor = vec4(here, lit * mix(${EDGE.through.toFixed(2)}, 1.0, open) * sun, sun);
}`;

export class FogMap {
  private readonly pictures: { painter: Painter; strips: Strips; layer: number; period: number; at: THREE.Vector2 }[];
  /** Paints the small wisps, once. */
  private readonly wisps: Painter;
  private readonly noise: THREE.DataTexture;
  private readonly piles: THREE.DataTexture;
  private readonly now = new THREE.Vector4();
  private readonly drift = new THREE.Vector2();
  /** How much of the bank had come when all of it was painted last. Below 0 until everything has been painted once. */
  private painted = -1;

  /** `towards` is the direction to the main light, and `strips` how many of them each picture has. */
  constructor(private readonly bank: FogBank, clouds: Clouds, towards: THREE.Vector3, private readonly overhead: Overhead, strips: number) {
    const half = (numbers: Float32Array) => Uint16Array.from(numbers, THREE.DataUtils.toHalfFloat);
    this.noise = new THREE.DataTexture(half(fogNoise()), FOG_NOISE_SIZE, FOG_NOISE_SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
    this.noise.wrapS = this.noise.wrapT = THREE.RepeatWrapping;
    this.noise.magFilter = THREE.LinearFilter;
    this.noise.minFilter = THREE.LinearMipmapLinearFilter;
    this.noise.generateMipmaps = true;
    const { shares, columns, rows, cell, x0, z0 } = bank.piles;
    this.piles = new THREE.DataTexture(half(shares), columns, rows, THREE.RedFormat, THREE.HalfFloatType);
    this.piles.magFilter = this.piles.minFilter = THREE.LinearFilter;
    this.noise.needsUpdate = this.piles.needsUpdate = true;
    this.wisps = new Painter('FogWisps', { bankNoise: { value: this.noise } }, wispShader);
    const uniforms = {
      ...clouds.field, towards: { value: towards }, bankNow: { value: this.now }, bankDrift: { value: this.drift }, bankNoise: { value: this.noise },
      bankPiles: { value: this.piles }, bankPilesFrame: { value: new THREE.Vector4(cell / 2 - x0, cell / 2 - z0, 1 / (columns * cell), 1 / (rows * cell)) },
    };
    this.pictures = ([[LAYERS.farFog, PERIOD.far], [LAYERS.nearFog, PERIOD.near]] as const).map(([layer, period]) => {
      const own = { middle: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2(overhead.size, period / overhead.size) } };
      return { painter: new Painter('FogMap', { ...uniforms, ...own }, fragmentShader), strips: new Strips(strips), layer, period, at: new THREE.Vector2(Infinity, 0) };
    });
  }

  /**
   * Call it in every frame. Paints the next strips of both, so `many` of them, or with Infinity all at once, as after a jump of the eye, which is at a map position. Once also without any fog: so
   * the shader is there when it comes.
   */
  paint(gl: THREE.WebGLRenderer, eye: { x: number; z: number }, many: number): void {
    const { bank, overhead: { target, size } } = this;
    if (this.painted < 0) {
      this.wisps.paint(gl, target, LAYERS.wisps);
      this.wisps.dispose();
    } else if (!(bank.fill > 0)) {
      this.painted = 0;
      return;
    }
    this.now.set(bank.fill, bank.lid, bank.torn, bank.loss);
    this.drift.set(...bank.drift);
    const moves = bank.fill !== this.painted;
    this.painted = bank.fill;
    for (const { painter, strips, layer, period, at } of this.pictures) {
      (painter.material.uniforms.middle!.value as THREE.Vector2).set(eye.x, eye.z).multiplyScalar(size / period);
      const far = Math.hypot(eye.x - at.x, eye.z - at.y) > JUMP;
      at.set(eye.x, eye.z);
      if (many === Infinity || moves || far) strips.all(gl, painter, target, layer);
      else strips.paint(gl, painter, target, many, layer);
    }
  }

  dispose(): void {
    for (const { painter } of this.pictures) painter.dispose();
    this.wisps.dispose();
    this.noise.dispose();
    this.piles.dispose();
  }
}

/**
 * Foam that stays: a picture of the water around the camera that remembers. Breaking waves put foam and bubbles into it. They drift with the water, stretch,
 * and dissolve.
 *
 * The picture repeats, and each of its pixels stands for the nearest place that it can stand for. So nothing has to be moved when the camera drives on: only
 * places that have come into reach begin with what the clock alone tells (`lace` in surf.glsl.ts). Its width must be a whole part of the steps in which the
 * origin moves (core/origin.ts).
 */
import * as THREE from 'three';
import { FINITE_GLSL } from '../../core/finite';
import type { FloatingOrigin } from '../../core/origin';
import { Painter } from './Painter';
import { FULL_TILES, WHITE } from './seaSettings';
import { placeOnTile, WAVES_GLSL } from './waves.glsl';

/**
 * Seconds between two steps, and the most steps in one frame. With longer ones foam would get lost at the rims, and on a slow computer it must not live longer
 * than on a fast one.
 */
const STEP = 1 / 20;
const MOST_STEPS = 2;
/** After a longer time than this without a step, for example while nobody looks at the sea, it begins afresh, seconds. */
const FORGET = 2;
/** The middle of the picture lies this share of its width ahead of the camera. */
const AHEAD = 0.27;
/** Metres per second: the current along the coast, to the east and to the south, and the eddies that draw foam out into threads. */
const DRIFT = [0.13, 0.17] as const;
const EDDIES = 0.55;
/** After so many seconds the eddies begin again: their patterns have then moved on by whole repeats (see stream() below), so nothing jumps. */
const EDDIES_ROUND = 10_000;

const fragmentShader = /* glsl */ `
${FINITE_GLSL}
${WAVES_GLSL}
uniform sampler2D before;
uniform vec4 middles;  // of the picture now and of the one before, local metres
uniform float known;   // 0 when the picture before is worth nothing
uniform float eddies;  // seconds, for the eddies to change
const float WIDTH = METRES, DT = ${STEP.toFixed(5)};

float stream(vec2 p) {
  return textureLod(patterns, onPattern(p, vec2(11.0, 6.0)) + vec2(0.0031, -0.0023) * eddies, 2.0).g
    + 0.5 * textureLod(patterns, onPattern(p, vec2(-9.0, 26.0)) - vec2(0.0052, 0.0031) * eddies, 2.0).a;
}
void main() {
  vec2 p = middles.xy + (fract(vUv - middles.xy / WIDTH + 0.5) - 0.5) * WIDTH;
  Shore s = shoreAt(p, 0.0);
  if (s.away < -24.0) {
    gl_FragColor = vec4(0.0);
    return;
  }
  Surf w = surfAt(p, s, 0.03);
  vec2 drift = wander(p);
  float middle = textureLod(waveTiles[1], ${placeOnTile(FULL_TILES, 1, 'p')}, 0.0).r, short_ = textureLod(waveTiles[2], ${placeOnTile(FULL_TILES, 2, 'p')}, 1.0).r;
  float gust = mix(0.55, 1.35, 0.6 * textureLod(patterns, onPattern(p, vec2(1.0, 1.0)), 0.0).g + 0.4 * textureLod(patterns, onPattern(p, vec2(6.0, 2.0)), 2.0).g);
  float caps = 0.62 * whitecaps(middle, short_, gust) * smoothstep(20.0, 120.0, s.away);

  // the water goes to and fro with the waves, is thrown forwards in the white of them, and turns in eddies
  vec2 rise = beatSlope(p, s);
  vec2 way = -rise / max(length(rise), 1e-5);
  float uneven = textureLod(patterns, onPattern(p, vec2(29.0, -18.0)), 1.0).a; // some of it is thrown farther than the rest, and draws the lace out into streaks
  float run = clamp(w.height * sqrt(9.81 / max(s.depth, 1.0)), -1.6, 2.2) + w.white * (0.3 + 3.2 * uneven);
  const vec2 e = vec2(1.5, 0.0);
  vec2 turning = vec2(stream(p + e.yx) - stream(p - e.yx), stream(p - e) - stream(p + e)) / (2.0 * e.x);
  vec2 v = way * run + vec2(${DRIFT[0]}, ${DRIFT[1]}) + turning * ${(EDDIES * 11).toFixed(2)} * (0.2 + 0.8 * smoothstep(0.02, 0.3, s.breaks + 0.5 * s.milk));

  vec4 old = vec4(w.lace, s.milk, -way * w.sway);
  if (known > 0.5 && all(lessThan(abs(p - middles.zw), vec2(0.5 * WIDTH - 3.0)))) old = finite(textureLod(before, (p - v * DT) / WIDTH, 0.0));
  // where waves break all day long foam is tough. Out at sea it is gone within seconds
  float lasts = mix(${WHITE.caps.toFixed(1)}, ${WHITE.lace.toFixed(1)}, smoothstep(0.02, 0.25, s.breaks + 0.5 * s.milk));
  gl_FragColor = vec4(
    max(old.r * exp(-DT / lasts) - 0.006 * DT, max(w.white * (0.72 + 0.4 * uneven), caps)),
    max(old.g * ${Math.exp(-STEP / WHITE.milk).toFixed(6)}, w.white),
    clamp((old.ba - v * DT) * (1.0 - min(1.0, 3.0 * DT * w.white)), -80.0, 80.0));
}`;

export class FoamMemory {
  /** Pass these to a shader that includes FOAM_GLSL. */
  readonly uniforms = { foamMemory: { value: null as THREE.Texture | null }, foamSpan: { value: new THREE.Vector4(0, 0, 1, 0) } };
  private readonly painter: Painter;
  private now: THREE.WebGLRenderTarget;
  private before: THREE.WebGLRenderTarget;
  private readonly middles = new THREE.Vector4();
  /** The time of the last call, and what of it is left for the next step, seconds. */
  private last = 0;
  private spare = 0;
  private known = false;
  private readonly unshift: () => void;

  /** `uniforms` are those that WAVES_GLSL reads. */
  constructor({ pixels, metres }: { pixels: number; metres: number }, uniforms: Record<string, THREE.IUniform>, origin: FloatingOrigin) {
    const make = () => new THREE.WebGLRenderTarget(pixels, pixels, {
      type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    this.now = make();
    this.before = make();
    this.painter = new Painter('Foam', {
      ...uniforms, before: { value: null }, middles: { value: this.middles }, known: { value: 0 }, eddies: { value: 0 },
    }, fragmentShader, { METRES: metres.toFixed(1), TILES: FULL_TILES.length });
    this.uniforms.foamSpan.value.set(0, 0, 1 / metres, 0);
    this.unshift = origin.events.on('shift', ({ dx, dz }) => {
      this.middles.add(new THREE.Vector4(dx, dz, dx, dz));
      this.uniforms.foamSpan.value.x += dx;
      this.uniforms.foamSpan.value.y += dz;
    });
  }

  /** Lets the foam live on until `time`, seconds. `tick(seconds)` sets the clock of the waves to so many seconds before that. */
  step(gl: THREE.WebGLRenderer, camera: THREE.Camera, time: number, tick: (before: number) => void): void {
    this.spare += time - this.last;
    this.last = time;
    if (this.spare > FORGET) this.known = false;
    if (!this.known) this.spare = STEP;
    const steps = Math.min(MOST_STEPS, Math.floor(this.spare / STEP + 1e-6));
    if (this.spare > (MOST_STEPS + 1) * STEP) this.spare = MOST_STEPS * STEP; // too slow a computer: the foam falls behind a little
    const { material: { uniforms } } = this.painter;
    const { foamSpan: { value: span }, foamMemory } = this.uniforms;
    const metres = 1 / span.z;
    camera.getWorldDirection(ahead);
    for (let k = 0; k < steps; k++) {
      this.spare = Math.max(0, this.spare - STEP);
      tick(this.spare);
      const { x, y } = this.middles;
      const flat = Math.hypot(ahead.x, ahead.z) || 1;
      this.middles.set(camera.position.x + (ahead.x / flat) * AHEAD * metres, camera.position.z + (ahead.z / flat) * AHEAD * metres, x, y);
      [this.now, this.before] = [this.before, this.now];
      uniforms.before!.value = this.before.texture;
      uniforms.known!.value = Number(this.known);
      uniforms.eddies!.value = time % EDDIES_ROUND;
      this.painter.paint(gl, this.now);
      this.known = true;
    }
    tick(0);
    foamMemory.value = this.now.texture;
    span.x = this.middles.x;
    span.y = this.middles.y;
    span.w = 1;
  }

  /** Another place or another time: nothing of the foam is worth keeping. */
  forget(): void {
    this.known = false;
  }

  dispose(): void {
    this.unshift();
    this.painter.dispose();
    this.now.dispose();
    this.before.dispose();
  }
}

const ahead = new THREE.Vector3();

/**
 * The moving water surface as a few small repeating textures, repainted every frame.
 * Red is the height of the surface, green and blue its slope towards east and south, alpha the slope squared:
 * once a far-away pixel covers many waves, alpha tells how rough the water inside it is.
 */
import * as THREE from 'three';
import type { FloatingOrigin } from '../../core/origin';
import { Painter } from './Painter';
import type { WaveTileInfo } from './seaSettings';
import { chooseWaves, roughnessOf, type Wave } from './waveSpectrum';

const SEED = 11;
/** Real waves have sharp crests and flat troughs. 0 leaves them perfectly round. */
const SHARPNESS = 0.32;

const fragmentShader = /* glsl */ `
uniform vec4 waves[WAVES]; // whole waves across and along the tile, height, phase
uniform vec4 turned;       // tile axes to map axes, scaled to radians per metre
uniform vec2 sharpen;      // strength per metre of height, average it adds
void main() {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < WAVES; k++) {
    vec4 w = waves[k];
    float a = 6.283185307 * dot(w.xy, vUv) + w.w;
    sum += w.z * vec3(cos(a), -sin(a) * w.xy);
  }
  float lift = sharpen.x * sum.x;
  vec2 slope = vec2(dot(sum.yz, turned.xy), dot(sum.yz, turned.zw)) * max(0.25, 1.0 + 2.0 * lift);
  gl_FragColor = vec4(sum.x * (1.0 + lift) - sharpen.y, slope, dot(slope, slope));
}`;

class Tile {
  readonly target: THREE.WebGLRenderTarget;
  readonly frame = new THREE.Vector4();
  readonly roughness: number;
  private readonly painter: Painter;
  private readonly waves: Wave[];
  private readonly packed: Float32Array;
  private readonly cos: number;
  private readonly sin: number;

  constructor(readonly info: WaveTileInfo, seed: number, anisotropy: number) {
    this.waves = chooseWaves(info, seed);
    this.roughness = roughnessOf(this.waves, info.size);
    this.packed = new Float32Array(this.waves.flatMap((w) => [w.across, w.along, w.height, 0]));
    const turn = (info.turn * Math.PI) / 180;
    this.cos = Math.cos(turn);
    this.sin = Math.sin(turn);
    const perMetre = (2 * Math.PI) / info.size;
    const power = this.waves.reduce((sum, w) => sum + w.height ** 2 / 2, 0);
    const strength = (SHARPNESS / Math.sqrt(power)) * 0.5;
    this.painter = new Painter('Waves', {
      waves: { value: this.packed },
      turned: { value: new THREE.Vector4(this.cos, -this.sin, this.sin, this.cos).multiplyScalar(perMetre) },
      sharpen: { value: new THREE.Vector2(strength, strength * power) },
    }, fragmentShader, { WAVES: this.waves.length });
    this.target = new THREE.WebGLRenderTarget(info.pixels, info.pixels, {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, anisotropy,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
  }

  paint(gl: THREE.WebGLRenderer, time: number): void {
    for (let k = 0; k < this.waves.length; k++) {
      const w = this.waves[k]!;
      // kept within one turn, or the shader would run out of digits after a while
      this.packed[k * 4 + 3] = (w.phase - w.speed * time) % (2 * Math.PI);
    }
    this.painter.paint(gl, this.target);
  }

  /** Texture position = local position turned and scaled, plus where the moving origin sits inside the tile. */
  anchor(origin: FloatingOrigin): void {
    const { size } = this.info;
    const c = this.cos / size;
    const s = this.sin / size;
    const u = origin.x * c + origin.z * s;
    const v = origin.z * c - origin.x * s;
    this.frame.set(c, s, u - Math.floor(u), v - Math.floor(v));
  }

  dispose(): void {
    this.painter.dispose();
    this.target.dispose();
  }
}

export class WaveTiles {
  readonly tiles: Tile[];
  /** For the sea shader: one texture per tile, and how map positions fall on it. */
  readonly uniforms: { waveTiles: { value: THREE.Texture[] }; waveFrames: { value: THREE.Vector4[] }; allRoughness: { value: number } };

  constructor(infos: WaveTileInfo[], anisotropy: number) {
    this.tiles = infos.map((info, k) => new Tile(info, SEED + k, anisotropy));
    this.uniforms = {
      waveTiles: { value: this.tiles.map((t) => t.target.texture) },
      waveFrames: { value: this.tiles.map((t) => t.frame) },
      allRoughness: { value: this.tiles.reduce((sum, t) => sum + t.roughness, 0) },
    };
  }

  paint(gl: THREE.WebGLRenderer, time: number): void {
    for (const t of this.tiles) t.paint(gl, time);
  }

  anchor(origin: FloatingOrigin): void {
    for (const t of this.tiles) t.anchor(origin);
  }

  dispose(): void {
    for (const t of this.tiles) t.dispose();
  }
}

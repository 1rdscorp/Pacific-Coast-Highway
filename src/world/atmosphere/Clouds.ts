/**
 * Clouds. Following them through step by step costs too much to do it for every pixel of every frame. So they are painted into a round picture like that of the sky (SkyMap),
 * a few narrow strips at a time. While one picture is being painted, the sky slides from one finished picture to the next, by the same way in every frame: like that nobody sees the strips.
 */
import * as THREE from 'three';
import { deck } from '../../conditions/brightness';
import type { Weather } from '../../config/conditions';
import type { GraphicsPreset } from '../../config/graphics';
import { Painter } from '../ocean/Painter';
import { cloudShader } from './clouds.glsl';
import { cloudNoise } from './cloudNoise';
import { HILL_SHADE_GLSL, type Hills } from './Hills';
import { SKY_DIRECTION_GLSL } from './skyPlace';
import { Strips } from './Strips';

/** Low clouds: foot and top above the sea, metres, and light lost per metre where they are thickest. */
const LAYER = { foot: 1150, top: 2150, loss: 0.02 };
/** Up there the wind blows so many times faster than on the ground, and faster still at the height of the high clouds. */
const WIND = { low: 1.6, high: 5 };

export class Clouds {
  /** For shaders with CLOUD_FIELD_GLSL and HILL_SHADE_GLSL. */
  readonly field: Record<'cloudNoise' | 'cloudLayer' | 'cloudDrift' | 'cloudKinds' | 'hillMap' | 'hillFrame', THREE.IUniform>;
  /** How far the picture has come from the older one to the newer one, 0 to 1. */
  share = 1;
  /** How much of the next one has been painted. */
  private done = 0;
  private readonly pictures: THREE.WebGLRenderTarget[];
  private readonly painter: Painter;
  private readonly noise = cloudNoise();
  private readonly strips: Strips;

  constructor(hills: Hills, towards: THREE.Vector3, { size, steps, strips, shreds }: GraphicsPreset['sky']) {
    this.strips = new Strips(strips);
    this.pictures = Array.from({ length: 3 }, () => new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.field = {
      cloudNoise: { value: null }, cloudLayer: { value: new THREE.Vector4(LAYER.foot, LAYER.top, 0, LAYER.loss) }, cloudDrift: { value: new THREE.Vector4() },
      cloudKinds: { value: new THREE.Vector2() }, hillMap: { value: hills.texture() }, hillFrame: { value: hills.frame() },
    };
    this.painter = new Painter('Clouds', { ...this.field, eye: { value: new THREE.Vector3() }, towards: { value: towards } },
      `${SKY_DIRECTION_GLSL}${HILL_SHADE_GLSL}${cloudShader(steps, Math.ceil(steps / 8), shreds)}`);
  }

  get older(): THREE.Texture { return this.pictures[0]!.texture; }
  get newer(): THREE.Texture { return this.pictures[1]!.texture; }

  /** Call once per frame. `eye` is a map position. */
  follow(weather: Weather, eye: { x: number; y: number; z: number }, dt: number): void {
    const { cloudLayer, cloudDrift, cloudKinds } = this.field;
    const closed = deck(weather.clouds);
    (cloudLayer.value as THREE.Vector4).z = weather.clouds > 0 ? (0.36 + 0.55 * weather.clouds) * (1 - closed) : 0;
    (cloudKinds.value as THREE.Vector2).set(weather.highClouds, closed);
    const [east, south] = weather.wind;
    const drift = cloudDrift.value as THREE.Vector4;
    drift.x += east * WIND.low * dt;
    drift.y += south * WIND.low * dt;
    drift.z += east * WIND.high * dt;
    drift.w += south * WIND.high * dt;
    (this.painter.material.uniforms.eye!.value as THREE.Vector3).set(eye.x, eye.y, eye.z);
  }

  /** The clock has jumped, and the wind has carried the clouds on meanwhile: every hour has its own. */
  jump([east, south]: Weather['wind'], hours: number): void {
    const seconds = hours * 3600;
    (this.field.cloudDrift.value as THREE.Vector4).set(east * WIND.low * seconds, south * WIND.low * seconds, east * WIND.high * seconds, south * WIND.high * seconds);
  }

  /** Call it in every frame. The next strips, so `many` of them: one for each frame, but not in each. Or with Infinity the whole picture at once. */
  paint(gl: THREE.WebGLRenderer, many: number): void {
    const { strips, painter, pictures } = this;
    if (many) this.field.cloudNoise.value = this.noise.texture(gl);
    if (many === Infinity) {
      strips.all(gl, painter, pictures[1]!);
      [this.share, this.done] = [1, 0];
      return;
    }
    if (many && this.done === 1) { // the sky has come all the way to the newer one
      pictures.push(pictures.shift()!);
      [this.share, this.done] = [0, 0];
    }
    if (many) this.done = strips.paint(gl, painter, pictures[2]!, Math.min(many, strips.left)); // the first strip of the next one belongs into another picture
    this.share = Math.min(1, this.share + 1 / strips.count);
  }

  dispose(): void {
    for (const p of this.pictures) p.dispose();
    this.noise.dispose();
    (this.field.hillMap.value as THREE.Texture).dispose();
    this.painter.dispose();
  }
}

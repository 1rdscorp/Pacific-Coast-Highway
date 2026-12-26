/**
 * The whole sky as one round picture, seen from below: overhead is in the middle, the horizon at the rim. Everything that shows or mirrors the sky reads it: the sky
 * itself, the sea, a wet road, and the photo that lights the scene. Only what is too small for it is missing: the discs of sun and moon, and the stars.
 *
 * It is painted in two steps. The first adds up the tables of sun and moon (BodySky), each around its own point of the compass, and the faint light that the night sky has
 * of its own. The second gives every direction its colour, and lays clouds over it. The bank of fog is not in it, because that has a shape and lies close by: the sky itself looks
 * through it as everything else does, and what mirrors the sky sees an even layer of it (`skyColour`).
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../../config/graphics';
import { Painter } from '../ocean/Painter';
import type { BodySky } from './BodySky';
import type { Clouds } from './Clouds';
import { milkyWay } from './milkyWay';
import { mapShader, ringShader } from './skyMap.glsl';
import { SKY_BLOCK_COUNT, SKY_ROWS } from './skyModel';
import { Strips } from './Strips';

export { SKY_GLSL } from './skyMap.glsl';

/** Columns all around the compass in the first step. */
const COMPASS = 64;

/** What the picture is painted from, set by Atmosphere in every frame. */
export interface SkyLights {
  sunAt: THREE.Vector3; moonAt: THREE.Vector3;
  sunPower: THREE.Color; moonPower: THREE.Color;
  byMoon: boolean;
  airglow: THREE.Color;
  /** Light over the towns up the coast, and in the fourth number their direction: radians from east over south. */
  town: THREE.Vector4;
  /** Light of the Milky Way where it is brightest, and what turns a direction into one of the galaxy: x to its middle, z to its pole. */
  milkyWay: number;
  toGalaxy: THREE.Matrix3;
  /** Light that is lost between the ground and the high clouds, straight up. */
  airDepth: THREE.Vector3;
  /** Light on the shaded side of a cloud, and of a closed deck straight overhead. */
  shade: THREE.Color; deck: THREE.Color;
  /** Share of the sky that has such a deck. */
  covered: number;
  /** Fog around the eye: its brightness on average, how thick it is overhead, and the brightness of mist straight ahead (layers.ts). */
  fog: THREE.Color; fogDepth: number; mist: THREE.Color;
  /** How bright the sky can get at most in the picture. */
  glow: number;
  /** Map position of the eye. */
  eye: THREE.Vector3;
}

export class SkyMap {
  /** Pass these to any shader that includes SKY_GLSL. */
  readonly uniforms: { skyMap: { value: THREE.Texture }; skySun: { value: THREE.Vector3 }; skyFog: { value: THREE.Vector4 } };
  private readonly ring = new THREE.WebGLRenderTarget(COMPASS, SKY_ROWS * SKY_BLOCK_COUNT, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  private readonly map: THREE.WebGLRenderTarget;
  private readonly milky = milkyWay();
  private readonly ringPainter: Painter;
  private readonly mapPainter: Painter;
  private readonly parts: Strips;

  /** `towards` is the direction to the main light. */
  constructor(towards: THREE.Vector3, { size, parts }: GraphicsPreset['sky'], private readonly clouds: Clouds) {
    this.parts = new Strips(parts);
    this.map = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false });
    this.uniforms = { skyMap: { value: this.map.texture }, skySun: { value: towards }, skyFog: { value: new THREE.Vector4() } };
    this.ringPainter = new Painter('SkyRing', {
      sunOlder: { value: null }, sunNewer: { value: null }, moonOlder: { value: null }, moonNewer: { value: null }, shares: { value: new THREE.Vector2() },
      sunAt: { value: null }, moonAt: { value: null }, sunPower: { value: null }, moonPower: { value: null }, byMoon: { value: 0 }, airglow: { value: null }, town: { value: null },
    }, ringShader);
    this.mapPainter = new Painter('SkyMap', {
      ...clouds.field, cloudsOlder: { value: null }, cloudsNewer: { value: null }, cloudsShare: { value: 1 }, ring: { value: this.ring.texture }, mainAt: { value: towards },
      milkyMap: { value: null }, milkyWay: { value: 0 }, toGalaxy: { value: null }, eye: { value: null }, airDepth: { value: null }, shade: { value: null }, deck: { value: null }, mist: { value: null }, glow: { value: 1 },
    }, mapShader);
  }

  /** Call it in every frame. Paints the next parts of the picture, so `many` of them. */
  paint(gl: THREE.WebGLRenderer, sun: BodySky, moon: BodySky, lights: SkyLights, many: number): void {
    this.uniforms.skyFog.value.set(lights.fog.r, lights.fog.g, lights.fog.b, lights.fogDepth);
    if (!many) return;
    const ring = this.ringPainter.material.uniforms;
    [ring.sunOlder!.value, ring.sunNewer!.value] = sun.textures;
    [ring.moonOlder!.value, ring.moonNewer!.value] = moon.textures;
    (ring.shares!.value as THREE.Vector2).set(sun.share, moon.share);
    for (const name of ['sunAt', 'moonAt', 'sunPower', 'moonPower', 'airglow', 'town'] as const) ring[name]!.value = lights[name];
    ring.byMoon!.value = Number(lights.byMoon);
    this.ringPainter.paint(gl, this.ring);
    const { clouds, mapPainter: { material: { uniforms: map } } } = this;
    [map.cloudsOlder!.value, map.cloudsNewer!.value, map.cloudsShare!.value] = [clouds.older, clouds.newer, clouds.share];
    map.milkyMap!.value = this.milky.texture(gl);
    for (const name of ['eye', 'airDepth', 'shade', 'deck', 'mist', 'glow', 'milkyWay', 'toGalaxy'] as const) map[name]!.value = lights[name];
    this.parts.paint(gl, this.mapPainter, this.map, many);
  }

  dispose(): void {
    for (const thing of [this.ring, this.map, this.milky, this.ringPainter, this.mapPainter]) thing.dispose();
  }
}

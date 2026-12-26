/**
 * Where the sun shines, for miles around: a picture of the land from above that tells how much of its light (or the moon's) hills, clouds and fog let through.
 *
 * The shadow pictures of SunShadows end a few hundred metres from the camera, and know nothing of what stands more than a kilometre away. But at seven in the morning the road
 * lies in the shade of hills two miles off, and the sun climbs down their slopes as it rises. So every place on this picture knows the height above which it is in the sun:
 * what is higher shines, what is lower lies in the shade. And on a fair day the shadows of clouds drift over land and sea.
 *
 * Where there are no shadow pictures (Low), the land close by throws its shade as well: LandShade.ts. That is another layer, which `sunReaches` asks at the same time.
 *
 * Every material of three.js that has haze asks it, by itself. A shader of your own calls `sunReaches`, multiplies Atmosphere.sunlight by it, and lists `shadeUniforms`.
 */
import * as THREE from 'three';
import { Painter } from '../ocean/Painter';
import { CLOUD_FIELD_GLSL } from './clouds.glsl';
import type { Clouds } from './Clouds';
import { HAZE_GLSL, hazeUniforms } from './haze';
import { HILL_SHADE_GLSL } from './Hills';
import { LAYERS, type Overhead, PERIOD, PLACE_GLSL } from './overhead';
import { Strips } from './Strips';

/** From so far away on, everything is in the sun: metres from where it begins to where it is so. */
const ENDS = [14_000, 16_000] as const;
/** Further than this in one frame is a jump, metres. */
const JUMP = 400;
/** Veils of rain: after so many metres their patterns repeat, and how much they differ. */
const VEILS = { broad: 11_000, fine: 4500, much: 6 };
/** The shade of the land close by reaches this far from the camera, metres, and ends little by little over the last share of that. Further away only the ground itself knows of it (terrain/openShader.ts). */
export const LAND_REACH = 215;
export const TAKES_OVER = 0.72;

/**
 * `sunReaches(place)`: share of the light of the sun or the moon that hills far away, clouds and fog let through to a local position. In the picture, red is the share that
 * clouds let through, blue the height in metres above which hills are not in the way, and alpha by how many metres up and down that edge is soft. Green belongs to the rain (haze.ts):
 * how much of it falls there, compared with the average.
 */
export const SHADE_GLSL = /* glsl */ `
${HAZE_GLSL}
#ifndef SUN_REACHES
#define SUN_REACHES
float sunReaches(vec3 place) {
  vec4 shade = textureLod(overhead[0], vec3((place.xz + overheadFrame.xy) / ${PERIOD.far.toFixed(1)}, ${LAYERS.shade.toFixed(1)}), 0.0);
  vec2 off = abs(place.xz - cameraPosition.xz);
  float near = overheadFrame.w * clamp((${ENDS[1].toFixed(1)} - max(off.x, off.y)) / ${(ENDS[1] - ENDS[0]).toFixed(1)}, 0.0, 1.0);
  float sun = mix(1.0, shade.r * smoothstep(shade.b - shade.a, shade.b + shade.a, place.y), near) * bankLets(place);
  if (LAND_CLOSE_BY && sun > 0.0) {
    vec2 land = textureLod(overhead[0], vec3((place.xz + overheadFrame.xy) / ${PERIOD.land.toFixed(1)}, ${LAYERS.land.toFixed(1)}), 0.0).rg;
    float further = smoothstep(${(TAKES_OVER * LAND_REACH).toFixed(1)}, ${LAND_REACH.toFixed(1)}, distance(place, cameraPosition));
    sun *= mix(smoothstep(land.r - land.g, land.r + land.g, place.y - overheadFrame.z), 1.0, further);
  }
  return sun;
}
#endif`;

/** Haze and shade share their pictures. */
export const shadeUniforms = hazeUniforms;

const fragmentShader = /* glsl */ `
${HILL_SHADE_GLSL}
${CLOUD_FIELD_GLSL}
${PLACE_GLSL}
uniform vec3 towards; // to the sun or the moon
/** Rain falls in veils that hang from the clouds and drift along with them. */
float rainVeil(vec2 place) {
  vec2 at = place - cloudDrift.xy;
  float broad = cloudShape(vec3(at / ${VEILS.broad.toFixed(1)}, 0.61), ${VEILS.broad.toFixed(1)}, size.y).a;
  float fine = cloudShape(vec3(at / ${VEILS.fine.toFixed(1)}, 0.17), ${VEILS.fine.toFixed(1)}, size.y).a;
  return clamp(1.0 + ${VEILS.much.toFixed(1)} * (0.65 * broad + 0.35 * fine - 0.5), 0.15, 2.6);
}
void main() {
  vec2 place = placeHere();
  gl_FragColor = vec4(cloudShade(place, max(hillHeight(place, 0.0), 0.0), towards, size.y), rainVeil(place), hillShade(place, towards));
}`;

export class ShadeMap {
  private readonly painter: Painter;
  private readonly at = new THREE.Vector2(Infinity, 0);
  private readonly strips: Strips;

  /** `towards` is the direction to the main light. */
  constructor(clouds: Clouds, towards: THREE.Vector3, private readonly overhead: Overhead, strips: number) {
    this.strips = new Strips(strips);
    this.painter = new Painter('ShadeMap', {
      ...clouds.field, middle: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2(overhead.size, PERIOD.far / overhead.size) }, towards: { value: towards },
    }, fragmentShader);
  }

  /** Call it in every frame. Paints the next strips, so `many` of them, or with Infinity all of it at once, as after a jump. `eye` is a map position. */
  paint(gl: THREE.WebGLRenderer, eye: { x: number; z: number }, many: number): void {
    const { overhead: { target, size }, at, painter } = this;
    const far = Math.hypot(eye.x - at.x, eye.z - at.y) > JUMP;
    at.set(eye.x, eye.z);
    (painter.material.uniforms.middle!.value as THREE.Vector2).set(eye.x, eye.z).multiplyScalar(size / PERIOD.far);
    if (many === Infinity || far) this.strips.all(gl, painter, target, LAYERS.shade);
    else this.strips.paint(gl, painter, target, many, LAYERS.shade);
  }

  dispose(): void {
    this.painter.dispose();
  }
}

// ---------------------------------------------------------------- every material with haze asks for the shade where three.js adds the light of the sun
const chunks = THREE.ShaderChunk as Record<string, string>;
function patch(chunk: string, from: string, to: string): void {
  const before = chunks[chunk]!;
  chunks[chunk] = before.replace(from, to);
  if (chunks[chunk] === before) throw new Error(`three.js r${THREE.REVISION} changed its ${chunk}; ShadeMap.ts needs a look`);
}
patch('lights_pars_begin', '#if NUM_SUN_LIGHTS > 0', `#if defined( USE_FOG ) && NUM_SUN_LIGHTS > 0
  ${SHADE_GLSL}
#endif
#if NUM_SUN_LIGHTS > 0`);
patch('lights_fragment_begin', 'getSunLightInfo( sunLight, directLight );', `getSunLightInfo( sunLight, directLight );
    #ifdef USE_FOG
      directLight.color *= sunReaches( cameraPosition + vHazeRay );
    #endif`);

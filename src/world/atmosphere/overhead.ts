/**
 * Pictures of the land from above that every material can read: where hills and clouds keep the sun away (ShadeMap.ts), and where the bank of fog lies
 * (FogMap.ts), with a pattern of small wisps that never changes. Low has one more, for the shade of the land close by (LandShade.ts). They are the layers of one texture, so that
 * all of them together take one of the few places that a material has for textures.
 *
 * The pictures go round and round. Each repeats after a number of miles, and each of its pixels stands for the nearest place that it can stand for. So nothing
 * has to be moved when the camera drives on. They are painted in narrow strips, a few in every frame.
 */
import * as THREE from 'three';
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';
import { SHARED_PICTURES } from '../../render/sharedPictures';

/** The layers, and the metres after which each repeats: multiples of the steps in which the origin moves (core/origin.ts). */
export const LAYERS = { shade: 0, farFog: 1, nearFog: 2, wisps: 3, land: 4 } as const;
export const PERIOD = { far: 32_768, near: 8192, wisps: 1024, land: 512 } as const;

/** An object that three.js does not copy for every material, as it does with textures and lists of them. In a shader it is a list of one. */
const picture: { 0: THREE.Texture | null; length: 1 } = { 0: null, length: 1 };
/** Stands for the level of a layer that is not there, metres. */
const NONE = -1e6;
/**
 * From a local position to one on the map: offset (xy). Then the level from which the heights in the layer of the land close by are counted, metres, or NONE. The last number is 1 while there is a
 * picture.
 */
const { overheadFrame: frame } = sharedNumbers;
/** One object shared by reference, so a change reaches all materials at once. */
export const overheadUniforms = { overhead: { value: picture } };

export const OVERHEAD_GLSL = /* glsl */ `
#ifndef OVERHEAD
#define OVERHEAD
${SHARED_PICTURES}
${SHARED_GLSL}
#define LAND_CLOSE_BY (overheadFrame.z > ${(NONE / 2).toFixed(1)}) // there is a layer for its shade
#endif`;

/**
 * For a shader that paints one of the layers: the map position that this pixel stands for. `middle` is that of the camera in pixels, `size` the pixels along
 * each side and the metres per pixel.
 */
export const PLACE_GLSL = /* glsl */ `
uniform vec2 middle;
uniform vec2 size;
vec2 placeHere() {
  vec2 pixel = floor(gl_FragCoord.xy);
  return (pixel + size.x * round((middle - pixel) / size.x) + 0.5) * size.y;
}`;

/** The texture. `size` is the width of every layer in pixels, and `land` whether there is one for the shade of the land close by. */
export class Overhead {
  readonly target: THREE.WebGLArrayRenderTarget;

  constructor(readonly size: number, land = false) {
    this.target = new THREE.WebGLArrayRenderTarget(size, size, land ? 5 : 4, {
      type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      magFilter: THREE.LinearFilter, // which is not a matter of course for a texture with layers
    });
    const { texture } = this.target;
    texture.renderTarget = this.target; // for SharedPictures; three.js notes that itself, but not for targets with layers
    picture[0] = texture;
    frame[2] = NONE;
  }

  /** The place of the origin of local coordinates on the map. */
  set origin({ x, z }: { x: number; z: number }) {
    frame.set([x, z]);
    frame[3] = 1;
  }

  /** From which height the numbers in the layer of the land close by are counted, metres. */
  set level(metres: number) {
    frame[2] = metres;
  }

  dispose(): void {
    if (picture[0] === this.target.texture) {
      picture[0] = null;
      frame.set([0, 0, NONE, 0]);
    }
    this.target.dispose();
  }
}

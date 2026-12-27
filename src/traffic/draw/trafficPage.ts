/**
 * All that the graphics card has to know about the vehicles of traffic: one small picture, a row for each vehicle, which is filled and sent once per frame. Shaders look up in it where a vehicle is and
 * what it does. So nothing else has to be sent for them, in however many pictures of a frame they are: the main view, the shadows, the mirrors.
 *
 * A vehicle that goes over from one level of detail to another has two more rows, one for each of them (TrafficView.ts).
 */
import * as THREE from 'three';
import { MOST_VEHICLES } from '../types';

/** Most rows: one for each vehicle, and for a few at a time two more. */
export const ROWS = MOST_VEHICLES + 12;
/**
 * What the pixels of a row hold:
 *   0 to 2  the place, as the first three rows of its matrix
 *   3       paint, and the first four characters on its plate (plates.ts)
 *   4       radians: turn of the wheels, steering to the left, roll to the right, pitch with the nose down
 *   5       how much of it is there (FADE_GLSL), how far spokes and the disc behind them have become one colour, 1 if somebody sits in it, and how the ground under its wheels is twisted, radians per metre
 *           (types.ts); LEANS_ALL: everything leans together about the road, wheels too: a motorcycle
 *   6       the other characters on the plate; width, length and strength of the soft shade on the road
 *   7 to 9  how bright its lamps are, one number for each kind (LAMP in trafficShape.ts). There is no kind 0: in its place stands how far the middle of the shade is in front of the origin, metres. And the
 *           third number of the last one is which of so many LOOKS it has
 */
const PIXELS = 10;
/** Where the numbers of a kind begin in a row. */
export const AT = { place: 0, paint: 12, plate: 15, wheels: 16, roll: 18, there: 20, blur: 21, occupied: 22, twist: 23, plateEnd: 24, shade: 25, shadeAhead: 28, lamps: 28, look: 38 } as const;
/**
 * Vehicles of a kind differ in small things by their numbers (VARIED_GLSL in trafficMaterial.ts). Those that come along together have numbers in a row, so it is no two neighbours who are twins. This can be
 * divided by all numbers up to 4, and by 7.
 */
export const LOOKS = 84;
export const WIDE = PIXELS * 4;
/** Far below anything that the twist of the ground can be. */
export const LEANS_ALL = -9;

export const trafficUniforms = { trafficPage: { value: null as THREE.DataTexture | null } };

export const PAGE_GLSL = /* glsl */ `
uniform highp sampler2D trafficPage;
vec4 pageOf(int row, int pixel) { return texelFetch(trafficPage, ivec2(pixel, row), 0); }
mat4 placeOf(int row) { return transpose(mat4(pageOf(row, 0), pageOf(row, 1), pageOf(row, 2), vec4(0.0, 0.0, 0.0, 1.0))); }
`;

export class TrafficPage {
  readonly numbers = new Float32Array(ROWS * WIDE);
  private readonly picture = new THREE.DataTexture(this.numbers, PIXELS, ROWS, THREE.RGBAFormat, THREE.FloatType);

  constructor() {
    this.picture.needsUpdate = true;
    trafficUniforms.trafficPage.value = this.picture;
  }

  /** When all rows of this frame are filled. */
  send(): void {
    this.picture.needsUpdate = true;
  }

  dispose(): void {
    this.picture.dispose();
    if (trafficUniforms.trafficPage.value === this.picture) trafficUniforms.trafficPage.value = null;
  }
}

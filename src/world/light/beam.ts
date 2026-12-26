/**
 * How bright a headlight shines in which direction: a formula for a modern lamp as it is sold in the United States. The low beam ends sharply at the horizon,
 * a little lower on the left, where others come towards you. It was fitted to the median of measured lamps, keeps all limits of the American rule for
 * headlamps (FMVSS 108, tables XVIII and XIX), and reaches as far as good lamps do in the tests of the insurers (IIHS). tests/unit/beam.test.ts checks all
 * that.
 *
 * Shaders read it from a small picture, over the tangents of the angles. Its corners lie far out, where there is no light any more, and most of its pixels
 * where the edge of the beam is.
 */
import * as THREE from 'three';

/** Candela of one lamp: its low beam, and what the high beam adds to that. */
export interface Candela { low: number; more: number }

const bell = (t: number): number => Math.exp(-0.5 * t * t);
const DEGREES = 180 / Math.PI;

/** `h` and `v` are degrees to the right of the axis of the lamp, as its driver sees it, and up. */
export function beam(h: number, v: number): Candela {
  const edge = -0.02 - 0.44 / (1 + Math.exp((h - 0.1) / 0.35)); // the cut-off, lower on the left
  const below = 1 / (1 + Math.exp(Math.min(40, Math.max(-40, (v - edge) / 0.14))));
  const spot = 21_000 * bell((h - 1.6) / (h < 1.6 ? 2.2 : 3.4)) * bell(Math.min(v + 0.5, 0) / 0.95);
  const spread = 9200 * bell((h - 1) / (h < 1 ? 6.4 : 7.5)) * bell(Math.min(v + 1, 0) / 1.9);
  const wide = 3700 * Math.exp(-((Math.abs(h) / 25) ** 3)) * Math.exp(-((Math.min(v + 2, 0) / 5) ** 2));
  const up = Math.max(v, 0);
  const stray = 600 * bell((h - 2) / 9) * Math.exp(-up / 2.6) + 60 * bell(h / 30) * Math.exp(-up / 6); // what lights signs
  return {
    low: below * (spot + spread + wide) + (1 - below) * stray,
    // far down the road, and wide enough to show the slopes beside it
    more: 41_000 * bell(Math.hypot(h / 2.7, v / 1.5)) + 13_000 * bell(Math.hypot(h / 9.5, v / (v > 0 ? 3.6 : 2))),
  };
}

/** Pixels of the picture, and the tangents at its edges: 60 degrees to either side, 20 up and down. */
const PIXELS = 128;
export const EDGE = { aside: Math.tan(60 / DEGREES), up: Math.tan(20 / DEGREES) };
/** The numbers in the picture are thousands of candela. */
export const IN_PICTURE = 1000;

/** The tangent that belongs to a place on the picture, 0 to 1 from edge to edge. The shader goes the other way: `headlight` in lampShader.ts. */
const tangent = (at: number, edge: number): number => (2 * at - 1) * Math.abs(2 * at - 1) * edge;

/** Red is the low beam, and green what the high beam adds. */
export function beamPicture(): THREE.DataTexture {
  const data = new Uint16Array(PIXELS * PIXELS * 2);
  for (let j = 0, k = 0; j < PIXELS; j++) {
    for (let i = 0; i < PIXELS; i++) {
      const h = Math.atan(tangent((i + 0.5) / PIXELS, EDGE.aside));
      // `up` is measured along the axis, like a place on a wall: in the corners the way there is longer
      const v = Math.atan(tangent((j + 0.5) / PIXELS, EDGE.up) * Math.cos(h));
      const { low, more } = beam(h * DEGREES, v * DEGREES);
      data[k++] = THREE.DataUtils.toHalfFloat(low / IN_PICTURE);
      data[k++] = THREE.DataUtils.toHalfFloat(more / IN_PICTURE);
    }
  }
  const picture = new THREE.DataTexture(data, PIXELS, PIXELS, THREE.RGFormat, THREE.HalfFloatType);
  picture.name = 'headlight beam';
  picture.minFilter = picture.magFilter = THREE.LinearFilter;
  picture.needsUpdate = true;
  return picture;
}

/** Candela of one lamp towards a place that lies so many metres to the right, up and ahead of it. `high` is the share of the high beam, 0 to 1. */
export function towards(right: number, up: number, ahead: number, high: number): number {
  if (ahead <= 0) return 0;
  const { low, more } = beam(Math.atan2(right, ahead) * DEGREES, Math.atan2(up, Math.hypot(right, ahead)) * DEGREES);
  return low + high * more;
}

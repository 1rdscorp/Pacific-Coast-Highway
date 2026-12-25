// Names on the car: brand and model in metal letters, the badge, and the license plates.
import { extrude, put } from '../lib.mjs';
import { evenly } from '../shared/curves.mjs';
import { laid, letters } from '../shared/letters.mjs';
import * as PLATE from '../shared/plate.mjs';
import { onNose, onTail } from './fittings.mjs';
import { STYLES } from './zones.mjs';

/** Invented names. Change them here and run `npm run models -- sedan`. The plate has room for 7 characters. */
const NAMES = { brand: 'DOVEMONT', model: 'WHIMBREL', plate: 'PCH1937', slogan: 'THE COAST ROAD' };

/** Where the license plates hang: middle, and how far they lean back (radians). */
const PLATES = { rear: [[0, 0.7935, -2.394], 0.04], front: [[0, 0.437, 2.362], 0.02] };

/**
 * The badge of the brand, `width` meters wide and facing +z: a long bar (the road) with a half-disc standing on its left half
 * (the hill, "mont") and another hanging from its right half (the bay). The three do not touch.
 */
export function badge(width, thick = 0.003) {
  const [RADIUS, OUT, GAP, BAR] = [0.22, 0.26, 0.04, 0.08]; // shares of the width; OUT is from the middle to that of a half-disc
  const arc = (from) => evenly(from, from + Math.PI, 12).map((a) => [Math.cos(a) * RADIUS, Math.sin(a) * RADIUS]);
  const hill = arc(0).map(([x, y]) => [x - OUT, y + GAP + BAR / 2]);
  const bay = arc(Math.PI).map(([x, y]) => [x + OUT, y - GAP - BAR / 2]);
  const road = [[-0.5, -BAR / 2], [0.5, -BAR / 2], [0.5, BAR / 2], [-0.5, BAR / 2]];
  return [hill, bay, road].map((shape) => extrude(shape.map(([x, y]) => [x * width, y * width]), thick));
}

/** Badge on nose and trunk lid, brand in the black band between the tail lamps, model name low on the right. */
export const lettering = () => [
  ...laid(badge(0.11), onTail, 0, 0.983, 0),
  ...laid(badge(0.095), onNose, 0, 0.625, 0),
  ...laid([letters(NAMES.brand, 0.0135, 0.75)], onTail, 0, 0.8908, 0.0015 - STYLES.lampback.depth),
  ...laid([letters(NAMES.model, 0.0205, 0.12)], onTail, -0.43, 0.738, 0.0015),
];

/** The picture on the plates, for picture(), and its size in pixels. */
export const platePicture = () => PLATE.platePicture(NAMES.plate, NAMES.slogan);
export const PIXELS = PLATE.PLATE.pixels;

export function plates() {
  const { front, rear } = PLATES;
  return [put(PLATE.plate(), ...front[0], -front[1]), put(PLATE.plate(), ...rear[0], rear[1], Math.PI)];
}

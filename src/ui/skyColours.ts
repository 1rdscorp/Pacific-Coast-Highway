/** The colours of the sky over the sea through a whole day, for the band under the clock. */
import { sunAt, type Spot } from '../conditions/sunPath';

type Colour = readonly [red: number, green: number, blue: number];

/** By the height of the sun, degrees: high up in the sky, and at the horizon below the sun. Read from pictures of the game itself in clear weather. */
const SKY: readonly (readonly [sun: number, high: Colour, low: Colour])[] = [
  [-18, [13, 19, 33], [26, 33, 47]], [-14, [15, 21, 36], [62, 68, 76]], [-11.6, [26, 35, 55], [160, 158, 112]], [-9.3, [62, 80, 118], [204, 190, 112]],
  [-6.9, [96, 122, 169], [209, 190, 111]], [-4.4, [111, 133, 177], [214, 172, 100]], [-1.7, [120, 135, 167], [238, 172, 92]], [1, [118, 142, 172], [255, 204, 100]],
  [3.6, [126, 154, 190], [255, 226, 135]], [6.3, [131, 163, 208], [253, 236, 173]], [12, [140, 170, 216], [248, 248, 236]], [23.7, [130, 158, 204], [236, 243, 248]],
  [35.6, [98, 129, 184], [214, 224, 236]], [47.7, [91, 120, 174], [186, 202, 220]], [90, [82, 109, 162], [150, 172, 200]],
];

/** Every so many hours the band gets its own colour. */
const STEP = 0.25;

export function skyAt(spot: Spot, hours: number): { high: Colour; low: Colour } {
  const height = (Math.asin(sunAt(spot, hours).y) * 180) / Math.PI;
  const k = Math.min(SKY.length - 1, Math.max(1, SKY.findIndex(([sun]) => sun > height)));
  const [[from, ...a], [to, ...b]] = [SKY[k - 1]!, SKY[k]!];
  const share = Math.min(1, Math.max(0, (height - from) / (to - from)));
  const between = (one: Colour, other: Colour): Colour => [0, 1, 2].map((c) => Math.round(one[c]! + (other[c]! - one[c]!) * share)) as unknown as Colour;
  return { high: between(a[0], b[0]), low: between(a[1], b[1]) };
}

/** From midnight on the left to midnight on the right, for the stylesheet. */
export function skyBand(spot: Spot, part: 'high' | 'low'): string {
  const stops = Array.from({ length: 24 / STEP + 1 }, (_, k) => `rgb(${skyAt(spot, k * STEP)[part].join(' ')})`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

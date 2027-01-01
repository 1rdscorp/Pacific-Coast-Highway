/** The bodywork of a vehicle as a few plain boxes that overlap: for signs that it hits, and for the shade and the dust around it. */
import type { Wheel } from './parts/Wheel';
import type { Box } from './Vehicle';

/** A box from one height, and from one place along the vehicle, to another. */
export const box = (width: number, [y0, y1]: [number, number], [z0, z1]: [number, number], x = 0): Box =>
  ({ x, y: (y0 + y1) / 2, z: (z0 + z1) / 2, width, height: y1 - y0, length: z1 - z0 });

/** Into the frame of a body, whose origin is its centre of mass: that is so high above y = 0, on which the boxes stand, and their own origin is so far ahead of it. */
export const into = (boxes: readonly Box[], height: number, ahead: number): Box[] => boxes.map((b) => ({ ...b, y: b.y - height, z: b.z + ahead }));

/** A box around each tyre or pair of tyres. */
export const wheelBoxes = (wheels: readonly Wheel[]): Box[] => wheels.map(({ spec: { x, y, z, radius, width, dual = 0 } }) =>
  ({ x, y, z, width: width + dual, height: 2 * radius, length: 2 * radius }));

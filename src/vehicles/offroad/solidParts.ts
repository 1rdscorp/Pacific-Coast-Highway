/** The solid body of a 4x4. A single hull around it would fill the room between its wheels, and rest on a rock before they do: so it is made of several, each from cross sections along the vehicle. */

/** A cross section: metres ahead of the middle between the axles, half its width, and its lower and upper edge above the ground. */
export type Cut = readonly [ahead: number, half: number, low: number, high: number];

export interface SolidPart {
  /** x, y, z, x, y, z..., standing on y = 0 half way between the axles. */
  readonly points: Float32Array;
  /** Friction of its own, for plates that are made to slide. */
  readonly friction?: number;
}

/** The hull of some cross sections. `top`: how much narrower it is at the upper edge, as a share. */
export function solid(cuts: readonly Cut[], { top = 1, friction }: { top?: number; friction?: number } = {}): SolidPart {
  const points = cuts.flatMap(([z, half, low, high]) => [1, -1].flatMap((side) => [side * half, low, z, side * half * top, high, z]));
  return { points: new Float32Array(points), ...(friction === undefined ? {} : { friction }) };
}

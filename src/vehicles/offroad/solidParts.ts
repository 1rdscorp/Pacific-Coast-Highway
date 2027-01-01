/** The solid body of a 4x4. A single hull around it would fill the room between its wheels, and rest on a rock before they do: so it is made of several, each from cross sections along the vehicle. */

/** A cross section: metres ahead of the middle between the axles, half its width, and its lower and upper edge above the ground. */
export type Cut = readonly [ahead: number, half: number, low: number, high: number];

export interface SolidPart {
  /** x, y, z, x, y, z..., standing on y = 0 half way between the axles. */
  readonly points: Float32Array;
  /** Made of steel, to come down on rock and slide over it: SkidPlates.ts. */
  readonly steel?: boolean;
  /** It is the housing of this axle and goes up and down with it, so far to the left of the middle, metres. */
  readonly axle?: 'front' | 'rear';
  readonly aside?: number;
}

/** The hull of some cross sections. `top`: how much narrower it is at the upper edge, as a share. */
export function solid(cuts: readonly Cut[], { top = 1, steel = false }: { top?: number; steel?: boolean } = {}): SolidPart {
  const points = cuts.flatMap(([z, half, low, high]) => [1, -1].flatMap((side) => [side * half, low, z, side * half * top, high, z]));
  return { points: new Float32Array(points), ...(steel ? { steel } : {}) };
}

/**
 * The differential in the housing of a beam axle: the lowest place of a 4x4. Round below and before, so that it climbs over a rock. `ahead`: where the axle is; `hub`: how high; `low`: how high its
 * lowest place.
 */
export function housing(axle: 'front' | 'rear', { ahead, hub, low, aside = 0 }: { ahead: number; hub: number; low: number; aside?: number }): SolidPart {
  const points: number[] = [];
  const deep = hub - low;
  for (const [angle, half] of [[0, 0.09], [0.5, 0.11], [1, 0.11], [Math.PI / 2, 0.12], [Math.PI - 1, 0.11], [Math.PI - 0.5, 0.11], [Math.PI, 0.09]] as const) {
    for (const side of [1, -1]) points.push(aside + side * half, hub - deep * Math.sin(angle), ahead + deep * Math.cos(angle) * 1.15);
  }
  return { points: new Float32Array(points), steel: true, axle, aside };
}

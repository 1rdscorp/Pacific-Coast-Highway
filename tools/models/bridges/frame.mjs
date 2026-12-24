// Turns "u metres along, d metres right, h metres above the road" into model coordinates that follow
// the real curve, grade and banking of the deck.
export const DECK_HALF = 4.2; // half of the 27.6 ft the 1930s decks measure edge to edge
export const KERB = 3.66; // kerb face from the centreline

export function bridgeFrame(road, info) {
  const o = road.at(info.origin);
  const c = { x: o.x, y: road.height(info.origin, 0), z: o.z, tx: o.tx, tz: o.tz };
  const toModel = (x, y, z) => {
    const dx = x - c.x;
    const dz = z - c.z;
    return [dx * c.tz - dz * c.tx, y - c.y, dx * c.tx + dz * c.tz];
  };
  const along = (heights, u) => {
    const i = Math.min(Math.max((info.origin + u - info.s0) / road.spacing, 0), heights.length - 1);
    const k = Math.min(Math.floor(i), heights.length - 2);
    return heights[k] + (heights[k + 1] - heights[k]) * (i - k) - c.y;
  };
  const groundAt = (u) => along(info.ground, u);
  return {
    /** A point on or below the deck, tilted with the banking. */
    at(u, d, h) {
      const p = road.at(info.origin + u);
      const surface = road.height(info.origin + u, d);
      return toModel(p.x - p.tz * d, surface + h, p.z + p.tx * d);
    },
    /** Same place along the deck, but `depth` below the centreline height: for things that stand plumb. */
    plumb(u, d, depth) {
      const p = road.at(info.origin + u);
      return toModel(p.x - p.tz * d, p.y - depth, p.z + p.tx * d);
    },
    /** Model height of the ground under the centreline. */
    groundAt,
    /** Model height that everything standing on the ground at `u` has to reach: a metre below the lowest ground across the bridge. */
    footAt: (u) => along(info.low, u) - 1,
    /** Bottom corners of everything that stands on the ground, for the tests. */
    feet: [],
    /** Direction of travel in the model, as an angle about +Y (0 = +Z). */
    yaw(u) {
      const a = this.plumb(u - 0.5, 0, 0);
      const b = this.plumb(u + 0.5, 0, 0);
      return Math.atan2(b[0] - a[0], b[2] - a[2]);
    },
  };
}

/** Evenly spaced values from a to b, no further apart than `step`, both ends included. */
export function steps(a, b, step) {
  const n = Math.max(1, Math.ceil((b - a) / step));
  return Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
}

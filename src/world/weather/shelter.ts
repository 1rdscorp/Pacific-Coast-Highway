/** Where a bridge keeps the rain off. */
import type { RoadPath } from '../../map/RoadPath';

/** Looking for a bridge: so far to the side of the road, and so far below its deck, metres. */
const BRIDGE = { reach: 20, below: 1.5 };

/** The deck of a bridge right above a place on the map: where along the road that is, and how high, metres. Null under the open sky. */
export function deckAbove(road: RoadPath, x: number, y: number, z: number): { s: number; height: number } | null {
  const at = road.locate(x, z, BRIDGE.reach);
  if (!at || !road.isBridge(at.s) || Math.abs(at.d) > road.edge(at.s, at.d)) return null;
  const height = road.height(at.s, at.d);
  return y > height - BRIDGE.below ? null : { s: at.s, height };
}

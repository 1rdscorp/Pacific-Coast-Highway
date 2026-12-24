/** Where the road runs over bridges, as a distance. Gives the crisp line between asphalt and deck. */
import { clamp, lerp } from '../../core/math';
import type { RoadPath } from '../../map/RoadPath';

const cache = new WeakMap<RoadPath, Float32Array>();

/** Metres from the nearest end of a bridge: positive on its deck, negative on the way to it, 0 at the joint. */
export function deckDistance(road: RoadPath, s: number): number {
  let at = cache.get(road);
  if (!at) cache.set(road, (at = measure(road)));
  const f = clamp(s / road.spacing, 0, road.count - 1);
  const i = Math.min(Math.floor(f), road.count - 2);
  return lerp(at[i]!, at[i + 1]!, f - i);
}

function measure(road: RoadPath): Float32Array {
  const deck = road.ch.bridge;
  const n = road.count;
  const out = new Float32Array(n).fill(1e6);
  // the ends are the first and last stations flagged as bridge; walk away from them both ways
  for (let i = 0; i < n; i++) {
    const end = deck[i]! > 0.5 && !(deck[i - 1]! > 0.5 && deck[i + 1]! > 0.5);
    out[i] = end ? 0 : i > 0 ? out[i - 1]! + road.spacing : 1e6;
  }
  for (let i = n - 2; i >= 0; i--) out[i] = Math.min(out[i]!, out[i + 1]! + road.spacing);
  for (let i = 0; i < n; i++) if (deck[i]! < 0.5) out[i] = -out[i]!;
  return out;
}

/** Works out how fast auto-drive may go at every point of the road, for one direction of travel. */
import { PHYSICS } from '../config/physics';
import { MPS_TO_MPH } from '../core/math';
import type { RoadPath, RoadPoint } from '../map/RoadPath';

/**
 * One speed in m/s per road station: the posted limit, less in bends, and falling early enough before
 * every slow place that gentle braking is all it takes. Zero near the end of the map.
 */
export function planSpeeds(road: RoadPath, direction: 1 | -1): Float32Array {
  const { cornering, braking, stopBeforeEnd } = PHYSICS.autopilot;
  const n = road.count;
  const speeds = new Float32Array(n);
  const p = {} as RoadPoint;
  const end = direction > 0 ? road.length - stopBeforeEnd : stopBeforeEnd;
  for (let i = 0; i < n; i++) {
    const s = i * road.spacing;
    const bend = Math.sqrt(cornering / Math.max(Math.abs(road.at(s, p).curvature), 1e-5));
    speeds[i] = (end - s) * direction <= 0 ? 0 : Math.min(road.ch.limit[i]! / MPS_TO_MPH, bend);
  }
  // walk back from the far end, so that each place already knows how slow the road ahead is
  const first = direction > 0 ? n - 2 : 1;
  for (let i = first; i >= 0 && i < n; i -= direction) {
    speeds[i] = Math.min(speeds[i]!, Math.sqrt(speeds[i + direction]! ** 2 + 2 * braking * road.spacing));
  }
  return speeds;
}

/** Works out how fast auto-drive may go at every point of the road, for one direction of travel. */
import { PHYSICS } from '../config/physics';
import { MPS_TO_MPH } from '../core/math';
import type { RoadPath, RoadPoint } from '../map/RoadPath';
import type { Manner } from './Autopilot';

/**
 * One speed in m/s per road station: the posted limit, less in bends, still less where the lane falls to the outside of the
 * bend, and falling early enough before every slow place that gentle braking is all it takes. Zero near the end of the map.
 */
export function planSpeeds(road: RoadPath, direction: 1 | -1, { cornering, withBank, braking, stopBeforeEnd }: Manner): Float32Array {
  const n = road.count;
  const speeds = new Float32Array(n);
  const p = {} as RoadPoint;
  const end = direction > 0 ? road.length - stopBeforeEnd : stopBeforeEnd;
  for (let i = 0; i < n; i++) {
    const s = i * road.spacing;
    const bend = road.at(s, p).curvature * direction;
    /** What the slope of the lane adds to the pull of the bend, m/s^2. */
    const adverse = PHYSICS.world.gravity * road.value(direction > 0 ? 'slope_r' : 'slope_l', s) * Math.sign(bend);
    const pull = Math.max(Math.min(cornering, withBank - adverse), cornering / 4);
    speeds[i] = (end - s) * direction <= 0 ? 0 : Math.min(road.ch.limit[i]! / MPS_TO_MPH, Math.sqrt(pull / Math.max(Math.abs(bend), 1e-5)));
  }
  // walk back from the far end, so that each place already knows how slow the road ahead is
  const first = direction > 0 ? n - 2 : 1;
  for (let i = first; i >= 0 && i < n; i -= direction) {
    speeds[i] = Math.min(speeds[i]!, Math.sqrt(speeds[i + direction]! ** 2 + 2 * braking * road.spacing));
  }
  return speeds;
}

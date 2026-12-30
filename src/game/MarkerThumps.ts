/** The reflectors beside the double yellow line, as a steering wheel feels them: a knock whenever a front tyre runs over a pair (world/road/RoadMarkers.ts sets them). */
import type { RoadPath } from '../map/RoadPath';
import type { Vehicle } from '../vehicles/Vehicle';
import { MARKERS } from '../world/road/RoadMarkers';

export class MarkerThumps {
  private readonly last: (number | null)[] = [null, null];

  /** Once per frame. True for a front tyre that has just run over one: on the left, on the right. */
  update(road: RoadPath, vehicle: Vehicle): [left: boolean, right: boolean] {
    return [0, 1].map((k) => {
      const tyre = vehicle.rolling[k];
      const at = tyre?.touching ? road.locate(tyre.x, tyre.z, 12) : null;
      const before = this.last[k]!;
      const now = at ? Math.floor(at.s / MARKERS.spacing) : null;
      this.last[k] = now;
      if (!at || !tyre || before === null || now === before || Math.abs(now! - before) > 1) return false;
      return Math.abs(Math.abs(at.d) - MARKERS.aside) < tyre.width / 2 + MARKERS.half;
    }) as [boolean, boolean];
  }
}

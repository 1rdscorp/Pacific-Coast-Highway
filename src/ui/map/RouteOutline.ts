/** The road thinned to a point every 20 m: enough to draw it, and quick to search for the spot nearest the pointer. */
import type { RoadPath } from '../../map/RoadPath';
import { screenX, screenY, type MapView } from './picture';

const STEP = 20;

export class RouteOutline {
  readonly count: number;
  readonly length: number;
  readonly s: Float32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** Extent of the road, map metres. */
  readonly north: number;
  readonly south: number;
  readonly west: number;
  readonly east: number;
  readonly highest: number;

  constructor(readonly road: RoadPath) {
    this.length = road.length;
    this.count = Math.ceil(road.length / STEP) + 1;
    const make = () => new Float32Array(this.count);
    [this.s, this.x, this.y, this.z] = [make(), make(), make(), make()];
    for (let k = 0; k < this.count; k++) {
      const p = road.at(Math.min(k * STEP, road.length));
      this.s[k] = p.s;
      this.x[k] = p.x;
      this.y[k] = p.y;
      this.z[k] = p.z;
    }
    this.north = Math.min(...this.z);
    this.south = Math.max(...this.z);
    this.west = Math.min(...this.x);
    this.east = Math.max(...this.x);
    this.highest = Math.max(...this.y);
  }

  /** Place on the road nearest to a pixel of the map, and how many pixels away it is. */
  nearest(view: MapView, px: number, py: number): { s: number; pixels: number } {
    let best = Infinity;
    let at = 0;
    for (let k = 0; k < this.count; k++) {
      const d = (screenX(view, this.x[k]!) - px) ** 2 + (screenY(view, this.z[k]!) - py) ** 2;
      if (d < best) {
        best = d;
        at = k;
      }
    }
    return { s: this.s[at]!, pixels: Math.sqrt(best) };
  }
}

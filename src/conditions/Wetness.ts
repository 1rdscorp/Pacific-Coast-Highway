/** What rain has made of the ground: all that a vehicle has to know about the weather. */
import type { GroundSample } from '../map/Ground';
import { Puddles } from '../map/puddles';
import type { RoadPath } from '../map/RoadPath';
import type { Conditions } from './Conditions';

export interface Wetness {
  /** How wet everything is that lies in the open, from 0, dry, to 1, a film of water. */
  readonly wet: number;
  /** Millimetres of water that stand on the ground at a place on the map, or run over it in a creek. `at` is what the ground is like there. */
  depth(at: GroundSample, x: number, z: number): number;
}

export const DRY: Wetness = { wet: 0, depth: () => 0 };

/** The road of a map in the weather of this moment. */
export class WetRoad implements Wetness {
  private readonly puddles: Puddles;

  constructor(private readonly conditions: Pick<Conditions, 'wet' | 'puddles'>, road: RoadPath) {
    this.puddles = Puddles.on(road);
  }

  get wet(): number {
    return this.conditions.wet;
  }

  depth({ onRoad, s, d, water }: GroundSample): number {
    return water > 0 ? 1000 * water : onRoad && s !== null && d !== null ? this.puddles.depth(s, d, this.conditions.puddles) : 0;
  }
}

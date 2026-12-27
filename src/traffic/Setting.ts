/** What there is on the road and beside it: everything that drivers go by, and whoever sends them. */
import type { Ground } from '../map/Ground';
import type { Chance } from './Chance';
import type { Courtesy } from './Courtesy';
import type { Highway } from './Highway';
import type { Pullouts } from './Pullouts';
import type { SideRoads } from './SideRoads';
import type { Sight } from './Sight';
import type { Surroundings } from './Surroundings';

export interface Setting {
  readonly road: Highway;
  readonly pullouts: Pullouts;
  readonly sideRoads: SideRoads;
  /** Null: there is only the road. */
  readonly ground: Pick<Ground, 'sees'> | null;
  readonly sight: Sight;
  readonly chance: Chance;
  readonly courtesy: Courtesy;
  around: Surroundings;
  /** The place of the route around which traffic lives, metres. */
  middle: number;
}

/**
 * Some things must stand on the real ground, but the map arrives in pieces, coarse ones first. This queue holds them
 * back until the camera is near and the most detailed ground under them is there, then hands them out one by one.
 */
import { tileKey, type MapSection } from '../../map/MapSection';
import type { ViewInfo } from '../context';

export interface Site<T> {
  item: T;
  /** Map position, and how close the camera must be. */
  x: number; z: number; reach: number;
  /** Every place that needs ground: x, z, x, z... */
  ground: number[];
}

/** Frames to rest after looking through the whole queue without finding anything. */
const REST = 20;

export class SiteQueue<T> {
  private rest = 0;

  constructor(private readonly section: MapSection, private readonly sites: Site<T>[]) {}

  /** The next item that can be placed, or null. Ask once per frame, so that work is spread out. */
  next(view: ViewInfo): T | null {
    if (this.rest > 0) {
      this.rest--;
      return null;
    }
    for (let k = 0; k < this.sites.length; k++) {
      const s = this.sites[k]!;
      if (Math.hypot(s.x - view.x, s.z - view.z) > s.reach || !groundReady(this.section, s.ground)) continue;
      this.sites.splice(k, 1);
      return s.item;
    }
    this.rest = REST;
    return null;
  }
}

/** True once the most detailed terrain that exists has been loaded at all these map positions: x, z, x, z... */
export function groundReady(section: MapSection, places: number[]): boolean {
  for (let k = 0; k < places.length; k += 2) if (!finestLoaded(section, places[k]!, places[k + 1]!)) return false;
  return true;
}

function finestLoaded(section: MapSection, x: number, z: number): boolean {
  const { cells, levels } = section.manifest.terrain;
  for (let l = 0; l < levels; l++) {
    const size = cells << l;
    const i = Math.floor(x / size);
    const j = Math.floor(z / size);
    if (section.refs.has(tileKey(l, i, j))) return section.tile(l, i, j) !== undefined;
  }
  return false;
}

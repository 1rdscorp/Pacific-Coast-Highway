/**
 * Where the player's vehicle is: on which of the roads, how far along it, and which way it faces there. This also remembers where it has been put down last, and which way it was last properly driven: a crash
 * or a spin does not change that, and whoever is put back on the road faces that way again.
 */
import { Quaternion, Vector3 } from 'three';
import type { Byway } from '../map/Byway';
import type { OnARoad } from '../map/MapSection';
import type { RoadPath } from '../map/RoadPath';
import type { StartSpec } from '../modes/types';
import { kindOf } from '../vehicles/Vehicle';
import { introduce } from './byways';
import type { Game } from './Game';
import type { Pose } from './LastGood';

/** The name of a smaller road is told so far into it, metres. */
const TOLD_AFTER = 18;
/** Faster than this it is driven, and not only moved about, m/s: on a smaller road, and on the highway. */
const DRIVEN = { byway: 3, highway: 4.5 };
/** Higher or lower than this over the road it is not on it, but in the canyon under a bridge, metres. */
export const LEVEL = 3;

/** Where the vehicle is put down: `s` along the highway, or along the smaller road, `d` metres to the right of its middle or in its lane. On a trail it may be exactly as it has stood there. */
export type Arrival = Omit<StartSpec, 'byway'> & { byway: Byway | null; pose?: Pose };
/** A place on one of the roads, and which way the vehicle faces there. */
export type Here = OnARoad & { way: 1 | -1; onRoad: boolean };
/** A place along one road: `d` metres to the right of its middle, facing along it or back. */
export interface Along { s: number; d: number; direction: 1 | -1; onRoad: boolean }

export class Whereabouts {
  arrival: Arrival = { s: 0, direction: 1, byway: null };
  /** The way it was last driven along the highway. */
  course: 1 | -1 = 1;
  /** The smaller road that the player drives on, which way along it, and whether he has been told its name. */
  private along: { byway: Byway; way: 1 | -1; told: boolean } | null = null;

  constructor(private readonly game: Pick<Game, 'origin' | 'section' | 'vehicle'>) {}

  /** The vehicle is put down there. Whoever has chosen a smaller road himself knows its name. */
  arrive(arrival: Arrival): void {
    this.arrival = arrival;
    const { byway, direction } = arrival;
    if (byway) this.along = { byway, way: direction, told: true };
    else this.course = direction;
  }

  /** Where it is put down, as a place on the highway: for the traffic there. */
  get arriving(): { s: number; direction: 1 | -1 } {
    const { s, direction, byway } = this.arrival;
    if (!byway) return { s, direction };
    const { x, z } = byway.at(s);
    return { s: this.game.section!.road.nearest(x, z).s, direction };
  }

  /** The road that it is on, or else the nearest one, and where on it. */
  get here(): Here {
    return this.at(true);
  }

  private at(trails: boolean): Here {
    const { section, origin, vehicle } = this.game;
    const { position } = vehicle!.object;
    const on = section!.roadAt(origin.toMapX(position.x), origin.toMapZ(position.z), trails);
    return { ...on, way: this.facing(on.road, on.s), onRoad: on.beyond < 0.5 && Math.abs(position.y - on.road.height(on.s, on.d)) < LEVEL };
  }

  /** The road to be put back on, and where: the nearest one. A trail is none for somebody who has not been on it, and whoever has is in the hands of Trailside.ts. */
  get home(): Here {
    return this.at(false);
  }

  /** Where it is along one road, however far away that may be. */
  on(road: RoadPath): Along {
    const { origin, vehicle } = this.game;
    const { position } = vehicle!.object;
    const { s, d } = road.nearest(origin.toMapX(position.x), origin.toMapZ(position.z));
    const beside = Math.abs(d) < road.edge(s, d) + 0.5;
    return { s, d, direction: this.facing(road, s), onRoad: beside && Math.abs(position.y - road.height(s, d)) < LEVEL };
  }

  private facing(road: RoadPath, s: number): 1 | -1 {
    return ahead(road, s, this.game.vehicle!.object.quaternion) >= 0 ? 1 : -1;
  }

  /**
   * Where to put the vehicle down again so that it goes on as if nothing had happened: in its lane, or on a trail just as it stands there. `task` is the road of what the player is doing. A delivery or a lesson
   * goes along the highway, and whoever is about to park beside it stays there. Against the clock of a trail the vehicle stays wherever and however it is, on its roof, too: being put back costs time there.
   */
  place(task?: RoadPath): Arrival {
    const { section, origin, vehicle } = this.game;
    const { byway, s, way } = this.here;
    const parks = task === section!.road;
    const races = !!task && !parks;
    if (races || (byway && !parks)) {
      const { position: { x, y, z }, quaternion } = vehicle!.object;
      const pose = { x: origin.toMapX(x), y, z: origin.toMapZ(z), turn: new Quaternion().copy(quaternion), s, way };
      return { s, direction: way, byway, ...(races || (byway!.level && !vehicle!.upset) ? { pose } : {}) };
    }
    const at = this.on(section!.road);
    return { s: at.s, direction: at.direction, byway: null, ...(parks ? { d: at.d } : {}) };
  }

  /** The way it was last driven along a smaller road, or the way it faces there if it has not been driven. */
  wayAlong(byway: Byway, faces: 1 | -1): 1 | -1 {
    return this.along?.byway === byway ? this.along.way : faces;
  }

  /** A few times a second: remembers which way the player drives. `highway` is his place along that one. Gives what to tell him when he has turned into a smaller road. */
  follow({ byway, onRoad, s, way }: Here, highway: Along, driving: boolean): string | null {
    const vehicle = this.game.vehicle!;
    if (highway.onRoad && vehicle.speed > DRIVEN.highway) this.course = highway.direction;
    if (!byway) {
      if (onRoad) this.along = null;
      return null;
    }
    if (this.along?.byway !== byway) this.along = { byway, way, told: false };
    const { along } = this;
    if (onRoad && vehicle.speed > DRIVEN.byway) along.way = way;
    if (along.told || !onRoad || !driving || Math.min(s, byway.length - s) < TOLD_AFTER) return null;
    along.told = true;
    return introduce(byway, kindOf(vehicle.dash));
  }
}

const forward = new Vector3();
/** How much a vehicle that stands like that faces along a road: 1 along it, -1 back, and 0 across it. */
export function ahead(road: RoadPath, s: number, turn: Quaternion): number {
  const { tx, tz } = road.at(s);
  forward.set(0, 0, 1).applyQuaternion(turn);
  return forward.x * tx + forward.z * tz;
}

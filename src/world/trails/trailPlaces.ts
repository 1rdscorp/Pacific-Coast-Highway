/** Where the signs of the trails stand: the map says it in course.json and trails.json, and everything beside a trail keeps clear of its edge. Needs neither page nor picture, so that tests can ask as well. */
import type { Byway } from '../../map/Byway';
import type { MapSection } from '../../map/MapSection';
import type { RoadPath } from '../../map/RoadPath';
import type { Side } from '../../map/types';
import { besideRoad } from '../../map/vergeShape';
import type { Sight } from '../plants/Keepout';

/** Metres from the edge of the trail to the nearest part of what stands beside it. */
export const CLEAR = 0.4;
/** Beside a trail a sign faces the place from which it is read, so many metres before it: trails are narrow, and bend more sharply than roads. */
const READ_FROM = { board: 12, run: 14, marker: 11 } as const;

/** From so many metres before it on, and every so many metres, somebody shall see what stands beside a trail, or beside a road; and his eyes are so high above that. */
const SEEN = { trail: { from: 12, every: 3, eyes: 1.5 }, road: { from: 42, every: 7, eyes: 1.15 }, mouth: { from: 45, every: 3, eyes: 1.15 } } as const;
/** Whoever comes along the highway shall see where a trail leaves it: the ground so far along that, metres. A sight is a sign, whose lower edge is this high. */
const MOUTH = { along: 10, sign: 0.6 };
/** Half a lane: on that side of the middle of a road he comes, metres. */
const LANE = 1.8;

export type SignKind = 'turnoff' | 'corner' | 'board' | 'start' | 'finish' | 'marker';
export interface SignPlace {
  kind: SignKind;
  trail: Byway;
  /** The road beside which it stands, and where there: metres along it and to its right. */
  road: RoadPath;
  s: number; d: number;
  /** On the map. `y` is what the road alone tells of the ground there, which is right to a few centimetres close to its edge. */
  x: number; y: number; z: number;
  /** three.js rotation.y: its front looks along its own +z. */
  yaw: number;
  /** The way from the road, one metre long, and how far the place is beyond the edge of that, metres. */
  away: { x: number; z: number };
  beyond: number;
  /** Of a marker post: the checkpoint, from 1. Of a guide sign: which way it points. */
  number?: number;
  turn?: Side;
}

type Map = Pick<MapSection, 'road' | 'byways' | 'trails' | 'course'>;

/** `face` is 1 if it is read by those who drive along the road, and -1 by those who come back. */
function stand(kind: SignKind, trail: Byway, road: RoadPath, s: number, d: number, face: 1 | -1 = 1): SignPlace {
  const { x, z } = road.offset(s, d);
  const { tx, tz, heading } = road.at(s);
  const side = Math.sign(d) || 1;
  const beyond = Math.max(0, Math.abs(d) - road.edge(s, d));
  return { kind, trail, road, s, d, x, y: besideRoad(road, s, side, beyond), z, yaw: -heading + (face === 1 ? 0 : Math.PI), away: { x: -tz * side, z: tx * side }, beyond };
}

/** The same beside the trail itself. */
function beside(kind: SignKind, trail: Byway, s: number, d: number, from: number): SignPlace {
  const place = stand(kind, trail, trail, s, d);
  const reader = trail.at(s - from);
  return { ...place, yaw: Math.atan2(reader.x - place.x, reader.z - place.z) };
}

/** All signs of all trails of a map. */
export function signPlaces({ road, byways, trails, course }: Map): SignPlace[] {
  return byways.filter((b) => b.kind === 'trail').flatMap((trail) => {
    const out: SignPlace[] = [];
    const shape = trails[trail.id];
    for (const [kind, signs] of [['turnoff', shape?.turnoffs], ['corner', shape?.corners]] as const) for (const { road: id, s, d, face, turn } of signs ?? []) {
      const along = id ? byways.find((b) => b.id === id) : road;
      if (along) out.push({ ...stand(kind, trail, along, s, d, face), turn });
    }
    if (shape?.board) out.push(beside('board', trail, shape.board.s, shape.board.d, READ_FROM.board));
    const run = course.trails?.find(({ id }) => id === trail.id);
    if (!run) return out;
    const both = (kind: SignKind, s: number, from: number): SignPlace[] => [-1, 1].map((side) => beside(kind, trail, s, side * (trail.edge(s, side) + CLEAR), from));
    out.push(...both('start', run.from, READ_FROM.run), ...both('finish', run.to, READ_FROM.run));
    run.checkpoints.forEach(({ s }, k) => out.push(...both('marker', s, READ_FROM.marker).map((p) => ({ ...p, number: k + 1 }))));
    return out;
  });
}

/** The same signs, the posts for the winch, and the mouths of the trails, for the plants: nothing shall grow up in front of them. */
export function trailSights(map: Map): Sight[] {
  const seen = (road: RoadPath, { x, y, z }: { x: number; y: number; z: number }, s: number, coming: 1 | -1, own: boolean, how: keyof typeof SEEN = own ? 'trail' : 'road'): Sight => {
    const { from, every, eyes } = SEEN[how];
    return {
      x, z, foot: y, eyes: Array.from({ length: from / every }, (_, k) => {
        const at = road.offset(s - coming * (k + 1) * every, own ? 0 : coming * LANE);
        return { x: at.x, y: at.y + eyes, z: at.z };
      }),
    };
  };
  const posts = map.byways.flatMap((trail) => (map.trails[trail.id]?.posts ?? []).map(({ s, d }) => seen(trail, trail.offset(s, d), s, 1, true)));
  const { road } = map;
  const mouths = map.byways.filter((b) => b.kind === 'trail' && b.joins).flatMap((trail) => (trail.returns ? [0, trail.length] : [0]).flatMap((end) => {
    const { x, z } = trail.at(end), { s } = road.nearest(x, z);
    const { y, ...place } = trail.offset(Math.abs(end - MOUTH.along), 0);
    return ([1, -1] as const).map((coming) => seen(road, { ...place, y: y - MOUTH.sign }, s, coming, false, 'mouth'));
  }));
  return [...mouths, ...signPlaces(map).map((p) => seen(p.road, p, p.s, p.road === p.trail || p.d > 0 ? 1 : -1, p.road === p.trail)), ...posts];
}

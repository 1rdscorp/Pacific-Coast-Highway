/**
 * Which plant likes which place. The aerial photo tells how green, how tall and how bare a spot is (GroundCover.ts); here the lie of the land adds the rest: low mats and flowers on
 * the bluffs by the sea, sagebrush on dry sunny slopes, coyote brush nearly everywhere, monkeyflower on steep cuts, tall leafy bushes where it is damp, and weeds along the road.
 * Plants of one kind stand together, so every kind has patches of its own. People have planted trees too, against the wind from the sea.
 */
import { dice } from '../../core/dice';
import { lerp, smoothstep } from '../../core/math';
import type { BuildingInfo } from '../../map/types';
import type { Spot } from './GroundCover';
import { GROWING, type SpeciesName } from './species';

/** The lie of the land at one spot. */
export interface Site {
  /** Metres above the sea, and rise per metre. */
  y: number;
  steep: number;
  /** 1 on a slope that faces the sun of the afternoon, -1 on one that faces away from it, 0 on level ground. */
  sunny: number;
  /** Metres from the shore: 0 at the water, less than 0 inland. */
  shore: number;
  /** 1 right above a cliff, 0 where the land does not fall off within a few metres. */
  brink: number;
  /** Metres past the edge of the gravel beside the road. Infinity where no road is near. */
  road: number;
}

/** The rows of the pictures on plant-grass and plant-wildflowers. */
export const GRASS = { dry: 0, mixed: 1, green: 2, weeds: 3 } as const;
export const FLOWERS = { poppy: 0, paintbrush: 1, seasideDaisy: 2, yellowDaisy: 3 } as const;

/** 1 on the open bluffs above the sea, 0 a few hundred metres inland or high up. */
export const bluff = ({ shore, y }: Site): number => smoothstep(-300, -70, shore) * smoothstep(120, 45, y);

/** 1 right beside the road, 0 from so many metres on. */
const verge = ({ road }: Site, reach: number): number => smoothstep(reach, 1.2, road);

/** Smooth random hills from 0 to 1, about `size` metres apart, the same on every visit. */
export function patches(x: number, z: number, size: number): number {
  const i = Math.floor(x / size);
  const j = Math.floor(z / size);
  const u = smoothstep(0, 1, x / size - i);
  const v = smoothstep(0, 1, z / size - j);
  return lerp(lerp(dice(i, j), dice(i + 1, j), u), lerp(dice(i, j + 1), dice(i + 1, j + 1), u), v);
}

/** 0 outside, 1 inside of patches that are about `size` metres apart and cover roughly `share` of the land. `kind` gives each plant patches of its own. */
function patch(x: number, z: number, size: number, share: number, kind: number): number {
  const v = patches(x + kind * 517, z - kind * 311, size) * 0.7 + patches(x - kind * 89, z + kind * 233, size * 0.31) * 0.3;
  const edge = 0.5 + (0.5 - share) * 0.62;
  return smoothstep(edge - 0.05, edge + 0.05, v);
}

/** How likely ice plant covers this spot. Its mats lie on the edges of cliffs, hang over them, and creep along the bluffs and the dunes. */
export function iceMat(x: number, z: number, site: Site, q: Spot): number {
  const sea = smoothstep(-210, -60, site.shore) * smoothstep(75, 35, site.y) * smoothstep(3.5, 7, site.y);
  if (sea <= 0) return 0;
  const share = 0.2 + 0.42 * site.brink;
  return patch(x, z, 21, share, 1) * sea * smoothstep(1.5, 0.95, site.steep) * (1 - 0.8 * q.thicket);
}

/** The bush that grows at a spot where there is one. `chance` is a throw between 0 and 1. */
export function bushAt(x: number, z: number, site: Site, q: Spot, chance: number): SpeciesName {
  const sea = bluff(site);
  const tall = Math.max(q.thicket, smoothstep(0.1, 0.17, q.greenness) * 0.4) * (1 - 0.75 * sea);
  const gray = smoothstep(0.075, 0, q.greenness);
  const slope = smoothstep(0.2, 0.55, site.steep);
  const cut = smoothstep(0.5, 0.85, site.steep);
  const odds: [SpeciesName, number][] = [
    ['coffeeberry', 1.5 * tall],
    ['sagebrush', (0.12 + 0.75 * gray + 0.4 * slope * Math.max(0, site.sunny)) * (1 - 0.55 * sea) * (0.5 + patch(x, z, 26, 0.5, 2))],
    ['lizardTail', sea * (0.06 + 1.2 * patch(x, z, 17, 0.36, 3)) + 0.015],
    ['lupine', (0.1 + sea) * (1 - slope) * 1.1 * patch(x, z, 30, 0.22, 4)],
    ['monkeyflower', (0.03 + 0.9 * cut) * patch(x, z, 15, 0.4, 5)],
    ['coyoteBrush', 0.85 + 0.3 * smoothstep(0, 0.1, q.greenness)],
  ];
  let left = chance * odds.reduce((sum, [, w]) => sum + w, 0);
  for (const [name, w] of odds) {
    left -= w;
    if (left <= 0) return name;
  }
  return 'coyoteBrush';
}

/** How green the grass is at a spot, 0 to 1 or so: the sea keeps the bluffs green when the hills have turned to straw. */
export function lushness(x: number, z: number, site: Site, q: Spot): number {
  return 0.34 * bluff(site) + 1.1 * smoothstep(-0.02, 0.1, q.greenness) + 0.5 * (patches(x, z, 19) - 0.5) + 0.12 * verge(site, 4.5) - 0.15 * Math.max(0, site.sunny);
}

/** Which kind of grass one tuft is, where it is so green. */
export function grassAt(site: Site, green: number, chance: number): number {
  const weeds = 0.42 * verge(site, 4.5);
  if (chance < weeds) return GRASS.weeds;
  const again = (chance - weeds) / (1 - weeds); // still an even throw
  if (again < green * 0.62) return GRASS.green;
  return again < 0.35 + 0.65 * green ? GRASS.mixed : GRASS.dry;
}

/** How likely low flowers stand at a spot in place of grass, and which. */
export function flowersAt(x: number, z: number, site: Site): { chance: number; kind: number } {
  const sea = bluff(site);
  const chance = patch(x, z, 13, 0.3, 6) * (0.03 + 0.1 * sea + 0.09 * verge(site, 4)) * smoothstep(0.9, 0.5, site.steep);
  if (chance <= 0) return { chance, kind: 0 };
  const kind = patches(x + 91, z - 47, 34);
  const inland = kind < 0.5 ? FLOWERS.poppy : FLOWERS.yellowDaisy;
  const coastal = kind < 0.36 ? FLOWERS.yellowDaisy : kind < 0.56 ? FLOWERS.seasideDaisy : FLOWERS.paintbrush;
  return { chance, kind: patches(x, z, 11) < sea * 1.2 ? coastal : inland };
}

/** A house with trees on its windward side: its middle, and half its longer side in metres. */
export interface Home { x: number; z: number; half: number }

/** Out of so many houses that have room around them one has trees; with more neighbours than that so close by, metres, there is no room. */
const PLANTED = { share: 0.7, neighbours: 2, within: 60 } as const;
/** The row begins and ends so many metres from the wall, and reaches so far to both sides of the middle of the house, or a little further beside a large one. */
const ROW = { from: 5, to: 17, side: 9, large: 8 } as const;
/** Where the wind comes from, one metre long. */
const WINDWARD = { x: -Math.sin((GROWING.windHeading * Math.PI) / 180), z: Math.cos((GROWING.windHeading * Math.PI) / 180) };

/** The houses that have a row of trees, always the same ones. */
export function shelteredHomes(buildings: readonly BuildingInfo[]): Home[] {
  const lived = buildings.filter((b) => b.kind !== 'lighthouse' && b.kind !== 'water_tower');
  const alone = (b: BuildingInfo) => lived.filter((c) => Math.hypot(c.x - b.x, c.z - b.z) < PLANTED.within).length - 1 <= PLANTED.neighbours;
  return lived.filter((b) => alone(b) && dice(Math.round(b.x), Math.round(b.z)) < PLANTED.share).map(({ x, z, w, l }) => ({ x, z, half: Math.max(w, l) / 2 }));
}

/** 1 where the trees stand that keep the wind from the sea off a house, 0 elsewhere. */
export function windbreak(x: number, z: number, homes: readonly Home[]): number {
  let most = 0;
  for (const h of homes) {
    const [dx, dz] = [x - h.x, z - h.z];
    const ahead = dx * WINDWARD.x + dz * WINDWARD.z - h.half;
    const aside = Math.abs(dx * WINDWARD.z - dz * WINDWARD.x) - Math.min(h.half, ROW.large);
    most = Math.max(most, smoothstep(ROW.from - 2, ROW.from, ahead) * smoothstep(ROW.to, ROW.to - 3, ahead) * smoothstep(ROW.side, ROW.side - 3, aside));
  }
  return most;
}

/** How likely wild mustard stands at a spot: where people have moved the earth, beside the road and on old fields. */
export function mustardAt(x: number, z: number, site: Site, q: Spot): number {
  const beside = smoothstep(9, 2.5, site.road) * smoothstep(0.3, 1.2, site.road);
  return patch(x, z, 24, 0.27, 7) * (0.085 * beside + 0.005 * q.grass) * smoothstep(0.8, 0.4, site.steep);
}

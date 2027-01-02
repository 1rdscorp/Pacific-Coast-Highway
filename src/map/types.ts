/** Shapes of the files written by tools/map. docs/MAP_FORMAT.md explains them in words. */
import type { Obstacle } from './trail/obstacles';

export type Side = 'l' | 'r'; // left or right of the road when heading along the route (increasing s)

export type Compass = 'south' | 'north' | 'east' | 'west';

export interface CatalogEntry {
  id: string;
  name: string;
  subtitle: string;
  status: 'ready' | 'planned';
  /** Path of section.json relative to maps/. Only for ready sections. */
  path?: string;
  /** Likewise the deliveries and lessons there. A section without them has only Free Drive. */
  course?: string;
  /** And the ruts, rocks and ledges of its trails. */
  trails?: string;
}
export interface Catalog {
  format: number;
  default: string;
  sections: CatalogEntry[];
}

/** level, i, j, lowest, highest. A tile covers i*size..(i+1)*size in x and j*size.. in z; size = cells << level metres. */
export type TileRef = [level: number, i: number, j: number, min: number, max: number];

export interface PackInfo {
  file: string;
  bytes: number;
  /** base = far terrain for the whole section, mid = hills around you, near = full detail along the road. */
  ring: 'base' | 'mid' | 'near';
  /** Square covered: [x0, z0, size] in map metres, or null for the base pack. */
  cell: [x0: number, z0: number, size: number] | null;
  tiles: TileRef[];
}

/** A map of square cells in a file of its own. Its first value belongs to the point (x0, z0), the next ones to points `step` metres on. */
export interface MapFrame { file: string; x0: number; z0: number; step: number; w: number; h: number }

/** Where on earth a section is, degrees: sun, moon and stars go by that. */
export interface Place {
  latitude: number;
  longitude: number;
  /** Towns whose lamps light up the sky at night: where their middle is on the map, metres, and how many people live there. A lonely coast does without. */
  towns?: { x: number; z: number; people: number };
}
/** What the rock is like so many metres along the road. Between two places one kind turns into the other. */
export interface RockStop {
  s: number;
  /** Shares of one whole: angular blocks, large slabs between joints, and rock that crumbles. */
  kind: readonly [blocks: number, slabs: number, crumble: number];
}

/** As on the signs: a green circle, a blue square, a black diamond. */
export type Difficulty = 'easy' | 'medium' | 'difficult';

/** What makes a trail out of a smooth path: trails.json has one for each, written by hand. trail/relief.ts makes the ground from it, and docs/MAP_FORMAT.md explains it. */
/** A sign that shows the way to a trail: beside the highway, or beside the smaller road with that id. `face` is 1 if it is read by those who drive along that road, and -1 by those who come back. `turn`: which way it points. */
export interface Turnoff { road?: string; s: number; d: number; face: 1 | -1; turn: Side }

export interface TrailShape {
  /** Metres between the lowest and the highest spots of the plain trail. */
  rough: number;
  /** Share of the ground beside the wheel tracks that grass covers, 0 to 1. Stretches of `grass` in the list say otherwise for a while. */
  grass?: number;
  obstacles: readonly Obstacle[];
  /** Posts for the winch where neither a tree nor a boulder stands: metres along the trail, and to the right of its middle. */
  posts?: readonly { s: number; d: number }[];
  /** The board at the trailhead with its name, how difficult it is and what it takes: metres along the trail, and to the right of its middle. It faces whoever sets out. */
  board?: { s: number; d: number };
  /** Signs with its name, 50 to 150 m before one has to turn. */
  turnoffs?: readonly Turnoff[];
  /** Small signs with only the symbol and an arrow, at the two corners of its mouth: there one turns. */
  corners?: readonly Turnoff[];
}

/** A road that leaves the highway and can be driven like it: Byway.ts. */
export interface BywayInfo {
  id: string;
  name: string;
  /** The same with fewer words, for a small button. */
  short?: string;
  kind: 'paved' | 'dirt' | 'trail';
  /** Of a trail: how difficult it is for a 4x4. */
  level?: Difficulty;
  /** It leaves another one of them, which stands before it in the list, and not the highway. */
  from?: string;
  returns: boolean;
  road: { file: string; stations: number; spacing: number; channels: RoadChannel[]; verge: number };
}

export interface SectionManifest {
  format: number;
  id: string;
  name: string;
  subtitle: string;
  /** The way you travel from the start of the route to its end. On this coast the ocean is on the right going south or east. */
  direction: Compass;
  origin: { epsg: number; e: number; n: number; note: string };
  place: Place;
  /** From the start of the road to its end. A section of which nobody has said anything has the same mixture everywhere. */
  rocks?: readonly RockStop[];
  road: { file: string; stations: number; spacing: number; channels: RoadChannel[]; verge: number };
  /** Smaller roads. A section may do without. */
  byways?: BywayInfo[];
  /** Distance to the shore of the mainland, one byte per cell. metres = sign(v) * (v / 5)^2 with v = byte - 90; positive is sea. */
  shore: MapFrame;
  /** Where waves break and more about the water near the shore; surf.ts reads it. Sections may do without. */
  surf?: MapFrame;
  features: string;
  terrain: { cells: number; levels: number; photo_px: number; packs: PackInfo[] };
  attribution: string[];
}

/** Per-station road data. Sides: l = left (inland in Big Sur), r = right (ocean). */
export type RoadChannel =
  | 'x' | 'y' | 'z'                 // centreline, map metres
  | 'slope_l' | 'slope_r'           // rise per metre outwards from the centreline (negative = falls away)
  | 'paved_l' | 'paved_r'           // centreline to edge of asphalt
  | 'gravel_l' | 'gravel_r'         // centreline to outer edge of the shoulder or pullout
  | 'gslope_l' | 'gslope_r'         // slope of that strip
  | 'verge_l' | 'verge_r'           // terrain height at gravel edge + `verge` metres
  | 'bridge'                        // 1 on a bridge deck
  | 'hard_l' | 'hard_r'             // 1 where the pullout is paved
  | 'limit'                         // posted speed, mph
  | 'postmile';

export interface Landmark { id: string; name: string; blurb: string; s: number; start: number }
export interface BridgeInfo {
  id: string; name: string; year: string | null; style: 'arch' | 'arch-pylons' | 'girder';
  s0: number; s1: number;
  /** Where the bridge model's own origin sits along the route (the middle of the main arch). */
  origin: number;
  /** Ground height under the centreline, one value per road station from s0 to s1. */
  ground: number[];
  /** The lowest ground across the width of the bridge, likewise. */
  low: number[];
}
export interface GuardrailSpan { side: Side; s0: number; s1: number }
export interface Pullout { side: Side; s0: number; s1: number; width: number; surface: 'gravel' | 'asphalt' }
/** The middle of a small road that leaves the highway, from the middle of that on, [x, z] on the map; and the side on which it is. */
export interface SideRoadInfo { side: Side; points: [x: number, z: number][] }
export interface CurveInfo { s0: number; s1: number; radius: number; turn: 1 | -1; mph: number }

export interface SignInfo {
  /**
   * Plates from top to bottom. Each is an SVG in public/signs, or one of the legends drawn in code:
   * "postmile", "street", "park", "distance".
   */
  plates: string[];
  text?: string;
  lines?: [string, string][];
  s: number;
  side: Side;
  /** +1 is read by traffic driving along the route, -1 by traffic coming back. */
  face: 1 | -1;
  x: number; y: number; z: number;
  /** Direction of travel along the route here: angle from north (-z), clockwise towards east (+x). */
  heading: number;
  road_y: number;
}

/** A small creek. Its points lie a metre apart, downstream: x and z on the map, height of the water, its width and its depth in the middle, metres. */
export interface CreekInfo { id: string; points: [x: number, z: number, level: number, width: number, depth: number][] }

/** An oriented box from an OSM building footprint. */
export interface BuildingInfo {
  x: number; z: number; y: number; foot: number;
  /** Size along its own axes: w along local x, l along local z. */
  w: number; l: number; h: number;
  /** three.js rotation.y */
  yaw: number;
  kind: string; name?: string;
  /** A lighthouse with models of its own: the first part of their names in models.json. */
  model?: string;
}

export interface Features {
  landmarks: Landmark[];
  bridges: BridgeInfo[];
  signs: SignInfo[];
  buildings: BuildingInfo[];
  /** Boxes that nothing gets through, for things that a model draws without being in that list. */
  solids?: Omit<BuildingInfo, 'kind'>[];
  guardrails: GuardrailSpan[];
  pullouts: Pullout[];
  /** Where traffic turns off and comes from. A map can do without. */
  sideRoads?: SideRoadInfo[];
  curves: CurveInfo[];
  creeks?: CreekInfo[];
}

/** `packed` is the smooth, hard track of a dirt road. */
export type Surface = 'asphalt' | 'concrete' | 'packed' | 'gravel' | 'grass' | 'dirt' | 'sand' | 'rock' | 'water';

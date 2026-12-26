/**
 * The plants that grow along this coast, and every number that shapes the vegetation. Distances are metres. Where each of them grows is told in habitats.ts.
 *
 * To change how a plant looks, replace its GLB (listed in public/models/models.json). To add a plant, add its
 * model there, a line to SPECIES below, and the rule for where it grows to habitats.ts.
 */
export type SpeciesName =
  | 'coyoteBrush' | 'sagebrush' | 'coffeeberry' | 'lizardTail' | 'lupine' | 'monkeyflower' | 'icePlant' | 'bunchgrass' | 'pampas'
  | 'grass' | 'wildflowers' | 'mustard'
  | 'cypress' | 'pine' | 'alder';

/** Plants are created in squares round the camera. Tall ones are kept further than small ones. */
export type LayerName = 'scrub' | 'grass' | 'trees';

export interface Species {
  model: string;
  layer: LayerName;
  /** Half the width of the model, used to keep it off the road. */
  radius: number;
  height: number;
  /** 0 keeps the colours of the model, 1 takes the colour of the ground photo: close to the camera, and far away. */
  melt: [near: number, far: number];
  /** How completely it blends into the ground at the end of its range, 0 to 1. */
  fade: number;
  /** How far the top moves in an ordinary wind, metres. */
  sway: number;
  /** How far it tips over on a slope: 0 = always upright, 1 = a mat that lies flat on the ground. */
  hug: number;
  /** Most detailed levels that cast shadows: 0 = none, 1 = close ones, 2 = middle distance too. */
  shadows: 0 | 1 | 2;
  /** Distance where the simpler models take over, on High. 1e9 where there is none. */
  detail: [middle: number, far: number];
  /** Light that comes through a leaf, compared with what it throws back; and how much brighter that is against the sun. */
  thin: [share: number, straight: number];
  /** What the colours of leaves are multiplied by when they are old, dry or full of sun: red, green and blue. */
  dry?: [red: number, green: number, blue: number];
  /** Some plants have flowers of another colour than the model: red, green and blue for petals of average brightness. */
  other?: [red: number, green: number, blue: number];
  /**
   * The picture on the model shows so many plants of this kind below one another, all of the same size. The model wears the topmost, and every plant in the game one of them
   * (GRASS and FLOWERS in habitats.ts). A model that wears more of its picture than one row counts as one with a picture of a single plant.
   */
  rows?: number;
  /** Grass: always golden or green, whatever the colour of the soil. */
  straw?: true;
  /** There are only a few of them, and only the mirrors of High show them. */
  rare?: true;
  /** Trees only: radius of the trunk near the ground, and its distance along z from the middle of the model. */
  trunk?: { radius: number; z: number };
}

const bush = { layer: 'scrub', fade: 0.66, hug: 0.55, shadows: 1, thin: [0.5, 1.6] } as const;

export const SPECIES: Record<SpeciesName, Species> = {
  coyoteBrush: { ...bush, model: 'plant-coyote-brush', radius: 0.98, height: 1.15, melt: [0.3, 0.8], sway: 0.05, detail: [22, 60], thin: [...bush.thin], dry: [1.5, 1.12, 0.95] },
  sagebrush: { ...bush, model: 'plant-sagebrush', radius: 0.74, height: 0.95, melt: [0.3, 0.75], sway: 0.08, detail: [20, 55], thin: [...bush.thin], dry: [1.12, 0.95, 0.85] },
  coffeeberry: { ...bush, model: 'plant-coffeeberry', radius: 1.2, height: 2, melt: [0.3, 0.8], fade: 0.6, sway: 0.09, detail: [26, 75], thin: [...bush.thin], dry: [1.7, 1.05, 0.9] },
  lizardTail: { ...bush, model: 'plant-lizard-tail', radius: 0.62, height: 0.62, melt: [0.2, 0.7], sway: 0.05, detail: [20, 50], thin: [...bush.thin], dry: [1.35, 1.1, 0.9], other: [1.15, 0.94, 0.86], rare: true }, // the other one is seacliff buckwheat
  lupine: { ...bush, model: 'plant-lupine', radius: 0.86, height: 1.25, melt: [0.2, 0.7], sway: 0.08, detail: [20, 55], thin: [...bush.thin], dry: [1.2, 1.05, 0.9], other: [0.85, 0.72, 1.6], rare: true },
  monkeyflower: { ...bush, model: 'plant-monkeyflower', radius: 0.56, height: 0.8, melt: [0.25, 0.75], sway: 0.05, detail: [18, 48], thin: [...bush.thin], dry: [1.45, 1.1, 0.95], rare: true },
  icePlant: { ...bush, model: 'plant-ice-plant', radius: 0.95, height: 0.2, melt: [0.12, 0.55], fade: 0.6, sway: 0, hug: 1, shadows: 0, detail: [24, 1e9], thin: [0.2, 1], dry: [1.05, 0.46, 0.9] },
  bunchgrass: { ...bush, model: 'plant-bunchgrass', radius: 0.6, height: 0.95, melt: [0.3, 0.75], fade: 0.7, sway: 0.2, hug: 0.4, detail: [1e9, 1e9], thin: [0.5, 1.6], straw: true, rows: 2 },
  pampas: { ...bush, model: 'plant-pampas', radius: 1.1, height: 2.4, melt: [0.05, 0.4], fade: 0.5, sway: 0.3, hug: 0.1, detail: [1e9, 1e9], thin: [0.5, 1.6], rows: 2 },
  grass: { model: 'plant-grass', layer: 'grass', radius: 0.27, height: 0.47, melt: [0.25, 0.8], fade: 0.75, sway: 0.13, hug: 0.55, shadows: 0, detail: [18, 1e9], thin: [0.45, 1.6], straw: true, rows: 4 },
  wildflowers: { model: 'plant-wildflowers', layer: 'grass', radius: 0.2, height: 0.27, melt: [0, 0.2], fade: 0.5, sway: 0.06, hug: 0.5, shadows: 0, detail: [1e9, 1e9], thin: [0.6, 1.6], rows: 4 },
  mustard: { model: 'plant-mustard', layer: 'grass', radius: 0.35, height: 0.95, melt: [0, 0.15], fade: 0.5, sway: 0.2, hug: 0.3, shadows: 0, detail: [1e9, 1e9], thin: [0.7, 1.6], rows: 2 },
  cypress: { model: 'plant-cypress', layer: 'trees', radius: 4.6, height: 9, melt: [0.3, 0.4], fade: 0.1, sway: 0.16, hug: 0, shadows: 2, detail: [80, 220], thin: [0.25, 1.5], trunk: { radius: 0.4, z: -0.75 } },
  pine: { model: 'plant-pine', layer: 'trees', radius: 4, height: 14.5, melt: [0.3, 0.4], fade: 0.1, sway: 0.28, hug: 0, shadows: 2, detail: [80, 220], thin: [0.25, 1.5], trunk: { radius: 0.32, z: 0 } },
  alder: { model: 'plant-alder', layer: 'trees', radius: 3.6, height: 9.5, melt: [0.45, 0.6], fade: 0.15, sway: 0.22, hug: 0, shadows: 2, detail: [55, 180], thin: [0.5, 1.6], trunk: { radius: 0.2, z: 0 } },
};

export const NAMES = Object.keys(SPECIES) as SpeciesName[];

export interface Layer {
  /** Edge of one square. Must divide 128, the size of the smallest terrain tile. */
  square: number;
  /** Plants reach this far: `reach` metres plus `reachPerView` for each metre of the plantDistance setting. */
  reach: number;
  reachPerView: number;
  /** Thinning starts at this fraction of the reach, then follows (1 - t) ^ power until none are left. */
  thinFrom: number;
  thinPower: number;
  /** A plant whose turn to thin out has come shrinks into the ground while this share of all follow it. With a small one it shoots up in front of a car. */
  fade: number;
  /** Plants that remain far away are drawn this much wider, so the hill keeps its cover. */
  spread: number;
  /** Squares this close are drawn even behind the camera, because their shadows may reach into view. */
  always: number;
  /** Any number. Changing it rearranges every plant of this layer. */
  seed: number;
  /** Each plant leaves out some of the twigs of its model and has an outline of its own. */
  twigs?: true;
}

export const LAYERS: Record<LayerName, Layer> = {
  scrub: { square: 32, reach: 0, reachPerView: 1, thinFrom: 0.2, thinPower: 1.25, fade: 0.12, spread: 0.5, always: 8, seed: 1, twigs: true },
  grass: { square: 16, reach: 25, reachPerView: 0.18, thinFrom: 0.16, thinPower: 1.3, fade: 0.3, spread: 0.5, always: 0, seed: 2 },
  trees: { square: 64, reach: 0, reachPerView: 2, thinFrom: 0.6, thinPower: 0.8, fade: 0.12, spread: 0, always: 12, seed: 3 },
};

export const GROWING = {
  /** Distance between the spots that are tried on High, before chance decides. Lower settings space them wider. */
  gap: { scrub: 1, grass: 1, trees: 4.6 },
  /** Tufts of grass that are tried at each spot, on a setting with hardly any plants and with all of them. */
  tuftsPerSpot: [2.3, 8] as const,
  /** Fewer plants are a little bigger: this much on a setting with hardly any. */
  sparseSize: 1.35,
  /** Chance of a plant where the photo is fully scrub, grass or trees. */
  scrubChance: 0.8,
  /** The same for a bush in grassland, where the photo is smooth, which shows that there are hardly any, and where it is mottled. */
  bushInGrassChance: [0.006, 0.05] as const,
  /** Bushes line the upper edges of cliffs and road cuts: so much more likely are they there. */
  brink: 0.9,
  bunchgrassChance: 0.07,
  /** Pampas grass is a weed of road cuts and slides by the sea: rare, but one sees it from afar. */
  pampasChance: 0.006,
  grassChance: 0.95,
  treeChance: 0.85,
  /** Chance of a tree at each spot of a row that shelters a house. */
  windbreakChance: 0.5,
  /** Creek trees start where the land around rises this many metres above them, and are common above the second number. */
  valley: [3, 9] as const,
  /** Clear strip between the gravel and a bush, then the same behind a guardrail. */
  roadGap: 0.35,
  railGap: 0.95,
  /** Weeds on the shoulder and under guardrails are no taller than this, or drivers could not see past a bend. */
  weedHeight: 0.6,
  /** Nothing grows this close to the middle of a bridge, and no weeds on the shoulder this close to its ends. */
  bridgeHalfWidth: 6.5,
  offBridge: 3,
  /** Drivers must see a sign from this far away. */
  signSight: 70,
  /** Near the shore nothing grows below the first height, and plants are full-grown above the second. */
  spray: [2.5, 16] as const,
  /**
   * Grass and flowers beside the road would come up right in front of the car if they thinned out with distance like all the rest. So up to the first distance from its middle, metres, they are among the
   * last to go: their turn comes with that of the last ones elsewhere, which are this share of all. From the second distance on they are like the rest.
   */
  beside: { road: [12, 24] as const, turn: 0.15 },
  /** Grass and low scrub gather in clumps about this far apart, never evenly spread. */
  clump: 8,
  /** Photo brightness (0 to 255) above which a plant is darkened: leaves are never as pale as bare ground. */
  palest: { scrub: 108, grass: 148, trees: 80 },
  /** Trees are pushed over by the sea wind, which blows towards this heading (degrees from north). */
  windHeading: 125,
};

export const DRAWING = {
  /** Milliseconds per frame that may be spent planting. */
  budgetMs: 1,
  /** The same just after a jump: while land closer than `hurryMetres` is still bare, and for a few seconds more. Never happens while driving. */
  hurryMs: 6,
  hurryMetres: 80,
  hurrySeconds: 2.5,
  /** The set of visible plants is refreshed after moving or turning this much. */
  refreshMetres: 5,
  refreshDegrees: 4,
  /**
   * One species after the other is refreshed, one in each frame, but rare ones together until there are so many plants, or so many species. Until all have had their turn the camera moves on by
   * `behind` metres at most.
   */
  atOnce: { plants: 5000, species: 6 },
  behind: 4.5,
  /** Plants just outside the picture that are drawn anyway, so quick turns never show a gap. */
  marginDegrees: 14,
  /** On Low the far models, which are pictures of a few triangles, take over at this share of the distances above. */
  soonOnLow: { scrub: 0.45, grass: 0.5, trees: 0.5 } as const,
  /** In the truck's mirrors bushes reach this share of the usual distance, and on High the simplest models of bushes and trees start at it. */
  mirrorShare: 0.6,
  /** One level of detail turns into the next over this last share of its distance. */
  change: 0.2,
  /** The camera stands when it has moved less than so many metres for so many seconds: then such a change comes to its end within so many more. The trembling of a cabin does not count. */
  stands: { within: 0.1, wait: 0.2, change: 0.4 },
  /** Brightness of the leaves, and strength of the colour that they take from the ground photo. */
  brightness: 1,
  richness: 0.85,
  /** Leaves take the colour of the ground more and more between these distances. */
  meltFrom: [12, 90] as const,
  /** Bushes keep between so many and so many of their twigs, and bulge in places by so much. */
  fullness: [0.68, 1.02] as const,
  uneven: 0.14,
  /** The darkest and the brightest plant of a kind, compared with the model. */
  tones: [0.72, 1.24] as const,
  /** Share of the mirror-like reflection that is kept, dry and wet. All of it would bleach every leaf seen against the light. */
  shine: [0.2, 0.32] as const,
  /**
   * Leaves in the shade get more light than comes straight from the sky: so much more of that, and this share (red, green, blue) of the sunlight that falls on level ground around the plant. In the evening
   * hardly any is left of the second.
   */
  wanders: { sky: 0.35, sun: [0.24, 0.25, 0.14] },
  /** Distant plants blend into the ground between these fractions of their reach. */
  blend: [0.12, 0.85] as const,
  /** Close to the camera that goes round the vehicle, plants fade away: from the second distance to their leaves on, and at the first they are gone. */
  clear: [0.8, 2.5] as const,
};

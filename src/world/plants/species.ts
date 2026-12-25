/**
 * The plants that grow along this coast, and every number that shapes the vegetation. Distances are metres.
 *
 * To change how a plant looks, replace its GLB (listed in public/models/models.json). To add a plant, add its
 * model there, a line to SPECIES below, and the rule for where it grows to Planter.ts.
 */
export type SpeciesName =
  | 'coyoteBrush' | 'sagebrush' | 'coffeeberry' | 'icePlant' | 'bunchgrass'
  | 'grass'
  | 'cypress' | 'pine' | 'alder';

/** Plants are created in squares round the camera. Tall ones are kept further than small ones. */
export type LayerName = 'scrub' | 'grass' | 'trees';

export interface Species {
  model: string;
  layer: LayerName;
  /** Half the width of the model, used to keep it off the road. */
  radius: number;
  height: number;
  /** 0 keeps the colours of the model, 1 takes the colour of the ground photo. */
  melt: number;
  /** How completely it blends into the ground far away, 0 to 1. */
  fade: number;
  /** How far the top moves in the wind, metres. */
  sway: number;
  /** How far it tips over on a slope: 0 = always upright, 1 = a mat that lies flat on the ground. */
  hug: number;
  /** Most detailed levels that cast shadows: 0 = none, 1 = close ones, 2 = middle distance too. */
  shadows: 0 | 1 | 2;
  /** Distance where the simpler models take over, on High. */
  detail: [middle: number, far: number];
  /** Grass: always golden or green, whatever the colour of the soil. */
  straw?: true;
  /** Trees only: radius of the trunk near the ground, and its distance along z from the middle of the model. */
  trunk?: { radius: number; z: number };
}

export const SPECIES: Record<SpeciesName, Species> = {
  coyoteBrush: { model: 'plant-coyote-brush', layer: 'scrub', radius: 0.98, height: 1.15, melt: 0.72, fade: 0.66, sway: 0.03, hug: 0.6, shadows: 1, detail: [30, 90] },
  sagebrush: { model: 'plant-sagebrush', layer: 'scrub', radius: 0.76, height: 0.9, melt: 0.62, fade: 0.66, sway: 0.05, hug: 0.6, shadows: 1, detail: [26, 80] },
  coffeeberry: { model: 'plant-coffeeberry', layer: 'scrub', radius: 1.25, height: 1.95, melt: 0.7, fade: 0.6, sway: 0.05, hug: 0.5, shadows: 1, detail: [34, 110] },
  icePlant: { model: 'plant-ice-plant', layer: 'scrub', radius: 1.2, height: 0.16, melt: 0.35, fade: 0.8, sway: 0, hug: 1, shadows: 0, detail: [30, 1e9] },
  bunchgrass: { model: 'plant-bunchgrass', layer: 'scrub', radius: 0.6, height: 0.95, melt: 0.75, fade: 0.7, sway: 0.13, hug: 0.4, shadows: 1, detail: [28, 1e9], straw: true },
  grass: { model: 'plant-grass', layer: 'grass', radius: 0.4, height: 0.5, melt: 0.82, fade: 0.7, sway: 0.1, hug: 0.55, shadows: 0, detail: [26, 1e9], straw: true },
  cypress: { model: 'plant-cypress', layer: 'trees', radius: 4.6, height: 9, melt: 0.5, fade: 0.1, sway: 0.12, hug: 0, shadows: 2, detail: [80, 220], trunk: { radius: 0.4, z: -0.75 } },
  pine: { model: 'plant-pine', layer: 'trees', radius: 4, height: 14.5, melt: 0.5, fade: 0.1, sway: 0.2, hug: 0, shadows: 2, detail: [80, 220], trunk: { radius: 0.32, z: 0 } },
  alder: { model: 'plant-alder', layer: 'trees', radius: 3.6, height: 9.5, melt: 0.62, fade: 0.15, sway: 0.16, hug: 0, shadows: 2, detail: [55, 180], trunk: { radius: 0.2, z: 0 } },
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
  /** Plants that remain far away are drawn this much wider, so the hill keeps its cover. */
  spread: number;
  /** Squares this close are drawn even behind the camera, because their shadows may reach into view. */
  always: number;
  /** Any number. Changing it rearranges every plant of this layer. */
  seed: number;
}

export const LAYERS: Record<LayerName, Layer> = {
  scrub: { square: 32, reach: 0, reachPerView: 1, thinFrom: 0.2, thinPower: 1.25, spread: 0.5, always: 8, seed: 1 },
  grass: { square: 16, reach: 25, reachPerView: 0.18, thinFrom: 0.16, thinPower: 1.3, spread: 0.5, always: 0, seed: 2 },
  trees: { square: 64, reach: 0, reachPerView: 2, thinFrom: 0.6, thinPower: 0.8, spread: 0, always: 12, seed: 3 },
};

export const GROWING = {
  /** Distance between the spots that are tried on High, before chance decides. Lower settings space them wider. */
  gap: { scrub: 1, grass: 1, trees: 4.6 },
  tuftsPerSpot: 4,
  /** Fewer plants are a little bigger: this much on a setting with hardly any. */
  sparseSize: 1.35,
  /** Chance of a plant where the photo is fully scrub, grass or trees. */
  scrubChance: 0.8,
  bushInGrassChance: 0.05,
  bunchgrassChance: 0.06,
  icePlantChance: 0.035,
  grassChance: 0.95,
  treeChance: 0.85,
  /** Creek trees start where the land around rises this many metres above them, and are common above the second number. */
  valley: [3, 9] as const,
  /** Clear strip between the gravel and a bush, then the same behind a guardrail. */
  roadGap: 0.35,
  railGap: 0.95,
  /** Nothing grows this close to the middle of a bridge. */
  bridgeHalfWidth: 6.5,
  /** Drivers must see a sign from this far away. */
  signSight: 70,
  /** Near the shore nothing grows below the first height, and plants are full-grown above the second. */
  spray: [2.5, 16] as const,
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
  /** Plants just outside the picture that are drawn anyway, so quick turns never show a gap. */
  marginDegrees: 14,
  /** In the truck's mirrors bushes reach this share of the usual distance, and on High the simplest models of bushes and trees start at it. */
  mirrorShare: 0.6,
  /** Close plants: brightness of the leaves against the ground photo, and strength of colour. */
  brightness: 1.02,
  richness: 0.85,
  /** Share of the mirror-like reflection that is kept. All of it would bleach every leaf seen against the sun. */
  shine: 0.2,
  /** Distant plants blend into the ground between these fractions of their reach. */
  blend: [0.12, 0.85] as const,
  /** Close to the camera that goes round the vehicle, plants fade away: from the second distance to their leaves on, and at the first they are gone. */
  clear: [0.8, 2.5] as const,
  /** The terrain draws its photo this bright. Must follow TerrainMaterial.ts, or distant plants stand out. */
  groundBrightness: 0.9,
};

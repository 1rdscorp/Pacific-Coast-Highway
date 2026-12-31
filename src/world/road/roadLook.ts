/**
 * Every number that decides what the highway looks like. Lengths are metres. Colours are linear
 * reflectance (0 = black, 1 = white); fresh asphalt is about 0.05, old asphalt 0.12 to 0.15, white paint 0.7.
 *
 * `tile` is how often a texture repeats. It must fit into 128 m a whole number of times, because
 * the road is built in pieces that long and the pattern has to carry on from one to the next.
 */
import { WHEEL_PATHS } from '../../map/puddles';
import { GRAVEL } from '../../map/vergeShape';

export const LOOK = {
  paint: {
    yellow: [0.52, 0.3, 0.042], white: [0.56, 0.55, 0.515],
    /** Two 6 inch yellow lines with a 3 inch gap, which is painted black so they stand out on pale concrete. */
    yellowWidth: 0.1524, yellowGap: 0.0762, black: [0.022, 0.022, 0.023],
    /** Caltrans edge line, 6 inches, centred this far from the middle of the road. */
    whiteWidth: 0.1524, whiteAt: 3.5,
    /** Share of the paint that has worn away, on the freshest and the oldest stretches. */
    wearLeast: 0.12, wearMost: 0.5,
    roughness: 0.62,
    /** Glass beads in it throw headlights back: candela per lux and square metre of a white line, as a share of its colour. A new line has twice that. */
    beads: 0.36,
    /** 1 = a line thinner than a pixel gets exactly its share of it; smaller keeps far lines easier to see. */
    farStrength: 0.62,
  },
  asphalt: {
    /** The scan shows stones of 7 to 15 mm. Every other patch has it turned and a little larger, so that no eye finds the repeat. */
    tile: 128 / 84, turnedTile: 128 / 70, mean: [0.115, 0.114, 0.102], tint: [1.0, 0.985, 0.95],
    /** Brightness of the darkest (newest) and lightest (oldest) stretch. */
    newest: 0.072, oldest: 0.122,
    /** Brightness of paved pullouts, which are older still. */
    pullout: 0.13,
    /** How much the pale stones stand out of the dark binder, 1 being as on the scan: where the surface is as it was laid, and where it has lost its binder. */
    contrast: [0.7, 1.25],
    /** Lane centre and the distance from it to each wheel path: `lane` and `wheel`. Puddles lie in the same ones. */
    ...WHEEL_PATHS,
    /** Tyres press the stones into the binder there and make it darker and smoother: shares of both. */
    pressed: 0.2, polish: 0.16,
    roughness: 0.9, bump: 1.0,
    /** How far the broken edge wanders to either side of its line. */
    ragged: 0.2,
  },
  /**
   * Dents ground into the middle of the road, under the yellow lines, to wake up whoever drifts across. Caltrans proposed them for Highway 1 in Monterey County in 2020;
   * they are 5 inches long and 5/16 inch deep, and here one every foot, half filled with paint and dirt. The car does not bounce on them; a steering wheel that pushes back rumbles (`rim.shakes.line` in config/physics.ts).
   */
  rumble: { every: 128 / 420, long: 0.127, wide: 0.34, deep: 0.004, dark: 0.2 },
  /**
   * Tar in cracks and joints: dark with the sun behind you, and pale against the light. `shine` is the share of a smooth surface's reflection that it has. With more
   * of it cracks glow like lava behind the brake lamps of a car at night.
   */
  tar: { colour: [0.021, 0.0205, 0.02], roughness: 0.52, shine: 0.7 },
  /** The picture that tools/textures/cracks.py draws: size of one panel, how many there are, and how deep the dark is in an open crack. */
  cracks: { wide: 4.4, long: 16, panels: 8, dark: 0.8 },
  gravel: {
    /** Only for Low, which has no scans of the land. */
    tile: 1.6, mean: [0.464, 0.319, 0.173],
    /** The terrain carries this gravel on beyond the verge, so keep it in step with SCANS.gravel.paint in groundLook.ts. */
    colour: [0.285, 0.247, 0.19],
    roughness: 0.96,
  },
  /** The hard dirt of a dirt road: tan, darker where tyres run. `wheels`: how far from its middle that is, metres, also on paved roads for one car. */
  track: { colour: [0.235, 0.17, 0.105], wheels: 0.78 },
  concrete: { tile: 128 / 60, mean: [0.258, 0.226, 0.157], colour: [0.268, 0.258, 0.232], mapRough: 0.775, roughness: 0.84, bump: 1.6, jointEvery: 6.4 },
  verge: {
    /** How far the edge of the gravel wanders, metres. Where it is on average, and at the foot of a rising bank, is in map/vergeShape.ts. */
    ...GRAVEL, wander: 0.6,
    /** It never ends sooner than this: terrain triangles nearer the road dip into the trench under it. */
    least: 1.9,
    /** Bare ground along the asphalt where the rest is overgrown: least and most width. map/roadEdge.ts knows the average. */
    strip: [0.05, 0.95],
    /** Fine gravel off the shoulder is dirt with a few stones: brightness compared with that of a pullout. */
    dirt: 0.72,
  },
  rain: {
    /** Roughness of a film of water on asphalt, how much less it is in the wheel tracks, and that of water that stands, by itself and what a downpour adds. */
    film: 0.36, smoother: 0.1, pool: 0.05, ruffled: 0.1,
    /** By so many millimetres the highest stones stand out of the lowest ones, and so much higher than a puddle the ground around it is still dark. */
    stones: 3, seeps: 5,
    /** Share of its brightness that soaked asphalt keeps. */
    soaked: 0.45,
    /** Muddy water on the gravel, and how deep it is when one sees no ground any more, millimetres. */
    mud: [0.085, 0.068, 0.045], murky: 14,
    /** Lamps mirrored in the road are never brighter than this at night, where a white wall in the sun is 1 by day: in the tar of a dry road, and in water. */
    lamps: [0.25, 1],
    /** So far away the road still mirrors what stands on it, metres. Beyond that it is the sky alone. */
    mirrors: 260,
  },
  /** How much of a smooth surface's mirror-like reflection is left on dry asphalt, whose pores swallow light. */
  shine: 0.5,
};

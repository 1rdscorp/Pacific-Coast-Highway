/**
 * Every number that decides what the highway looks like. Lengths are metres. Colours are linear
 * reflectance (0 = black, 1 = white); fresh asphalt is about 0.05, old asphalt 0.15, white paint 0.7.
 *
 * `tile` is how often a texture repeats. It must fit into 128 m a whole number of times, because
 * the road is built in pieces that long and the pattern has to carry on from one to the next.
 */
export const LOOK = {
  paint: {
    yellow: [0.52, 0.3, 0.042], white: [0.56, 0.55, 0.515],
    /** Two 6 inch yellow lines with a 3 inch gap, which is painted black so they stand out on pale concrete. */
    yellowWidth: 0.1524, yellowGap: 0.0762, black: [0.03, 0.03, 0.031],
    /** Caltrans edge line, 6 inches, centred this far from the middle of the road. */
    whiteWidth: 0.1524, whiteAt: 3.5,
    /** Share of the paint that has worn away, on the freshest and the oldest stretches. */
    wearLeast: 0.12, wearMost: 0.5,
    roughness: 0.62,
    /** 1 = a line thinner than a pixel gets exactly its share of it; smaller keeps far lines easier to see. */
    farStrength: 0.62,
  },
  asphalt: {
    tile: 2.56, mean: [0.198, 0.195, 0.167], tint: [1.0, 0.985, 0.96],
    /** Brightness of the darkest (newest) and lightest (oldest) stretch. */
    newest: 0.088, oldest: 0.142,
    /** Brightness of paved pullouts, which are older still. */
    pullout: 0.15,
    /** Lane centre and the distance from it to each wheel path. */
    lane: 1.75, wheel: 0.82,
    /** `mapRough` is the average of the roughness picture; `roughness` is what that average should mean. */
    mapRough: 0.69, roughness: 0.88,
    /** How much smoother traffic has made the wheel paths. */
    polish: 0.13,
    bump: 1.1,
    /** How far the broken edge wanders to either side of its line. */
    ragged: 0.2,
  },
  tar: { colour: [0.019, 0.0185, 0.018], roughness: 0.72, width: 0.055 },
  gravel: {
    tile: 1.6, mean: [0.464, 0.319, 0.173],
    /** The terrain carries this gravel on beyond the verge, so keep it in step with SCANS.gravel.paint in groundLook.ts. */
    colour: [0.285, 0.247, 0.19],
    mapRough: 0.52, roughness: 0.96, bump: 1.0,
  },
  concrete: { tile: 128 / 60, mean: [0.258, 0.226, 0.157], colour: [0.268, 0.258, 0.232], mapRough: 0.775, roughness: 0.84, bump: 1.6, jointEvery: 6.4 },
  verge: {
    /** Metres past the shoulder where gravel gives way to the landscape, and how far that edge wanders. */
    edge: 2.2, wander: 0.6,
    /** It never ends sooner than this: terrain triangles nearer the road dip into the trench under it. */
    least: 1.9,
    /** At the foot of a rising bank it ends here instead. The bank itself hides the trench. */
    atBank: 1.2,
  },
  /** How much of a smooth surface's mirror-like reflection is left. */
  shine: 0.5,
};

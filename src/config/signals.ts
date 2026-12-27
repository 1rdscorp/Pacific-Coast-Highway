/**
 * Turn signals and hazard lights: how fast they flash, and when the lever goes back by itself. By law (FMVSS 108) they flash 60 to 120 times a minute, and common
 * cars do it about 85 times.
 */
export const FLASHES = {
  /** Flashes a minute, and the share of the time in which the lamps are lit, 0 to 1. */
  perMinute: 85,
  lit: 0.5,
};

/**
 * A cam on the steering column puts the lever back: once the steering wheel has been turned `arms` degrees to the side of the signal, and has then come back to
 * `cancels` degrees from the middle. In common cars the first one is between 45 and 90 degrees; US patent 12,358,422 names 55.5 as a usual number.
 *
 * The bends of this road must not cancel anything. In the sharpest of them auto-drive turns the car's steering wheel by 53 degrees, and that of the truck, which has to
 * be turned much further, by 130. Hands on the keys do not keep so still: they get to 80 and 162. Pulling out onto the road or turning around takes a few hundred
 * degrees. The levers of many real trucks do not go back at all.
 */
export const CANCELS = {
  car: { arms: 90, cancels: 25 },
  truck: { arms: 200, cancels: 60 },
};

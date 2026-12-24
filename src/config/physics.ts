/**
 * ALL physics numbers live in this file. Change a value and save: with `npm run dev` the page reloads
 * with the new number. Units are metres, kilograms, seconds, newtons and radians unless a comment
 * says otherwise. (1 g = 9.81 m/s^2, 10 m/s = 22 mph, 0.1 rad = 6 degrees.)
 */
export const PHYSICS = {
  world: {
    gravity: 9.81,
    /** Physics ticks per second. 120 keeps stiff truck springs stable; lower is cheaper but bouncier. */
    ticksPerSecond: 120,
    /** Longest frame that is simulated in full. Slower frames play in slow motion instead of exploding. */
    maxFrameSeconds: 0.1,
  },

  /** Grip multiplier and rolling drag for each surface, dry. 1.0 = clean dry asphalt. */
  surfaces: {
    asphalt: { grip: 1.0, rolling: 0.012 },
    concrete: { grip: 0.97, rolling: 0.012 },
    gravel: { grip: 0.62, rolling: 0.03 },
    dirt: { grip: 0.6, rolling: 0.05 },
    grass: { grip: 0.45, rolling: 0.08 },
    sand: { grip: 0.4, rolling: 0.18 },
    rock: { grip: 0.75, rolling: 0.04 },
    water: { grip: 0.1, rolling: 0.6 },
  },

  /** Things you can hit. */
  scenery: {
    groundFriction: 0.8,
    guardrailFriction: 0.3,
    treeFriction: 0.7,
    guardrailHeight: 0.81,
    /** The concrete barriers across each end of the road. */
    closure: { width: 12.2, height: 0.81, thickness: 0.6 },
    bridgeRailHeight: 1.05,
    /** From the edge of a bridge deck to where the railing stops the car. More would let a wheel drop off the deck. */
    bridgeRailGap: 0.05,
    /** Solid ground and rails exist this far around the car. */
    colliderRadius: 320,
    /** After a jump to a new place the car is held still until everything this close is solid. */
    settleRadius: 60,
  },

  /**
   * Stage 1 stand-in car. It exists so the road can be driven and judged; the real sedan with proper
   * tyres, weight transfer and gearbox replaces it in Stage 2.
   */
  testCar: {
    mass: 1600, // about 3,500 lb
    size: { width: 1.84, height: 1.45, length: 4.85 },
    centreOfMassHeight: 0.55,
    /** Space between the road and the solid part of the body. */
    groundClearance: 0.3,
    /** Turning resistance about x (pitch), y (yaw) and z (roll) axes, kg m^2. */
    inertia: { pitch: 2500, yaw: 2800, roll: 600 },
    axleFront: 1.35, // ahead of the centre of mass
    axleRear: 1.45, // behind it
    halfTrack: 0.79,
    wheelRadius: 0.33,
    /** Friction of the bodywork, against anything it touches. Against rails and walls the lower of this and guardrailFriction counts. */
    bodyFriction: 0.6,
    suspension: {
      rest: 0.35, // spring length with no weight on it
      travel: 0.25,
      /** Bounces per second. Family cars are about 1.2 to 1.6, sports cars 2 and more. */
      rideFrequency: 1.5,
      /** Share of critical damping: soft when a wheel is pushed up by a bump, firm when it drops back. */
      bumpDamping: 0.3,
      reboundDamping: 0.65,
      /** Most force one wheel can push up with, newtons. Standing still each carries about 4,000. */
      maxForce: 18000,
    },
    /** How far the body leans in bends. 1 = as physics says, 0 = stays flat. */
    bodyRoll: 0.7,
    /** The part of that lean which Rapier's ready-made wheels already produce by themselves. */
    wheelRoll: 0.1,
    sideGrip: 1.0,

    enginePower: 150000, // watts, about 200 hp
    maxDriveForce: 6800,
    /** Share of the drive force available in reverse. */
    reversePower: 0.6,
    maxReverseSpeed: 9,
    topSpeed: 58, // 130 mph
    engineBraking: 700,
    airDrag: 0.42, // force = airDrag * speed^2

    brakeForce: 14500, // about 0.9 g on asphalt
    handbrakeForce: 6000,
    /** Seconds to press a pedal all the way with a key. Letting go takes a third of that. */
    throttleTime: 0.35,
    brakeTime: 0.2,
    /** Below this speed, with no pedal pressed, the brakes hold the car so it cannot creep on a hill. */
    autoHoldSpeed: 0.3,
    /** Holding the brake down further than `reversePedal` (0 to 1) for this many seconds after stopping selects reverse. */
    reverseDelay: 0.35,
    reversePedal: 0.3,

    steering: {
      maxAngle: 0.58, // at the front wheels
      /** Full lock never asks for more sideways pull than this (m/s^2), so fast driving stays calm. */
      corneringLimit: 7.5,
      /** Seconds from straight ahead to full lock while a key is held: standing still, and at 30 m/s. */
      turnTime: { slow: 0.3, fast: 0.75 },
      /** Seconds from full lock back to straight ahead after letting go. */
      returnTime: { slow: 0.2, fast: 0.4 },
    },
  },

  /** How auto-drive behaves. */
  autopilot: {
    /** Metres from the centreline to the middle of the lane. */
    laneCentre: 1.8,
    /** Sideways pull it accepts in bends, m/s^2 (2.9 = 0.3 g). It slows down to stay below this. */
    cornering: 2.9,
    /** Gentle braking it plans ahead with, m/s^2. */
    braking: 1.5,
    /** Most throttle it uses, 0 to 1. */
    throttle: 0.55,
    /** How firmly it steers back to the middle of the lane. Higher is quicker but more nervous. */
    steerResponse: 1.5,
    /** Sharpest angle to the road when it has to come back from the verge or the other lane. */
    returnAngle: 0.3,
    /** Speed while it is well outside its lane, m/s. */
    returnSpeed: 9,
    /** It stops this far before the end of the map. */
    stopBeforeEnd: 20,
  },
};

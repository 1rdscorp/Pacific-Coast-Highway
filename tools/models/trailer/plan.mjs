// Where everything on the trailer is: a 53 ft dry van on two axles. Metres; x to the left, y up from the road, z forward from the
// kingpin. "Behind the nose" is how the makers' drawings count: at(2) is 2 m behind the front wall.
//
// The first block has to fit `trailer` and `truck.wheels` in src/config/physics.ts; tests/unit/trailerModel.test.ts compares them.
export const NOSE = 0.914;
export const LENGTH = 16.15;
export const HALF = 1.3;
export const TOP = 4.11;
/** Underside of the plate that lies on the tractor. */
export const FLOOR = 1.19;
export const TRACK = 1.96;
export const AXLES = [-11.57 + 1.245 / 2, -11.57 - 1.245 / 2];
export const TYRE = { radius: 0.508, width: 0.28, apart: 0.34 };
/** The legs behind the kingpin: their middle, how far the soles are below the floor when they are up, and at most. */
export const LEGS = { z: -2.6, x: 1.0, raised: 0.8, longest: 1.6 };

/** The rubber bumpers, the very end of the trailer. The rear frame ends a little ahead of them, and the doors lie in the frame. */
export const TAIL = NOSE - LENGTH;
export const REAR = TAIL + 0.07;
export const DOOR = REAR + 0.028;

export const at = (behindNose) => NOSE - behindNose;

/** The walls between the rails, and their sheet, which lies a little further in than the rails. */
export const WALL = { low: 1.44, high: 3.955, x: 1.29 };
/** Radius of the rounded front corners. */
export const CORNER = 0.12;
/** Where the side wall begins behind the front corner and ends at the rear frame. */
export const SIDE = { front: NOSE - CORNER - 0.05, rear: REAR + 0.075 };
/** The posts inside the walls stand 16 inches apart; every third one holds the edges of two sheets. */
export const POST = 0.4064;
export const FIRST_POST = SIDE.front - 0.03;

/** The lower edge of the side rails: high over the tractor, lower behind it. The step lies between the two places. */
export const HEM = { front: 1.198, rear: 1.145, step: [at(2.62), at(2.8)] };
export const hem = (z) => {
  const t = Math.min(1, Math.max(0, (HEM.step[0] - z) / (HEM.step[0] - HEM.step[1])));
  return HEM.front + (HEM.rear - HEM.front) * t;
};

// The plan of the truck: where its big parts are. Truck makers measure from the front axle, and so do all scripts in this folder:
//   x  metres to the left of the middle (both sides are alike)      y  height above the road
//   z  metres ahead of the front axle; what lies behind it is negative
// At the very end parts/tractor.mjs moves everything so that the kingpin of the trailer is at 0.
//
// AXLES, WHEEL, TRACK, KINGPIN and FRAME.end have to agree with `truck` in src/config/physics.ts; a test looks after that.

/** Where the kingpin of the trailer stands in the fifth wheel, and the height of the plate that it stands on. */
export const KINGPIN = { z: -5.61, y: 1.19 };
export const AXLES = { front: 0, drive: [-5.23, -6.55] };
/** From the middle of the truck to the middle of a front tire, and to the middle between the two tires of a pair. */
export const TRACK = { front: 1.02, rear: 0.93 };
/** Radius and width of a tire, and the distance between the middles of the two tires of a pair. */
export const WHEEL = { radius: 0.508, width: 0.28, dual: 0.34 };
/** Two steel channels: outer faces, lower and upper edge, width of the flanges, and where they end. */
export const FRAME = { out: 0.433, low: 0.745, top: 1.01, flange: 0.088, end: -7.37 };
/** The sleeper: its rear wall, and the end of the side fairings behind it. */
export const SLEEPER = { wall: -3.55, fairings: -4.1 };
/** Lower edge of cab and sleeper. */
export const SILL = 1.05;
/** The opening over a front wheel, seen from the side: middle [z, y] and radius. It has to clear the wheel pushed up by 10 cm. */
export const ARCH = { z: 0, y: 0.548, r: 0.625 };
/** Distance from the edge of that opening; negative inside. */
export const fromArch = (z, y) => Math.hypot(z - ARCH.z, y - ARCH.y) - ARCH.r;

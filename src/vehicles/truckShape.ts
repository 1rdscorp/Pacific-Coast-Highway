/**
 * The outline of the tractor and its trailer as a few plain boxes: for signs and posts that they run into, and for the shade and the
 * dust around them. The boxes overlap, so that there is no gap to slip into. What is solid for the physics engine is in truckSpec.ts.
 * Sizes come from config/physics.ts; the few that only matter here are below, measured on real trucks.
 */
import { PHYSICS } from '../config/physics';
import type { Wheel } from './parts/Wheel';
import { kingpin, PLATE, type LoadName } from './truckSpec';
import type { Box } from './Vehicle';

const { truck: TRUCK, trailer: VAN } = PHYSICS;

/** Top of the fenders and of the panels between the wheels, metres above the road. */
const FENDERS = 1.2;
/** Hood and cab are narrower than the sleeper: shares of its width. Under the cab's own roof the windshield ends, metres above the road. */
const HOOD = 0.75;
const CAB = { width: 0.86, top: 2.8 };
/** The sleeper with its tall roof starts this far behind the windshield, metres. */
const SLEEPER = 1.4;
/** The thin panels behind the sleeper that cover the gap to the trailer on either side: thickness, and how far back they reach, metres. */
const FAIRING = { thick: 0.05, long: 0.55 };
/** The two rails of the frame with what hangs between them: width, and height of their underside, metres. */
const RAILS = { width: 0.86, under: 0.73 };
/** One leg of the trailer, and the bars between the legs: thickness, and underside, metres. */
const LEG = 0.25;
const BRACE = { thick: 0.12, under: 0.7 };
/** The panels between legs and wheels that keep the wind from under the trailer: underside, thickness, and from where to where behind the kingpin, metres. */
const SKIRT = { under: 0.28, thick: 0.05, from: 3.8, to: 9.8 };
/** The bar across the back that keeps cars from getting under the trailer: share of its width, underside, and where it is ahead of the end, metres. */
const BAR = { width: 0.92, under: 0.5, from: 0.05, to: 0.3 };

/** A box from one height, and from one place along the vehicle, to another. */
const box = (width: number, [y0, y1]: [number, number], [z0, z1]: [number, number], x = 0): Box =>
  ({ x, y: (y0 + y1) / 2, z: (z0 + z1) / 2, width, height: y1 - y0, length: z1 - z0 });

/** From standing on y = 0 under the kingpin into the frame of a body, whose origin is its centre of mass. */
const into = (boxes: Box[], height: number, pin: number): Box[] => boxes.map((b) => ({ ...b, y: b.y - height, z: b.z + pin }));

export function tractorParts(): Box[] {
  const { size: { width, height }, bodywork, wheelbase, fifthWheel, tandem, wheels } = TRUCK;
  const { clearance, hood, frameTop } = bodywork;
  const axle = wheelbase - fifthWheel.ahead;
  const [nose, glass, back, end] = [axle + bodywork.nose, axle - bodywork.windshield, axle - bodywork.cabBack, axle - bodywork.end];
  const reach = tandem / 2 + wheels.radius;
  return into([
    box(width, [clearance, FENDERS], [back, nose]),
    box(width * HOOD, [clearance, hood], [glass - SLEEPER, nose - 0.1]),
    box(width * CAB.width, [clearance, CAB.top], [back, glass]),
    box(width, [clearance, height], [back, glass - SLEEPER]),
    ...[1, -1].map((side) => box(FAIRING.thick, [clearance, height], [back - FAIRING.long, back], (side * (width - FAIRING.thick)) / 2)),
    box(RAILS.width, [RAILS.under, frameTop], [end, back + 0.5]),
    box(width, [clearance, frameTop], [-fifthWheel.ahead - reach, -fifthWheel.ahead + reach]),
  ], TRUCK.centerOfMassHeight, PLATE.z);
}

export function trailerParts(load: LoadName): Box[] {
  const { size: { width, height, length }, kingpin: setback, floor, clearance, wheelbase, tandem, legs } = VAN;
  const reach = tandem / 2 + TRUCK.wheels.radius;
  const end = setback - length;
  return into([
    box(width, [floor, height], [end, setback]),
    box(width * 0.98, [clearance, floor + 0.2], [-wheelbase - reach, -wheelbase + reach]),
    ...[1, -1].flatMap((side) => [
      box(LEG, [floor - legs.raised, floor + 0.2], [-legs.behind - LEG / 2, -legs.behind + LEG / 2], side * legs.aside),
      box(SKIRT.thick, [SKIRT.under, floor + 0.2], [-SKIRT.to, -SKIRT.from], (side * (width - SKIRT.thick)) / 2),
    ]),
    box(2 * legs.aside, [BRACE.under, floor + 0.2], [-legs.behind - BRACE.thick / 2, -legs.behind + BRACE.thick / 2]),
    box(width * BAR.width, [BAR.under, floor + 0.2], [end + BAR.from, end + BAR.to]),
  ], VAN.loads[load].centerOfMassHeight, kingpin(load).z);
}

/** A box around each tyre or pair of tyres. */
export const wheelBoxes = (wheels: readonly Wheel[]): Box[] => wheels.map(({ spec: { x, y, z, radius, width, dual = 0 } }) =>
  ({ x, y, z, width: width + dual, height: 2 * radius, length: 2 * radius }));

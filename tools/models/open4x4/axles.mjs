// The two axles and what holds them. An axle is one stiff beam from wheel to wheel: when one wheel climbs on a rock the other one leans with it. Each thing here is an object of
// its own, which the game moves (docs/MODELS.md, "Axles, springs and arms"), so there are few triangles in it.
import { THREE } from '../lib.mjs';
import { drum, tube } from '../shared/bars.mjs';
import { evenly } from '../shared/curves.mjs';
import { block, contour, placed, spun } from '../shared/forms.mjs';
import { AXLE, fitted, HEX, TIRE } from './plan.mjs';

const Y = TIRE.radius;
/**
 * Where the tubes end and the knuckles of the wheels begin, and how far beside the middle the differential in front sits: to the left, as the shaft does that turns it. As `housing()` in
 * src/vehicles/Open4x4.ts.
 */
const END = 0.625;
const SIDE = { front: 0.25, rear: 0 };
/** From the middle of the car to the springs. They stand further in than the wheels reach when they steer. */
const SPRING = 0.440;

/** The housing of a differential with its cover, which looks away from the middle of the car. */
function pumpkin(x, z, way) {
  const shell = spun(contour([[0.070, -0.105, 0.02], [0.124, -0.050, 0.05], [0.133, 0.030, 0.02], [0.141, 0.032, 0.004], [0.141, 0.046, 0.004], [0.110, 0.050, 0.02], [0.072, 0.092, 0.03],
    [0, 0.098]], { steps: 1, flip: true }), 14);
  const nose = spun(contour([[0.048, -0.150], [0.075, -0.100]], { steps: 1, flip: true }), 10);
  return placed([shell, nose], [x, Y, z], [0, way > 0 ? 0 : Math.PI, 0]);
}

export function axle(end) {
  const z = AXLE[end];
  const way = end === 'front' ? 1 : -1;
  const pad = (s) => placed(block(0.122, 0.014, 0.122, 0.003), [s * SPRING, Y + 0.046, z]);
  const lower = (s) => placed(block(0.045, 0.100, 0.070, 0.006), [s * 0.400, Y - 0.045, z - way * 0.060]);
  return [
    ...fitted('satin', HEX.frame, drum([-END, Y, z], [END, Y, z], 0.041, { sides: 12 }), ...[1, -1].flatMap((s) => [...pad(s), ...lower(s)]),
      // the rod that joins both wheels so that they steer together
      ...(end === 'front' ? [drum([-0.640, Y - 0.015, z + 0.168], [0.640, Y - 0.015, z + 0.168], 0.0155, { sides: 8 })] : [])),
    ...fitted('satin', 0x2c3032, pumpkin(SIDE[end], z, way)),
  ];
}

/** A coil spring between axle and frame. */
export function spring(side, end) {
  const [low, high, turns] = [Y + 0.054, 0.760, 5.5];
  const steps = Math.round(turns * 9);
  const helix = evenly(0, 1, steps).map((t) => {
    const a = t * turns * 2 * Math.PI;
    return [side * SPRING + 0.052 * Math.cos(a), low + (high - low) * t, AXLE[end] + 0.052 * Math.sin(a)];
  });
  return fitted('satin', HEX.hook, tube(helix, 0.0075, { sides: 5, steps }));
}
/**
 * A shock absorber in two pieces, so that it can slide in and out: a tube that hangs from the frame down to past its middle, and a rod that stands on the axle and reaches up into it.
 * [metres from the middle, height, metres ahead of the axle in front and behind it at the rear]. Those at the rear stand beside the boxes over the wheels.
 */
const SHOCK = { front: { low: [0.455, Y - 0.030, 0.095], high: [0.440, 0.965, 0.125] }, rear: { low: [0.548, Y - 0.030, 0.095], high: [0.545, 0.945, 0.135] } };
export function shock(side, end) {
  const way = end === 'front' ? 1 : -1;
  const at = ([x, y, z]) => [side * x, y, AXLE[end] + way * z];
  const [low, high] = [at(SHOCK[end].low), at(SHOCK[end].high)];
  const mid = (t) => low.map((v, k) => v + (high[k] - v) * t);
  return [...fitted('satin', 0x8e9497, drum(mid(0.34), high, 0.0265, { sides: 9 })), ...fitted('chrome', null, drum(low, mid(0.68), 0.0090, { sides: 6 })),
    ...fitted('satin', HEX.frame, drum(low.map((v, k) => v - (k ? 0 : 0.018)), low.map((v, k) => v + (k ? 0 : 0.018)), 0.016, { sides: 7 }))];
}

/** Arms and shafts, [name, place on the frame, place on the axle, radius]. */
const ARMS = [
  ...[['left', 1], ['right', -1]].flatMap(([name, s]) => [
    [`link_front_${name}_low`, [s * 0.345, 0.405, 0.350], [s * 0.400, Y - 0.075, 1.165], 0.020], [`link_front_${name}_high`, [s * 0.330, 0.560, 0.700], [s * 0.345, Y + 0.095, 1.180], 0.015],
    [`link_rear_${name}_low`, [s * 0.345, 0.405, -0.330], [s * 0.400, Y - 0.075, -1.165], 0.020], [`link_rear_${name}_high`, [s * 0.330, 0.560, -0.760], [s * 0.240, Y + 0.085, -1.180], 0.015],
  ]),
  ['link_front_bar', [0.400, 0.640, 1.085], [-0.480, Y + 0.040, 1.100], 0.016], ['link_rear_bar', [-0.400, 0.640, -1.360], [0.480, Y + 0.040, -1.340], 0.016],
  ['link_steering', [0.385, 0.600, 1.480], [-0.560, Y + 0.020, 1.420], 0.014],
  ['link_shaft_front', [0.200, 0.430, 0.120], [SIDE.front, Y + 0.010, 1.080], 0.026], ['link_shaft_rear', [-0.060, 0.430, -0.160], [SIDE.rear, Y + 0.010, -1.080], 0.030],
];
/** [[name, shapes], ...] */
export const arms = () => ARMS.map(([name, from, to, radius]) => [name, fitted('satin', name.includes('shaft') ? 0x3a3c3e : HEX.frame, drum(from, to, radius, { sides: 7, bulge: radius * 0.6 }))]);

/** From a shape that was turned round z to one round the axle of a wheel, which begins ahead of it (1) or behind it (-1). */
const aside = (side, way) => new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, way), new THREE.Vector3(0, -way * side, 0), new THREE.Vector3(side, 0, 0));
/** What turns with a front wheel but does not roll, and at the rear only holds the brake: the knuckle and the caliper over the disc, measured from the middle of the wheel. */
export function caliper(side, end) {
  const way = end === 'front' ? -1 : 1;
  const grip = spun(contour([[0.112, 0.016], [0.112, 0.052, 0.006], [0.176, 0.052, 0.008], [0.176, -0.026, 0.008], [0.112, -0.026]], { steps: 1, flip: true }), 7, { from: -0.42, to: 0.42 });
  return [
    ...fitted('satin', HEX.hook, grip.applyMatrix4(aside(side, way))),
    ...fitted('satin', HEX.frame, drum([side * -0.165, 0, 0], [side * -0.02, 0, 0], 0.052, { sides: 10 }),
      ...(end === 'front' ? [drum([side * -0.150, -0.105, 0], [side * -0.120, 0.105, 0], 0.030, { sides: 8 }), ...placed(block(0.045, 0.035, 0.175, 0.008), [side * -0.150, -0.015, 0.085])] : [])),
  ];
}

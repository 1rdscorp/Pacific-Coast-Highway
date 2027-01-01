// What moves between the wheels and the frame: in front two arms, a shaft and a tie rod for each wheel and a spring round a shock absorber; behind a beam axle with its differential on four arms, a rod
// across, two springs and two shock absorbers. All of it is drawn as it is while the SUV stands level. The game finds these objects by their names and lets them follow the wheels: see docs/MODELS.md.
import { box, put, THREE } from '../lib.mjs';
import { beam, both, drum } from '../shared/bars.mjs';
import { evenly, lerp } from '../shared/curves.mjs';
import { mirrored } from '../shared/skin.mjs';
import { turned } from '../shared/solids.mjs';
import { HEX, made } from './finish.mjs';
import { AXLE, WHEEL } from './shape.mjs';

const HUB = WHEEL.radius;

/** A coil from one place up to another. */
function coil(low, high, radius, { turns, wire = 0.0075, sides = 5, steps = 11 }) {
  const along = new THREE.Vector3(...high).sub(new THREE.Vector3(...low));
  const long = along.length();
  const points = evenly(0, turns, turns * steps).map((t) => new THREE.Vector3(radius * Math.cos(t * 2 * Math.PI), lerp(wire, long - wire, t / turns), radius * Math.sin(t * 2 * Math.PI)));
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length - 1, wire, sides);
  g.deleteAttribute('uv');
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...low), turn, new THREE.Vector3(1, 1, 1)));
}
/** A shock absorber between two places: a tube that hangs on the upper one, and out of it a rod down to the lower one. */
function shock(low, high, radius) {
  const at = (t) => low.map((v, k) => lerp(v, high[k], t));
  return [made('satin', HEX.damper, drum(at(0.34), at(0.97), radius, { sides: 10 })), made('chrome', null, drum(at(0), at(0.60), radius * 0.38, { sides: 6 })),
    made('satin', HEX.frame, drum(at(0.30), at(0.36), radius * 1.12, { sides: 10 }))];
}

/** In front, on the left: [name without its side, parts]. */
const FRONT = (z = AXLE.front) => [
  ['arm_lower', [made('satin', HEX.cast, ...[0.20, -0.20].flatMap((off) => beam([0.375, 0.330, z + off], [0.700, 0.285, z], 0.050, 0.042, { caps: true })),
    ...beam([0.47, 0.318, z + 0.135], [0.47, 0.318, z - 0.135], 0.055, 0.030), drum([0.700, 0.262, z], [0.700, 0.330, z], 0.032, { sides: 10 }))]],
  ['arm_upper', [made('satin', HEX.cast, ...[0.13, -0.13].flatMap((off) => beam([0.440, 0.655, z + off], [0.655, 0.620, z - 0.01], 0.034, 0.028, { caps: true })))]],
  ['arm_shaft', [made('satin', HEX.frame, drum([0.165, 0.415, z], [0.700, HUB, z], 0.018, { sides: 8 })),
    made('dull', HEX.rubber, drum([0.180, 0.415, z], [0.270, 0.4125, z], 0.050, { sides: 10, bulge: 0.01 }), drum([0.600, 0.404, z], [0.690, HUB, z], 0.054, { sides: 10, bulge: 0.01 }))]],
  ['arm_tie', [made('satin', HEX.cast, drum([0.330, 0.375, z + 0.165], [0.690, 0.372, z + 0.150], 0.011, { sides: 7 }))]],
  ['spring', [made('satin', HEX.spring, coil([0.545, 0.430, z], [0.505, 0.790, z], 0.054, { turns: 6 }))]],
  ['shock', shock([0.575, 0.322, z], [0.500, 0.800, z], 0.030)],
];

/** Behind, on the left. The lower arms and the shock absorbers stand on brackets of the axle. */
const REAR = (z = AXLE.rear) => [
  ['spring', [made('satin', HEX.spring, coil([0.505, 0.452, z + 0.02], [0.505, 0.630, z + 0.02], 0.056, { turns: 4, wire: 0.008 }))]],
  ['shock', shock([0.560, 0.330, z - 0.110], [0.500, 0.720, z - 0.190], 0.026)],
];
const LINKS = (z = AXLE.rear) => [
  ['link_lower', [made('satin', HEX.cast, drum([0.470, 0.385, -0.700], [0.520, 0.325, z + 0.060], 0.022, { sides: 8 }))]],
  ['link_upper', [made('satin', HEX.cast, drum([0.370, 0.520, -0.830], [0.330, 0.500, z + 0.040], 0.018, { sides: 8 }))]],
];

/** The beam behind: two tubes, the round housing of the differential with its cover, and the brackets that springs, arms and shock absorbers stand on. */
function beamAxle(z = AXLE.rear) {
  const tubes = [1, -1].map((s) => drum([s * 0.09, HUB, z], [s * 0.700, HUB, z], 0.041, { sides: 12 }));
  // a pear turned round the line of travel: pinion ahead, the cover with its rim of bolts behind
  const pear = turned([[0.045, 0.245], [0.050, 0.150], [0.098, 0.090], [0.146, 0.045], [0.150, 0], [0.156, -0.004], [0.156, -0.020], [0.120, -0.062], [0.060, -0.088], [0, -0.092]], 18,
    { crease: 0.5 }).rotateY(-Math.PI / 2);
  const brackets = both([put(box(0.13, 0.014, 0.14), 0.505, 0.446, z + 0.02), ...[0.515 - 0.03, 0.515 + 0.03].map((x) => box(0.010, 0.115, 0.075, x, 0.352, z + 0.05)),
    box(0.012, 0.115, 0.050, 0.560, 0.345, z - 0.085), put(box(0.05, 0.10, 0.05), 0.330, 0.455, z + 0.030)]);
  const plates = both([turned([[0.040, 0], [0.085, 0.006], [0.150, 0.006], [0.150, 0.014]], 16, { crease: 0.4 }).translate(0.690, HUB, z)]);
  return [made('satin', HEX.cast, ...tubes, pear.translate(0, HUB - 0.005, z)), made('satin', HEX.frame, brackets, plates)];
}

/** [name, parts] of everything that the game moves. */
export function axles() {
  const sided = (list,
    end) => list.flatMap(([name, parts]) => [1, -1].map((side) => [`${name}_${end}${side > 0 ? 'l' : 'r'}`, parts.map(([shapes, ...look]) => [side > 0 ? shapes : shapes.map(mirrored), ...look])]));
  const links = LINKS().flatMap(([name, parts]) => [1, -1].map((side) => [`${name}_${side > 0 ? 'left' : 'right'}`, parts.map(([shapes, ...look]) => [side > 0 ? shapes : shapes.map(mirrored), ...look])]));
  return [
    ['axle_rear', beamAxle()], ...sided(FRONT(), 'f'), ...sided(REAR(), 'r'), ...links,
    ['link_shaft_rear',
      [made('steel', 0x55585a, drum([0, 0.425, -0.06], [0, 0.398, AXLE.rear + 0.24], 0.034, { sides: 10 })),
        made('satin', HEX.cast, drum([0, 0.397, AXLE.rear + 0.26], [0, 0.399, AXLE.rear + 0.20], 0.046, { sides: 10 }))]],
    ['link_across', [made('satin', HEX.cast, drum([0.480, 0.560, AXLE.rear - 0.15], [-0.470, 0.455, AXLE.rear - 0.12], 0.016, { sides: 8 }))]],
  ];
}

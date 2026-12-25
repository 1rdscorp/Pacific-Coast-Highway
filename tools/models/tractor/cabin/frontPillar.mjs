// The trim of the pillars between windshield and doors: a smooth cover from the dashboard up to the shelf, with a handle to hold on to while
// climbing in. It lies over the lining (lining.mjs) and reaches just around the edges of both windows.
import { THREE } from '../../lib.mjs';
import { both, tube } from '../../shared/bars.mjs';
import { evenly, lerp, root } from '../../shared/curves.mjs';
import { sheet } from '../../shared/solids.mjs';
import { FRAMES } from '../cabPanels.mjs';
import { linedBy } from '../cabShape.mjs';
import { Kit } from './kit.mjs';
import { DEEP, groove, NEAR } from './lining.mjs';
import { made } from './looks.mjs';
import { block } from './shapes.mjs';

const { windshield, doorWindow, PRINT, SEAL } = FRAMES;
/** From under the edge of the dashboard to behind the shelf over the windshield, y. Beside the windshield it begins higher up than at the door. */
const [LOW, HIGH, HIGHER] = [2.00, 2.74, 0.095];
/** The section from the windshield (0) to the door (1), seen from above: [share of the way, how far it bulges into the cab, metres]. */
const SECTION = [
  [0, 0], [0.012, 0.0055], [0.045, 0.0105], [0.11, 0.0145], [0.28, 0.0190], [0.5, 0.0205], [0.72, 0.0190], [0.89, 0.0145], [0.955, 0.0105], [0.988, 0.0055], [1, 0],
];

/** A straight line through the places where a window ends at two heights. */
function along(end) {
  const [a, b] = [2.20, 2.50];
  const [at, there] = [end(a), end(b)];
  return (y) => lerp(at, there, (y - a) / (b - a));
}
/** Edge of the windshield, x, and front edge of the door's window, z. Both windows have straight edges here. */
const front = along((y) => root((x) => windshield(x, y) + PRINT, 0.6, 1.0));
const rear = along((y) => root((z) => doorWindow(z, y) + SEAL, -1.0, -0.5));

/** How far its edges reach into the openings of the windows, metres. They lie just over the lining, and what closes them ends just in it. */
const REACH = 0.0025;
const over = (more) => linedBy((x, y) => lerp(NEAR, DEEP, groove(y)) + more);
const [COVER, BEHIND] = [over(0.002), over(-0.0005)];

/** Both edges at a height, [x, z]. */
function edges(y, formula = COVER) {
  const [x, z] = [front(y) - REACH, rear(y) - REACH];
  return [[x, root((q) => formula(x, y, q), -1.3, -0.2)], [root((q) => formula(q, y, z), 0.5, 1.1), z]];
}

/** A place on the trim: at a height, a share of the way from the windshield to the door, and `out` metres off a straight line between the edges. */
function at(y, share, out) {
  const [[x0, z0], [x1, z1]] = edges(y);
  const l = Math.hypot(x1 - x0, z1 - z0);
  return [lerp(x0, x1, share) + ((z1 - z0) / l) * out, y, lerp(z0, z1, share) - ((x1 - x0) / l) * out];
}

function trim() {
  const rows = evenly(0, 1, 16).map((t) => {
    const y = (share) => lerp(lerp(LOW, HIGH, t), HIGH, (1 - share) * (HIGHER / (HIGH - LOW)));
    const [[x0, z0], [, [x1, z1]]] = [edges(y(0), BEHIND)[0], edges(y(1), BEHIND)];
    return [[x0, y(0), z0], ...SECTION.map(([share, out]) => at(y(share), share, out)), [x1, y(1), z1]];
  });
  const middle = at(2.36, 0.5, 0.5);
  return made('soft', 'oat', sheet(rows, (p, n) => n[0] * (middle[0] - p[0]) + n[2] * (middle[2] - p[2]), 1.2));
}

function handle() {
  const kit = new Kit();
  const [low, high, share] = [2.235, 2.430, 0.52];
  const surface = 0.0205;
  const line = [[low, 0], [low + 0.003, 0.034], [low + 0.027, 0.050], [(low + high) / 2, 0.053], [high - 0.027, 0.050], [high - 0.003, 0.034], [high, 0]];
  kit.interior.push(...made('rubber', 'graphite', tube(line.map(([y, out]) => at(y, share, surface + out)), 0.0105, { sides: 12, steps: 20 })));
  for (const y of [low, high]) {
    const [foot, off, above] = [at(y, share, surface - 0.002), at(y, share, 1), at(y + 0.01, share, surface - 0.002)].map((p) => new THREE.Vector3(...p));
    const out = off.sub(foot).normalize();
    const up = above.sub(foot).addScaledVector(out, -above.dot(out)).normalize();
    const place = new THREE.Matrix4().makeBasis(up.clone().cross(out), up, out).setPosition(foot);
    kit.add(place, 'hard', 'charcoal', block(0.034, 0.052, 0.012, { r: 0.015, e: 0.004, corner: 5 }));
  }
  return kit.interior;
}

/** Trims and handles of both pillars. */
export const frontPillars = () => both([...trim(), ...handle()]);

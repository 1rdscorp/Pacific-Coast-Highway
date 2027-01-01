// Puts the inside of the open 4x4 together: what is only worth seeing from near by in the object `cabin`, with the parts that move as its children, and a plain one for the view from
// further away, `cabin_far`. The tub, the windshield and the hoop belong to the body, because in an open car everybody sees them.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { THREE } from '../../lib.mjs';
import { paint } from '../../parts/roadside.mjs';
import { coarser, surface } from '../../shared/coarse.mjs';
import { placed } from '../../shared/forms.mjs';
import { texture } from '../../shared/pictures.mjs';
import { mirrored } from '../../shared/skin.mjs';
import { weld } from '../../shared/surfaces.mjs';
import { inside } from '../mirrors.mjs';
import { buckle, hanging } from './belts.mjs';
import { centre, screen } from './centre.mjs';
import { cluster } from './cluster.mjs';
import { dashboard } from './dashboard.mjs';
import { HEX, surfaces, WHEEL } from './plan.mjs';
import { seats } from './seats.mjs';
import { column, steeringWheel } from './steering.mjs';

const both = (list) => list.flatMap((g) => [g, mirrored(g)]);

/**
 * Which shapes one can make out from some way off, square metres, and how far the plain ones may be off, metres: less than in a closed car, because whoever drives behind looks right onto
 * the seats, and the channels in them have to be there.
 */
const [LEAST, OFF] = [0.004, 0.0016];
/** The color of a shape: the average of its corners. */
function colorOf({ attributes: { color } }) {
  const sum = [0, 0, 0];
  for (let k = 0; k < color.count; k++) for (let c = 0; c < 3; c++) sum[c] += color.getComponent(k, c) / color.count;
  return new THREE.Color(...sum);
}
const isSeam = ({ attributes: { color } }) => color.getX(0) + color.getY(0) + color.getZ(0) > 2.99; // its colors are on a picture
const plain = (shapes) => shapes.filter((g) => !isSeam(g) && surface(g) > LEAST).flatMap((g) => paint(colorOf(g), coarser(g, OFF, 1)));

/** Adds both insides to a model. Gives the shapes of the fine one that stand still: they throw shade into the tub. */
export async function addCabin(m) {
  const { module: { PHYSICS } } = await runnerImport(resolve(dirname(fileURLToPath(import.meta.url)), '../../../../src/config/physics.ts'), { configFile: false, logLevel: 'error' });
  const [dials, map, mirror] = [await cluster(PHYSICS.open4x4.engine.redline), screen(), inside()];
  const still = [...dashboard(), ...dials.interior, ...map.interior, ...centre(), ...column(), ...seats(), ...both([...hanging(), ...buckle()]), ...mirror.interior];
  const look = surfaces.material(m, 'interior', { vertexColors: 'small' });
  const gauge = m.material('gauge', 0xffffff, { roughness: 0.55 }).setBaseColorTexture(texture(m, 'dials', dials.drawing.png()));
  const flat = (color, shapes) => paint(color, shapes.map((g) => (g.index ? g.toNonIndexed() : g.clone())));
  const far = [...plain([...still, ...placed(steeringWheel(), WHEEL.at, [WHEEL.tilt, 0, 0])]), ...flat(HEX.gloss, dials.gauge), ...flat(0x566054, map.screen), ...flat(0x7b8084, mirror.glass)];
  const cabin = m.node('cabin');
  m.mesh('cabin_still', [
    [weld(still), look], [weld(dials.gauge), gauge], [dials.display, m.material('display', 0x050607, { roughness: 0.3 })], [map.screen, m.material('screen', 0x050607, { roughness: 0.2 })],
    [mirror.glass, m.material('mirror_inside', 0x9fa6aa, { roughness: 0.04 })],
  ], { parent: cabin, packed: true });
  m.mesh('steering_wheel', [[weld(steeringWheel()), look]], { parent: cabin, position: WHEEL.at, rotation: [WHEEL.tilt, 0, 0] });
  for (const [name, shapes, place] of dials.needles) m.mesh(name, [[weld(shapes), gauge]], { parent: cabin, ...place });
  m.mesh('cabin_far', [[weld(far), m.material('interior_far', 0xffffff, { roughness: 0.85, vertexColors: 'small', compact: true })]], { packed: true });
  return still;
}

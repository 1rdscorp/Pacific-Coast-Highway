// Puts the cabin together: everything that is only worth seeing from near by, in the object 'cabin' with the parts that move as its children, and the plain one
// for the view from further away, 'cabin_far'.
import { paint } from '../../parts/roadside.mjs';
import { placed } from '../../shared/forms.mjs';
import { texture } from '../../shared/pictures.mjs';
import { mirrored } from '../../shared/skin.mjs';
import { weld } from '../../shared/surfaces.mjs';
import { belts } from './belts.mjs';
import { centre } from './centre.mjs';
import { cluster } from './cluster.mjs';
import { dashboard } from './dashboard.mjs';
import { doors } from './doors.mjs';
import { farCabin } from './far.mjs';
import { floor } from './floor.mjs';
import { gauges } from './gauges.mjs';
import { insideMirror } from './mirror.mjs';
import { overhead } from './overhead.mjs';
import { HEX, surfaces, WHEEL } from './plan.mjs';
import { linings } from './roof.mjs';
import { seats } from './seats.mjs';
import { things } from './things.mjs';
import { column, steeringWheel } from './wheel.mjs';

/** What the flat things that show a picture look like from further away: the dials, the map, which shines by itself, and the mirror. */
const FLAT = { dials: HEX.gloss, map: 0x566054, mirror: 0x7b8084 };

/** Adds both cabins to a model. `net` is the skin of the bodywork, which the linings follow. */
export async function addCabin(m, net) {
  const line = linings(net);
  const trims = doors();
  const ground = floor();
  const more = [
    ...things(), ...seats(), ...overhead(), ...belts(), ...belts().map(mirrored), ...ground.interior, ...ground.sided, ...ground.sided.map(mirrored),
    ...trims.sided, ...trims.sided.map(mirrored), ...trims.left, ...trims.right.map(mirrored),
  ];
  const look = surfaces.material(m, 'interior', { vertexColors: 'small' });
  const dials = await gauges();
  const gauge = m.material('gauge', 0xffffff, { roughness: 0.55 }).setBaseColorTexture(texture(m, 'dials', dials.picture));
  const display = m.material('display', 0x050607, { roughness: 0.3 });
  const screen = m.material('screen', 0x050607, { roughness: 0.2 });
  const reflecting = m.material('mirror_inside', 0x9fa6aa, { roughness: 0.04 });
  const [middle, front, mirror] = [centre(), cluster(), insideMirror()];
  const inside = [
    ...dashboard(), ...front.interior, ...dials.rings, ...middle.interior, ...middle.sided, ...middle.sided.map(mirrored), ...column(), ...mirror.interior,
    ...more,
  ];
  const flat = (colour, shapes) => paint(colour, shapes.map((g) => g.clone()));
  const plain = farCabin([
    ...inside, ...placed(steeringWheel(), WHEEL.at, [WHEEL.tilt, 0, 0]),
    ...flat(FLAT.dials, dials.panel), ...flat(FLAT.map, middle.screen), ...flat(FLAT.mirror, mirror.glass),
  ], line);
  const cabin = m.node('cabin');
  m.mesh('cabin_still', [
    [weld([...inside, ...line, ...line.map(mirrored)]), look], [dials.panel, gauge], [front.display, display], [middle.screen, screen], [mirror.glass, reflecting],
  ], { parent: cabin, packed: true });
  m.mesh('steering_wheel', [[weld(steeringWheel()), look]], { parent: cabin, position: WHEEL.at, rotation: [WHEEL.tilt, 0, 0] });
  for (const [name, shapes, place] of dials.needles) m.mesh(name, [[shapes, gauge]], { parent: cabin, ...place });
  m.mesh('cabin_far', [[weld(plain), m.material('interior_far', 0xffffff, { roughness: 0.85, vertexColors: 'small', compact: true })]], { packed: true });
}

// Puts the cabin of the SUV together: everything that is only worth seeing from near by, in the object 'cabin' with the parts that move as its children, and the plain one for the view from further away,
// 'cabin_far', with the person at the wheel, whom everybody sees but himself.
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
import { driver } from './driver.mjs';
import { floor } from './floor.mjs';
import { gauges } from './gauges.mjs';
import { linings } from './lining.mjs';
import { insideMirror, overhead } from './overhead.mjs';
import { HEX, surfaces, WHEEL } from './plan.mjs';
import { seats } from './seats.mjs';
import { things } from './things.mjs';
import { column, steeringWheel } from './wheel.mjs';

/** What the flat things that show a picture look like from further away: the dials, the map, which shines by itself, and the mirror. */
const FLAT = { dials: HEX.gloss, map: 0x566054, mirror: 0x7b8084 };

/** Adds both cabins to a model. `bare` is the skin of the bodywork before anything was cut into it, which the linings follow. */
export async function addCabin(m, bare) {
  const line = linings(bare);
  const [trims, ground, dials, middle, front, mirror] = [doors(), floor(), await gauges(), centre(), cluster(), insideMirror()];
  const look = surfaces.material(m, 'interior', { vertexColors: 'small' });
  const gauge = m.material('gauge', 0xffffff, { roughness: 0.55 }).setBaseColorTexture(texture(m, 'dials', dials.picture));
  const inside = [
    ...dashboard(), ...front.interior, ...dials.rings, ...middle.interior, ...middle.sided, ...middle.sided.map(mirrored), ...column(), ...mirror.interior,
    ...seats(), ...overhead(), ...things(), ...belts(), ...belts().map(mirrored),
    ...ground.interior, ...ground.sided, ...ground.sided.map(mirrored), ...trims.sided, ...trims.sided.map(mirrored), ...trims.left, ...trims.right.map(mirrored),
  ];
  const flat = (colour, shapes) => paint(colour, shapes.map((g) => g.clone()));
  const plain = farCabin([...inside, ...placed(steeringWheel(), WHEEL.at, [WHEEL.tilt, 0, 0]),
    ...flat(FLAT.dials, dials.panel), ...flat(FLAT.map, middle.screen), ...flat(FLAT.mirror, mirror.glass)], line);
  const cabin = m.node('cabin');
  m.mesh('cabin_still', [
    [weld([...inside, ...line, ...line.map(mirrored)]), look], [dials.panel, gauge], [front.display, m.material('display', 0x050607, { roughness: 0.3 })],
    [middle.screen, m.material('screen', 0x050607, { roughness: 0.2 })],
    [mirror.glass, m.material('mirror_inside', 0x9fa6aa, { roughness: 0.04 })],
  ], { parent: cabin, packed: true });
  m.mesh('steering_wheel', [[weld(steeringWheel()), look]], { parent: cabin, position: WHEEL.at, rotation: [WHEEL.tilt, 0, 0] });
  for (const [name, shapes, place] of dials.needles) m.mesh(name, [[shapes, gauge]], { parent: cabin, ...place });
  const plainLook = m.material('interior_far', 0xffffff, { roughness: 0.85, vertexColors: 'small', compact: true });
  m.mesh('cabin_far', [[weld(plain), plainLook]], { packed: true });
  m.mesh('driver', [[weld(driver()), plainLook]], { packed: true });
}

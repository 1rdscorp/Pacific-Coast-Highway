// The inside of the cab as the driver sees it, put together from the other files in this folder. The game draws the object `cabin` and what
// hangs on it only while the camera is near; from further away it shows `cabin_far`, a plain one, which far.mjs makes out of this one.
import { THREE } from '../../lib.mjs';
import { scales } from '../../shared/dials.mjs';
import { Drawing } from '../../shared/drawing.mjs';
import { texture } from '../../shared/pictures.mjs';
import { mirrored } from '../../shared/skin.mjs';
import { weld } from '../../shared/surfaces.mjs';
import { belt } from './belts.mjs';
import { centre } from './centre.mjs';
import { cluster } from './cluster.mjs';
import { column } from './column.mjs';
import { cupConsole } from './console.mjs';
import { dashboard, footwell } from './dash.mjs';
import { doorTrim } from './doors.mjs';
import { farCabin } from './far.mjs';
import { floor } from './floor.mjs';
import { frontPillars } from './frontPillar.mjs';
import { linings } from './lining.mjs';
import { surfaces } from './looks.mjs';
import { overhead } from './overhead.mjs';
import { passengerSide } from './passenger.mjs';
import { STEERING } from './plan.mjs';
import { seats } from './seats.mjs';
import { placed } from './shapes.mjs';
import { pillar, sleeper } from './sleeper.mjs';
import { steeringWheel } from './steering.mjs';

/** Adds the cabin and the plain one to a Model, `ahead` metres further forward than they are drawn. */
export async function cabin(m, ahead) {
  const drawing = new Drawing(1024, 1024, { density: 2700 }); // all faces, symbols and labels
  const [gauges, middle] = [cluster(drawing, await scales('truck')), centre(drawing)];
  const sets = [gauges, middle, passengerSide(drawing), cupConsole(), floor(drawing), overhead(drawing)];
  const [left, right] = [true, false].map((driver) => [...doorTrim(driver), ...pillar(), ...footwell(), ...belt()]);
  const fittings = [
    ...sets.flatMap((set) => set.interior), ...dashboard(), ...column(), ...left, ...right.map(mirrored), ...frontPillars(), ...seats(), ...sleeper(),
    ...linings(),
  ];
  const pictures = sets.flatMap((set) => set.gauge);
  const wheel = placed(new THREE.Matrix4().makeRotationX(STEERING.tilt).setPosition(...STEERING.at), steeringWheel());
  const plain = farCabin([...fittings, ...wheel], pictures, drawing, middle.screen);
  const look = surfaces.material(m, 'interior', { vertexColors: 'small' });
  const gauge = m.material('gauge', 0xffffff, { roughness: 0.6 }).setBaseColorTexture(texture(m, 'dials and labels', drawing.png()));
  const move = (list) => list.map((g) => g.translate(0, 0, ahead));

  const node = m.node('cabin');
  m.mesh('cabin_fittings', [[weld(move(fittings)), look], [weld(move(pictures)), gauge]], { parent: node, packed: true });
  const hung = ({ position: [x, y, z], ...more }) => ({ ...more, position: [x, y, z + ahead], parent: node });
  m.mesh('steering_wheel', [[weld(steeringWheel()), look]], hung({ position: STEERING.at, rotation: [STEERING.tilt, 0, 0] }));
  m.mesh('display', [[move(gauges.display), m.material('display', 0x05070a, { roughness: 0.3 })]], { parent: node });
  m.mesh('screen', [[move(middle.screen), m.material('screen', 0x05070a, { roughness: 0.3 })]], { parent: node });
  for (const { name, shapes, stand } of gauges.needles) m.mesh(name, [[weld(shapes), gauge]], hung(stand));
  m.mesh('cabin_far', [[weld(move(plain)), m.material('interior_far', 0xffffff, { roughness: 0.85, vertexColors: 'small', compact: true })]], { packed: true });
}

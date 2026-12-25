// The middle of the dashboard, which turns towards the driver: a panel with switches (switches.mjs) and a vent, and before it, on an arm, the
// screen for the map.
import { THREE } from '../../lib.mjs';
import { Kit } from './kit.mjs';
import { CENTRE } from './plan.mjs';
import { around, block, edge, knob, on, placed, rectangle } from './shapes.mjs';
import { switches } from './switches.mjs';
import { vent } from './vent.mjs';

/** The panel: width, height, and how far its front stands out from CENTRE. */
const PANEL = { wide: 0.432, high: 0.338, out: 0.004 };
/** The screen: its middle on the panel and how far it stands out, how far it leans back beyond the panel, and the size of the picture. */
const SCREEN = { at: [0.018, 0.155, 0.062], lean: 0.06, wide: 0.180, high: 0.108 };

/** { interior, gauge, screen }: geometries by material. */
export function centre(drawing) {
  const kit = new Kit(drawing);
  const { wide, high, out } = PANEL;
  kit.add(CENTRE, 'hard', 'black', around(rectangle(wide, high, 0.022, 5), [[0, -0.012], ...edge(0.003, out)]));
  const joint = [[0, -0.012], [0, -0.0015], [0.005, -0.0015]]; // the dark gap round it
  kit.add(CENTRE, 'hard', 'night', around(rectangle(wide + 0.006, high + 0.006, 0.025, 5), joint, { lid: null }));
  switches(kit, (x, y, off = 0) => on(CENTRE, x, y, out + off));
  vent(kit, on(CENTRE, 0.166, 0.098, out), 0.082, 0.082);

  const tablet = on(CENTRE, ...SCREEN.at, { lean: SCREEN.lean });
  const back = [[0.004, -0.013], [0.0012, -0.011], [0, -0.008], ...edge(0.0028, 0)];
  kit.add(tablet, 'gloss', 'piano', around(rectangle(SCREEN.wide + 0.024, SCREEN.high + 0.024, 0.012, 5), back));
  kit.add(tablet, 'hard', 'black', block(0.11, 0.05, 0.05, { r: 0.008, e: 0.002 }).translate(0, -0.028, -0.062)); // the arm
  kit.add(on(tablet, 0.092, -0.0625), 'satin', 'dim', knob(0.0022, 0.0006, { e: 0.0004, sides: 10 }));
  return { ...kit, screen: placed(on(tablet, 0, 0, 0.0012), new THREE.PlaneGeometry(SCREEN.wide, SCREEN.high)) };
}

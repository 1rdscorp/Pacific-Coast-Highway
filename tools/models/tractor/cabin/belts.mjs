// Seat belts: rolled up on the pillars behind the doors, with their locks beside the seats.
import { tube } from '../../shared/bars.mjs';
import { cushion, sheet, towards } from '../../shared/solids.mjs';
import { flank } from '../cabShape.mjs';
import { Kit } from './kit.mjs';
import { made } from './looks.mjs';
import { block, facing, on } from './shapes.mjs';

/** Where the strap hangs, z, and half its width. */
const [AT, HALF] = [-1.80, 0.024];

/** The strap, from its loop on the pillar straight down to the box that rolls it up, with the tongue on it. For the left side. */
export function belt() {
  const kit = new Kit();
  const at = (y, z, out) => [flank(y, z) - out, y, z];
  const place = (y, out) => facing(at(y, AT, out), { turn: -Math.PI / 2 });
  const strap = [[2.325, 0.074], [2.26, 0.077], [1.90, 0.074], [1.40, 0.072], [1.24, 0.068]]; // [height, how far from the sheet of the cab]
  kit.interior.push(...made('cloth', 'charcoal', sheet(strap.map(([y, out]) => [-HALF, HALF].map((d) => at(y, AT + d, out))), towards(-1, 0, 0), 1)));
  const loop = place(2.33, 0.066);
  kit.add(loop, 'hard', 'black', block(0.070, 0.044, 0.016, { r: 0.012, e: 0.005, corner: 3 }));
  kit.add(on(loop, 0, -0.006), 'chrome', 'steel', block(0.052, 0.010, 0.019, { r: 0.004 }));
  const tongue = place(1.86, 0.079);
  kit.add(tongue, 'hard', 'black', block(0.058, 0.030, 0.012, { r: 0.006, e: 0.003 }));
  kit.add(on(tongue, 0, -0.028, 0.004), 'chrome', 'steel', block(0.026, 0.034, 0.003, { r: 0.003, e: 0.001 }));
  kit.add(place(1.27, 0.058), 'hard', 'black', block(0.085, 0.11, 0.030, { r: 0.010, e: 0.006 }));
  return kit.interior;
}

/** A lock on its strap, at x, y, z on the inner side of a seat. `side` is 1 for the driver's. */
export function lock(x, y, z, side) {
  const kit = new Kit();
  const strap = [[x, y - 0.09, z - 0.02], [x, y - 0.02, z - 0.012], [x, y + 0.03, z - 0.004]];
  kit.interior.push(...made('cloth', 'black', tube(strap, 0.011, { sides: 6, steps: 4 })));
  const place = facing([x, y + 0.05, z], { turn: side * 0.2, lean: 0.35 });
  kit.add(place, 'hard', 'black', cushion(0.034, 0.062, 0.022, 5, [4, 5, 3]));
  kit.add(on(place, 0, 0.017), 'smooth', 'red', block(0.022, 0.018, 0.0125, { r: 0.003 }));
  return kit.interior;
}

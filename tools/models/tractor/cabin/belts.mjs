// Seat belts: rolled up on the pillars behind the doors, with their locks beside the seats.
import { tube } from '../../shared/bars.mjs';
import { lerp, root } from '../../shared/curves.mjs';
import { cushion, sheet, towards } from '../../shared/solids.mjs';
import { lining } from '../cabShape.mjs';
import { Kit } from './kit.mjs';
import { made } from './looks.mjs';
import { block, facing, on } from './shapes.mjs';

/** Where the strap hangs, z, and half its width; and the heights of the loop that it comes out of and of the box that rolls it up. */
const [AT, HALF, LOOP, BOX] = [-1.80, 0.024, 2.33, 1.27];
/** The lining of the pillar behind it at a height, x. */
const pillar = (y) => root((x) => lining(x, y, AT), 0.8, 1.2);
/** The strap is tight. So between loop and box it runs straight, clear of the pillar, which bulges out behind it. */
const strap = (y) => lerp(pillar(LOOP) - 0.009, pillar(BOX) - 0.011, (y - LOOP) / (BOX - LOOP));

/** The strap from its loop on the pillar down to the box, with the tongue on it. For the left side. */
export function belt() {
  const kit = new Kit();
  const place = (x, y) => facing([x, y, AT], { turn: -Math.PI / 2 });
  const rows = [LOOP - 0.005, BOX - 0.03].map((y) => [-HALF, HALF].map((d) => [strap(y), y, AT + d]));
  kit.interior.push(...made('cloth', 'charcoal', sheet(rows, towards(-1, 0, 0), 1)));
  const loop = place(pillar(LOOP) + 0.001, LOOP);
  kit.add(loop, 'hard', 'black', block(0.070, 0.044, 0.016, { r: 0.012, e: 0.005, corner: 3 }));
  kit.add(on(loop, 0, -0.006), 'chrome', 'steel', block(0.052, 0.010, 0.019, { r: 0.004 }));
  const tongue = place(strap(1.86) - 0.004, 1.86);
  kit.add(tongue, 'hard', 'black', block(0.058, 0.030, 0.012, { r: 0.006, e: 0.003 }));
  kit.add(on(tongue, 0, -0.028, 0.004), 'chrome', 'steel', block(0.026, 0.034, 0.003, { r: 0.003, e: 0.001 }));
  kit.add(place(pillar(BOX) + 0.004, BOX), 'hard', 'black', block(0.085, 0.11, 0.030, { r: 0.010, e: 0.006 }));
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

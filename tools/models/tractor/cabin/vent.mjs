// An opening for air: a rounded frame, slats that look a little up, and a grip to turn them.
import { THREE } from '../../lib.mjs';
import { around, block, edge, lip, on, rectangle } from './shapes.mjs';

/** Metres between two slats, how far they look up (radians), and the width of the frame. */
const [APART, LEAN, FRAME] = [0.0125, 0.35, 0.0045];

/** Adds one to a Kit, `wide` by `high` metres round a place. */
export function vent(kit, place, wide, high) {
  const slats = Math.round(high / APART);
  const rim = [[0, 0], ...edge(0.0014, 0.0035), ...lip(0.0014, 0.0035, { inset: FRAME }), [FRAME, 0]];
  kit.add(place, 'satin', 'dim', around(rectangle(wide, high, 0.012, 5), rim, { lid: null }));
  kit.add(on(place, 0, 0, -0.0005), 'hard', 'night', new THREE.PlaneGeometry(wide - FRAME, high - FRAME)); // the dark behind the slats
  const inner = high - 0.012;
  const small = { r: 0.0008, e: 0.0006, steps: 1, corner: 1 };
  for (let k = 0; k < slats; k++) {
    const y = ((k + 0.5) / slats - 0.5) * inner;
    const long = wide - (Math.abs(y) > high / 2 - 0.014 ? 0.012 : 0.0095); // the frame is round at the corners
    kit.add(on(place, 0, y, 0.0012, { lean: -LEAN }), 'hard', 'graphite', block(long, 0.0085, 0.0016, small));
  }
  kit.add(on(place, 0, -inner / (2 * slats), 0.0035), 'smooth', 'lead', block(0.012, 0.0115, 0.0040, { r: 0.002, e: 0.0012 }));
}

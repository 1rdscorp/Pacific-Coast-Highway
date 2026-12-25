// Lamps with some depth: a rubber ring, a lens that stands out of it, and a core of its own that lights up when the truck brakes.
import { rounded } from '../shared/curves.mjs';
import { bar, beam, gather, round } from './kit.mjs';
import { METAL } from './frame.mjs';

/** Colours only matter for parts that use the colour of their points; lamps have materials of their own. */
const ANY = 0xffffff;
const RUBBER = 0x202224;
const AROUND = 18;

/**
 * A round lamp 4 inches across that faces the back, its middle at [x, y, z] on the surface behind it. `glow` is the material of the
 * whole lens, or [outer ring, core].
 */
export function roundLamp(at, glow) {
  const [ring, core] = [glow].flat();
  const lens = { crease: 0.9 };
  return gather(
    { dark: round(RUBBER, [[0.059, 0], [0.0575, -0.005], [0.051, -0.006], [0.0495, -0.001]], AROUND, 'z', at) },
    { [ring]: round(ANY, [[0.0495, -0.001], [0.048, -0.011], [0.042, -0.0155], [0.0345, -0.0175], [0.0335, -0.013]], AROUND, 'z', at, lens) },
    { [core ?? ring]: round(ANY, [[0.0335, -0.013], [0.0325, -0.0185], [0.019, -0.0215], [0, -0.0225]], AROUND, 'z', at, lens) },
  );
}

/**
 * The long amber lamp half way along each side, on a bracket under the rail: its edge is a marker lamp, its core a turn signal that
 * can be seen from beside the trailer.
 */
export function middleLamp([x, y, z]) {
  const oval = (wide, high) => rounded([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [z + (a * wide) / 2, y + (b * high) / 2, high / 2 - 0.001]), { step: 0.45 });
  return {
    metal: bar(METAL.zinc, [x - 0.008, x], [y - 0.045, y + 0.06], [z - 0.105, z + 0.105], '+x', '-x', '+y', '-y', '+z', '-z'),
    markerlight: beam(ANY, oval(0.168, 0.06), 'x', x, x + 0.012),
    indicator: beam(ANY, oval(0.142, 0.036), 'x', x + 0.011, x + 0.018),
  };
}

/** A small lamp on a bracket, 66 x 34 mm. `face` says where it looks: '+x', '-x', '+z' or '-z'; `at` is a place on the surface behind it. */
export function markerLamp([x, y, z], face, glow) {
  const way = face[0] === '-' ? -1 : 1;
  const sideways = face[1] === 'x';
  /** A rounded box round the place, standing out from `from` to `to`. */
  const box = (wide, high, r, from, to) => {
    const [middle, k] = sideways ? [z, x] : [x, z];
    const outline = rounded([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [middle + (a * wide) / 2, y + (b * high) / 2, r]), { step: 0.8 });
    return beam(ANY, outline, face[1], k + way * from, k + way * to);
  };
  const lens = box(0.062, 0.03, 0.009, 0.004, 0.019);
  const base = box(0.088, 0.044, 0.006, -0.001, 0.0045);
  return { [glow]: lens, dark: base.map((g) => { g.attributes.color.array.fill(0.012); return g; }) };
}

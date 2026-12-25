// The mirror under the roof: its housing, the flat glass that the game shows a picture on, and the foot that holds it on the windscreen.
import { vec } from '../../shared/skin.mjs';
import { block, contour, facing, moulding, oblong, outline, pipe, placed, plump, slab } from '../../shared/forms.mjs';
import { onTop } from '../fittings.mjs';
import { EYE, HEX, surfaces } from './plan.mjs';

const { minus, unit } = vec;
const AT = [0, 1.258, 0.368];
/** What the driver sees in the middle of the glass: the middle of the rear window. */
const BEHIND = [0, 1.20, -1.5];
const SIZE = [0.226, 0.058];

/** The way the glass faces lies half way between the eyes and what they see in it. */
function look() {
  const half = unit(unit(minus(EYE, AT)).map((v, k) => v + unit(minus(BEHIND, AT))[k]));
  return { lean: Math.asin(half[1]), turn: Math.atan2(half[0], -half[2]) };
}

/** { interior, glass } */
export function insideMirror() {
  const [wide, high] = SIZE;
  const shape = outline(
    [
      [-wide / 2, -high / 2, 0.024], [wide / 2, -high / 2, 0.024], [wide / 2, high / 2 - 0.004, 0.022], [0, high / 2, 0.5],
      [-wide / 2, high / 2 - 0.004, 0.022],
    ],
    4,
  );
  const rim = contour([[-0.0015, 0.0001], [-0.0010, 0.0022, 0.0009], [0.0028, 0.0020, 0.0022], [0.0042, -0.006, 0.004], [0.0040, -0.012]], { steps: 2 });
  const back = plump(shape, [[1.03, -0.010], [1.02, -0.020], [0.90, -0.034], [0.55, -0.042]]);
  const how = look();
  const glassAt = (z) => onTop(0, z); // of the windscreen above
  const root = glassAt(0.475);
  const foot = [root.p[0], root.p[1] - 0.004, root.p[2]];
  const slope = Math.atan2(-root.n[2], root.n[1]);
  // a box for the camera and the rain sensor, flat against the glass
  const box = block(0.074, 0.030, 0.150, 0.010);
  const arm = pipe(
    [[0, foot[1] - 0.026, foot[2] - 0.045], [0, AT[1] + 0.024, AT[2] + 0.050], [0, AT[1] + 0.004, AT[2] + 0.036]], 0.0085, { sides: 8, steps: 5 },
  );
  return {
    interior: [
      ...facing([...surfaces.of('smooth', HEX.gloss, moulding(shape, rim)), ...surfaces.of('hard', HEX.plastic, back)], AT, how),
      ...surfaces.of('hard', HEX.plastic, placed(box, [0, foot[1] - 0.013, foot[2] - 0.005], [-slope, 0, 0]), arm),
      ...facing(
        surfaces.of('smooth', HEX.switch, slab(oblong(0.016, 0.007, 0.003), { high: 0.004, round: 0.001 }).map((g) => g.translate(0, -high / 2 - 0.004, 0.0))),
        AT, { lean: how.lean - 0.6, turn: how.turn },
      ),
    ],
    glass: facing(slab(shape, { high: 0.0004, round: 0.0001, steps: 1 }).slice(1), AT, how),
  };
}

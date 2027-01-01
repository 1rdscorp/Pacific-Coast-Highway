// What somebody has left in the car: a bottle of steel in a cup holder.
import { contour, pipe, spun } from '../../shared/forms.mjs';
import { CUPS, lying } from './centre.mjs';
import { made } from './plan.mjs';

/** It stands on the rubber at the bottom of the cup holder, with a cap that one carries it by. */
function bottle([x, z]) {
  const side = contour([[0, 0.1560], [0.0200, 0.1560, 0.004], [0.0215, 0.1490, 0.004], [0.0350, 0.1320, 0.012], [0.0352, 0.0480, 0.002], [0.0330, 0.0060, 0.006], [0, 0.0050]], { steps: 2 });
  const cap = contour([[0, 0.1840], [0.0205, 0.1840, 0.003], [0.0220, 0.1580, 0.002], [0.0190, 0.1560]], { steps: 1 });
  const standing = (parts) => lying(parts.flat().map((g) => g.translate(0, 0, -0.064)), z, 0, x);
  return [
    ...made('satin', 'metal', standing([spun(side, 20)])),
    ...made('hard', 'plastic', standing([spun(cap, 16), ...pipe([[-0.016, 0, 0.183], [-0.014, 0, 0.200], [0, 0, 0.207], [0.014, 0, 0.200], [0.016, 0, 0.183]], 0.0038, { sides: 6, steps: 10 })])),
  ];
}

export const things = () => bottle(CUPS[1]);

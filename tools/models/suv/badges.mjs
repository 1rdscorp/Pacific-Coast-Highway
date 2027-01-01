// The badges of the SUV. Invented names: change them here and run `npm run models -- suv`. The number plate has room for 7 characters.
import { THREE } from '../lib.mjs';
import { laid, letters } from '../shared/letters.mjs';
import { onTail } from './bolted.mjs';

export const NAMES = { model: 'CROSSBILL', version: 'SCREE', plate: 'PCH4X4', slogan: 'THE COAST ROAD' };

/** The sign of Stavelock, a keyhole in a plate that is wider than high: flat round the origin, `wide` metres, facing +z. */
export function keyhole(wide) {
  const line = (points) => points.map(([x, y]) => new THREE.Vector2(x * wide, y * wide));
  const plate = new THREE.Shape(line([[-0.5, -0.25], [0.5, -0.25], [0.5, 0.20], [0.44, 0.27], [-0.44, 0.27], [-0.5, 0.20]]));
  const arc = Array.from({ length: 13 }, (_, k) => -0.95 + ((Math.PI + 1.9) * k) / 12).map((a) => [0.105 * Math.cos(a), 0.085 + 0.105 * Math.sin(a)]);
  plate.holes.push(new THREE.Path(line([...arc, [-0.105, -0.165], [0.105, -0.165]])));
  const g = new THREE.ShapeGeometry(plate, 1);
  g.deleteAttribute('uv');
  return g;
}

/** The sign and the name on the tailgate, flat shapes that follow the sheet metal. */
export const onTailgate = () => [...laid([keyhole(0.115)], onTail, 0, 1.150, 0.0016), ...laid([letters(NAMES.model, 0.036, 0.30)], onTail, 0.435, 1.128, 0.0016)];

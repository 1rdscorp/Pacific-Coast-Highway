// The plain inside of the cab, which one sees through the windows from some way off: the game shows it while the camera is too far away for the fine
// one (cabin.mjs). It is made out of that one, so that nobody notices when the two change places: the same shapes in the same colours, but only what is
// large enough to be made out from there, with a tenth of the triangles, without pictures and in one draw call.
import { THREE } from '../../lib.mjs';
import { paint } from '../../parts/roadside.mjs';
import { coarser, surface } from '../../shared/coarse.mjs';

/** Shapes with less surface than this are left out, square metres: buttons, cords, letters. Those with a picture on them are flat and may be smaller. */
const LEAST = { shape: 0.010, picture: 0.002 };
/** Below the windows one sees only what is as large as the floor: so much surface and more, where it ends below this height. */
const LOW = { least: 1, high: 1.62 };
/** So far may the surface of a plain shape lie from that of the fine one, on average, metres. Bends of less than so many radians look round. */
const [OFF, ROUND] = [0.0025, 1];
/** The map shines by itself. Here it gets no more light than the seats, so its colour is brighter than it looks. */
const MAP = 0x8c9c8a;

/** Whether a shape of the fine cabin can be made out from outside. */
function seen(g) {
  const { color, position } = g.attributes;
  if (color.getX(0) + color.getY(0) + color.getZ(0) === 3) return false; // a seam: its colours are on a picture
  const high = new THREE.Box3().setFromBufferAttribute(position).max.y;
  return surface(g) > (high < LOW.high ? LOW.least : LEAST.shape);
}

/**
 * Geometries for the one material of the plain cabin. `shapes` are those of the fine one with their colours, `pictures` the ones that show a part of
 * the `drawing`, such as the dials, and `map` the one with the map.
 */
export function farCabin(shapes, pictures, drawing, map) {
  const plain = (g, colour) => paint(colour, coarser(g, OFF, ROUND));
  return [
    ...shapes.filter(seen).flatMap((g) => plain(g, new THREE.Color().fromBufferAttribute(g.attributes.color, 0))),
    ...pictures.filter((g) => surface(g) > LEAST.picture).flatMap((g) => plain(g, drawing.average(g))),
    ...map.flatMap((g) => plain(g, MAP)),
  ];
}

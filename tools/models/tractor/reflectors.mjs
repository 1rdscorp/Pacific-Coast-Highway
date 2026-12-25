// Everything that throws the light of headlamps back: the license plate, and the red and white tape on the back of the truck. They
// share one small picture, the plate over a strip that is half red and half white, and so one material.
import { box, THREE } from '../lib.mjs';
import { PLATE, plate, platePicture } from '../shared/plate.mjs';

const [WIDTH, HEIGHT] = PLATE.pixels;
const STRIP = 32; // pixels
const COLOUR = { red: [160, 22, 20], white: [222, 221, 214] };
/** Where on the picture the plate ends, as a share of its height. */
const SHARE = HEIGHT / (HEIGHT + STRIP);

/** For picture(): width, height and pixel(u, v). `text` stands on the plate, `slogan` small above it. */
export function reflectorPicture(text, slogan) {
  const pixel = platePicture(text, slogan);
  return [WIDTH, HEIGHT + STRIP, (u, v) => (v < SHARE ? pixel(u, v / SHARE) : u < 0.5 ? COLOUR.red : COLOUR.white)];
}

/** The plate, facing +z round the origin. */
export function licensePlate() {
  const g = plate();
  const { uv } = g.attributes;
  for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * SHARE);
  return g;
}

/** A piece of tape: `colour` is red or white, the rest as for box(). */
export function tape(colour, ...size) {
  const g = box(...size);
  const at = [colour === 'red' ? 0.25 : 0.75, (1 + SHARE) / 2];
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).map((_, k) => at[k % 2]), 2));
  return g;
}

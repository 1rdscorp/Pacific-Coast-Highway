// What the road does to a trailer: streaks and grime on the metal, dust on everything that hangs below the floor.
import { THREE } from '../lib.mjs';
import { blend, rgb, tint } from './kit.mjs';
import { DIRT, inStrip } from './pictures.mjs';
import { NOSE, TOP } from './plan.mjs';

/**
 * Lays the picture of the dirt over metal parts, straight through space from the side that a point looks to. Their places in the
 * picture of the rivets move over to the second set.
 */
export function stained(list) {
  for (const g of list) {
    const { position: p, normal: n, uv: rivets } = g.attributes;
    const places = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      const [nx, ny, nz] = [n.getX(k), n.getY(k), n.getZ(k)].map(Math.abs);
      const along = nz > nx && nz > ny ? x + 7 : NOSE - z;
      const down = ny > nx && ny > nz ? 1.2 + 0.3 * Math.abs(x) : 0.66 * (TOP - y);
      places.set([along / DIRT.width, inStrip(DIRT.plain, down)], k * 2);
    }
    g.setAttribute('uv1', rivets ?? new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    g.setAttribute('uv', new THREE.BufferAttribute(places, 2));
  }
  return list;
}

const DUST = rgb(0x7d7260);
/** Dust settles on black parts, more of it further down and on what looks up. Up under the floor little of it can be seen. */
export function dusty(list) {
  for (const g of list) {
    const up = g.attributes.normal;
    let k = 0;
    tint([g], (c, [, y]) => blend(c, DUST, 0.05 + 0.16 * Math.max(0, 1 - y / 1.1) + 0.07 * Math.max(0, up.getY(k++))));
  }
  return list;
}

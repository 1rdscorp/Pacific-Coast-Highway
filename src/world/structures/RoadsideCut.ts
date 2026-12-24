/** Cuts a model in two at a height, so that the upper part can be knocked off and the lower one stays in the ground. */
import * as THREE from 'three';

/** Corners closer together than this, seen from above, belong to the same upright edge, metres. */
const SAME = 0.002;

/**
 * Keeps the part of a model above or below `height`. Meant for things on straight upright posts: corners on the wrong side are
 * moved along the post to the cut, and whatever else is over there, such as the plate above a stump, is left out.
 */
export function cutModel(geometry: THREE.BufferGeometry, height: number, keep: 'above' | 'below'): void {
  const { position } = geometry.attributes as { position: THREE.BufferAttribute };
  const wanted = (k: number): boolean => (keep === 'above' ? position.getY(k) >= height : position.getY(k) <= height);
  const upright = (k: number): string => `${Math.round(position.getX(k) / SAME)},${Math.round(position.getZ(k) / SAME)}`;
  const crossing = new Set<string>();
  for (let k = 0; k < position.count; k++) if (wanted(k)) crossing.add(upright(k));
  const { index } = geometry;
  const corners = Array.from({ length: index?.count ?? position.count }, (_, k) => index?.getX(k) ?? k);
  const kept: number[] = [];
  for (let k = 0; k < corners.length; k += 3) {
    const face = corners.slice(k, k + 3);
    if (face.some(wanted) || face.every((c) => crossing.has(upright(c)))) kept.push(...face);
  }
  geometry.setIndex(kept);
  for (let k = 0; k < position.count; k++) if (!wanted(k)) position.setY(k, height);
}

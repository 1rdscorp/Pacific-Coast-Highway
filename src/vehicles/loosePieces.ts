/** Takes a shape apart into the pieces that do not hang together, and sorts these. */
import * as THREE from 'three';

/** Corners no further apart than this are one place, metres. */
const SAME = 1e-4;

/** `belongs` is given the corners of a piece and says with what it goes. Returns one shape for all pieces that go with the same. */
export function sortPieces<T>(shape: THREE.BufferGeometry, belongs: (corners: readonly THREE.Vector3[]) => T): { shape: THREE.BufferGeometry; to: T }[] {
  const at = shape.getAttribute('position');
  const index = shape.getIndex()!;
  // corners that share a place or a triangle belong together
  const leads = Int32Array.from({ length: at.count }, (_, k) => k);
  const first = (k: number): number => {
    while (leads[k] !== k) k = leads[k] = leads[leads[k]!]!;
    return k;
  };
  const corners = Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k));
  const places = new Map<string, number>();
  corners.forEach((p, k) => {
    const place = p.toArray().map((v) => Math.round(v / SAME)).join();
    if (places.has(place)) leads[first(k)] = first(places.get(place)!);
    else places.set(place, k);
  });
  for (let k = 0; k < index.count; k++) if (k % 3) leads[first(index.getX(k))] = first(index.getX(k - 1));

  const pieces = new Map<number, THREE.Vector3[]>();
  corners.forEach((p, k) => {
    const piece = first(k);
    if (!pieces.has(piece)) pieces.set(piece, []);
    pieces.get(piece)!.push(p);
  });
  const goes = new Map([...pieces].map(([piece, list]) => [piece, belongs(list)]));
  const sorted = new Map<T, number[]>();
  for (let k = 0; k < index.count; k += 3) {
    const to = goes.get(first(index.getX(k)))!;
    if (!sorted.has(to)) sorted.set(to, []);
    sorted.get(to)!.push(index.getX(k), index.getX(k + 1), index.getX(k + 2));
  }
  return [...sorted].map(([to, triangles]) => ({ shape: only(shape, triangles), to }));
}

/** Some triangles of a shape, with no more corners than they need. */
function only(shape: THREE.BufferGeometry, triangles: readonly number[]): THREE.BufferGeometry {
  const kept = [...new Set(triangles)];
  const names = new Map(kept.map((k, i) => [k, i]));
  const some = new THREE.BufferGeometry().setIndex(triangles.map((k) => names.get(k)!));
  for (const [name, list] of Object.entries(shape.attributes) as [string, THREE.BufferAttribute][]) {
    const { itemSize } = list;
    const all = new Float32Array(kept.length * itemSize);
    kept.forEach((k, i) => { for (let c = 0; c < itemSize; c++) all[i * itemSize + c] = list.getComponent(k, c); });
    some.setAttribute(name, new THREE.BufferAttribute(all, itemSize));
  }
  return some;
}

/**
 * Gets the model of a plant ready for drawing thousands of it: its levels of detail, each in as few pieces as possible. Leaves and petals that wear the same picture become
 * one piece, which is one draw call. A mark on every corner tells the shader which is which, and to which twig it belongs, so that no two bushes need to look the same.
 */
import * as THREE from 'three';
import { random } from '../../core/math';

export interface PlantPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** The picture shows so many plants of this kind below one another, and the model wears the topmost. */
  rows: number;
}

/**
 * A twig is a few triangles that hang together, and small beside the plant. What has more of them is a trunk, and what is nearly as large as the plant is a picture of all of it:
 * these are never left out.
 */
const TWIG = { triangles: 4, size: 0.7 };
/** Corners closer than this are the same place, metres. */
const SAME = 1e-3;
/** A corner may reach past the end of its row of the picture by this share of its height: nobody cuts it out exactly. */
const OVER = 0.03;

/** The meshes under the nodes lod0, lod1, lod2. A model without such nodes is used whole at every distance. `rows` is what species.ts says of the picture of this kind. */
export function plantLevels(model: THREE.Group, rows = 1): PlantPart[][] {
  model.updateMatrixWorld(true);
  const levels = [0, 1, 2].map((l) => model.getObjectByName(`lod${l}`)).filter((o) => o !== undefined).map((o) => collect(o, rows));
  return levels.length ? levels : [collect(model, rows)];
}

function collect(root: THREE.Object3D, rows: number): PlantPart[] {
  const alike = new Map<unknown, THREE.Mesh[]>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const material = o.material as THREE.MeshStandardMaterial;
    const key = material.map ?? material;
    alike.set(key, [...(alike.get(key) ?? []), o]);
  });
  return [...alike.values()].map((meshes) => {
    // petals last: where a flower and a leaf share a place, the flower shows
    meshes.sort((a, b) => Number(isPetal(a)) - Number(isPetal(b)));
    const geometry = joined(meshes);
    const material = meshes[0]!.material as THREE.MeshStandardMaterial;
    return { geometry, material, rows: material.map && wearsTopmost(geometry, rows) ? rows : 1 };
  });
}

/** Somebody's own model may have a picture of a single plant, and wear all of it. */
function wearsTopmost({ attributes: { uv } }: THREE.BufferGeometry, rows: number): boolean {
  for (let k = 0; k < uv!.count; k++) if (uv!.getY(k) * rows > 1 + OVER) return false;
  return true;
}

const isPetal = (mesh: THREE.Mesh): boolean => /^petal/i.test((mesh.material as THREE.Material).name);

/** One geometry of all the meshes, with the attribute aPart: a random number for each twig, whether it is a petal, whether it is a twig at all, and whether it is a picture of the whole plant. */
function joined(meshes: THREE.Mesh[]): THREE.BufferGeometry {
  const counts = meshes.map((m) => (m.geometry as THREE.BufferGeometry).attributes.position!.count);
  const total = counts.reduce((a, b) => a + b, 0);
  const [position, normal, uv, color] = [new Float32Array(total * 3), new Float32Array(total * 3), new Float32Array(total * 2), new Float32Array(total * 3).fill(1)];
  const part = new Uint8Array(total * 4);
  const index: number[] = [];
  let first = 0;
  const rnd = random(total);
  const box = new THREE.Box3();
  for (const m of meshes) box.expandByObject(m);
  const largest = Math.max(...box.getSize(new THREE.Vector3()).toArray()) * TWIG.size;
  meshes.forEach((mesh, n) => {
    const g = (mesh.geometry as THREE.BufferGeometry).clone().applyMatrix4(mesh.matrixWorld);
    const count = counts[n]!;
    const { position: p, normal: q, uv: t, color: c } = g.attributes;
    for (let k = 0; k < count; k++) {
      const o = first + k;
      position.set([p!.getX(k), p!.getY(k), p!.getZ(k)], o * 3);
      if (q) normal.set([q.getX(k), q.getY(k), q.getZ(k)], o * 3);
      if (t) uv.set([t.getX(k), t.getY(k)], o * 2);
      if (c) color.set([c.getX(k), c.getY(k), c.getZ(k)], o * 3);
    }
    const triangles = g.index ? Array.from(g.index.array) : Array.from({ length: count }, (_, k) => k);
    const twigs = pieces(triangles, position.subarray(first * 3), rnd);
    const petal = isPetal(mesh) ? 255 : 0;
    for (let k = 0; k < count; k++) {
      const { own, count: few, size } = twigs(k);
      const flat = few <= TWIG.triangles;
      part.set([own, petal, petal || (flat && size < largest) ? 255 : 0, flat && size >= largest ? 255 : 0], (first + k) * 4);
    }
    for (const k of triangles) index.push(first + k);
    first += count;
    g.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  out.setAttribute('aPart', new THREE.BufferAttribute(part, 4, true));
  out.setIndex(index);
  return out;
}

interface Piece {
  /** A random number from 0 to 255. */
  own: number;
  /** How many triangles it has, and how far it reaches along one of the axes, metres. */
  count: number;
  size: number;
}

/** Finds out which corners hang together, and tells for a corner to which piece it belongs. */
function pieces(triangles: number[], places: Float32Array, rnd: () => number): (corner: number) => Piece {
  const parent = new Map<string, string>();
  const at = (k: number) => [0, 1, 2].map((q) => Math.round(places[k * 3 + q]! / SAME)).join();
  const root = (key: string): string => {
    let r = key;
    while (parent.get(r) !== undefined && parent.get(r) !== r) r = parent.get(r)!;
    parent.set(key, r);
    return r;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [root(at(triangles[t]!)), root(at(triangles[t + 1]!)), root(at(triangles[t + 2]!))];
    parent.set(b, a);
    parent.set(root(c), a);
  }
  const boxes = new Map<string, THREE.Box3>();
  const counts = new Map<string, number>();
  const corner = new THREE.Vector3();
  triangles.forEach((k) => {
    const r = root(at(k));
    if (!boxes.has(r)) boxes.set(r, new THREE.Box3());
    boxes.get(r)!.expandByPoint(corner.fromArray(places, k * 3));
    counts.set(r, (counts.get(r) ?? 0) + 1 / 3);
  });
  const found = new Map([...boxes].map(([r, box]) => [r, { own: Math.floor(rnd() * 256), count: Math.round(counts.get(r)!), size: Math.max(...box.getSize(corner).toArray()) }]));
  return (k) => found.get(root(at(k))) ?? { own: 0, count: 0, size: 0 };
}

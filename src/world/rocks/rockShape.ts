/**
 * The shape of a loose rock from its model, which may be made of several objects and materials. Of those the game needs neither colours nor textures: it paints rocks like
 * the cliff behind them.
 */
import * as THREE from 'three';

/** All meshes of one level of detail as one, or of the closest level there is, in the frame of the model. */
export function rockShape(model: THREE.Object3D, level: number): THREE.BufferGeometry {
  const part = model.getObjectByName(`lod${level}`) ?? model.getObjectByName('lod0') ?? model;
  part.updateWorldMatrix(true, true);
  const place: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const v = new THREE.Vector3();
  part.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const geometry = o.geometry as THREE.BufferGeometry;
    if (!geometry.attributes.normal) geometry.computeVertexNormals(); // the exporter can leave them out
    const { index: triangles, attributes: { position: p, normal: n } } = geometry;
    const first = place.length / 3;
    const turn = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (let k = 0; k < p!.count; k++) {
      v.fromBufferAttribute(p!, k).applyMatrix4(o.matrixWorld).toArray(place, place.length);
      v.fromBufferAttribute(n!, k).applyMatrix3(turn).normalize().toArray(normal, normal.length);
    }
    const count = triangles?.count ?? p!.count;
    for (let k = 0; k < count; k++) index.push(first + (triangles ? triangles.getX(k) : k));
  });
  if (!place.length) throw new Error('A model of a rock has no mesh');
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(place, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)).setIndex(index);
}

/**
 * Where the corners of a shape go while it turns into the next simpler one: each to the nearest place on that, and which way the surface faces there. Every corner of the simpler one is
 * taken by the corner next to it, or it would be cut off.
 */
export function cornersOn(simpler: THREE.BufferGeometry, shape: THREE.BufferGeometry): { place: Float32Array; up: Float32Array } {
  const { position: from } = shape.attributes;
  const { index, attributes: { position: to, normal } } = simpler;
  const vector = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => new THREE.Vector3().fromBufferAttribute(a, k);
  const triangles = Array.from({ length: index!.count / 3 }, (_, t) => {
    const at = [0, 1, 2].map((q) => index!.getX(t * 3 + q)) as [number, number, number];
    const triangle = new THREE.Triangle(...at.map((k) => vector(to!, k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]);
    const middle = triangle.getMidpoint(new THREE.Vector3());
    const radius = Math.max(...[triangle.a, triangle.b, triangle.c].map((c) => c.distanceTo(middle)));
    return { triangle, middle, radius, ups: at.map((k) => vector(normal!, k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3] };
  });
  const [place, up] = [new Float32Array(from!.count * 3), new Float32Array(from!.count * 3)];
  const [corner, near] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let k = 0; k < from!.count; k++) {
    corner.fromBufferAttribute(from!, k);
    let least = Infinity;
    for (const { triangle, middle, radius, ups } of triangles) {
      if (corner.distanceTo(middle) - radius >= least) continue;
      const away = triangle.closestPointToPoint(corner, near).distanceTo(corner);
      if (away >= least) continue;
      least = away;
      near.toArray(place, k * 3);
      (THREE.Triangle.getInterpolation(near, triangle.a, triangle.b, triangle.c, ...ups, near) ?? near.copy(ups[0])).toArray(up, k * 3); // a sliver has no inside
    }
  }
  const taken = new Set<number>();
  for (let c = 0; c < Math.min(to!.count, from!.count); c++) {
    corner.fromBufferAttribute(to!, c);
    let [least, nearest] = [Infinity, 0];
    for (let k = 0; k < from!.count; k++) {
      const away = near.fromBufferAttribute(from!, k).distanceTo(corner);
      if (away >= least || taken.has(k)) continue;
      [least, nearest] = [away, k];
    }
    taken.add(nearest);
    corner.toArray(place, nearest * 3);
    corner.fromBufferAttribute(normal!, c).toArray(up, nearest * 3);
  }
  return { place, up };
}

/** Triangles that are turned to the side on which they should be seen. The light on them has to be that of this side, or a clear window looks frosted. */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { facing, turnFaces } from '../../src/vehicles/faces';

const OUT = new THREE.Vector3(0.2, 0.1, 1);
const pane = (change: (shape: THREE.BufferGeometry) => void = () => {}) => {
  const shape = new THREE.PlaneGeometry(1.2, 0.5, 2, 1);
  shape.computeTangents();
  change(shape);
  return shape;
};
/** A thin box whose sides share their corners, as after Shade Smooth in Blender. */
const box = () => {
  const shape = mergeVertices(new THREE.BoxGeometry(1.2, 0.5, 0.005).deleteAttribute('normal').deleteAttribute('uv'));
  shape.computeVertexNormals();
  return shape;
};
/** Ways to make a window. Triangles share corners in all but the last. */
const PANES: Record<string, THREE.BufferGeometry> = {
  'facing outward': pane(),
  'facing inward': pane((shape) => shape.rotateY(Math.PI)),
  'with one triangle turned round by mistake': pane((shape) => {
    const [a, b, c, ...rest] = shape.getIndex()!.array;
    shape.setIndex([a!, c!, b!, ...rest]);
  }),
  'with a thickness': box(),
  'without shared corners': box().toNonIndexed(),
};

/** For every corner of every triangle: the side of the triangle that three.js paints, the way the light takes it to face, and the same where a picture has a bump. */
function corners(shape: THREE.BufferGeometry, into: THREE.Matrix4) {
  const { position, normal, tangent } = shape.attributes as Record<string, THREE.BufferAttribute>;
  const index = shape.getIndex()!.array;
  const turn = new THREE.Matrix3().getNormalMatrix(into);
  return Array.from(index, (c, k) => {
    const places = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(position!, index[3 * Math.floor(k / 3) + i]!).applyMatrix4(into));
    const n = new THREE.Vector3().fromBufferAttribute(normal!, c);
    const t = tangent ? new THREE.Vector4().fromBufferAttribute(tangent, c) : new THREE.Vector4();
    const [along, across] = [new THREE.Vector3(t.x, t.y, t.z), new THREE.Vector3(t.x, t.y, t.z)];
    across.crossVectors(n, along).multiplyScalar(t.w);
    return { front: facing(places).multiplyScalar(Math.sign(into.determinant())).normalize(), light: n.clone().applyMatrix3(turn), bump: n.addScaledVector(along, 0.3).addScaledVector(across, 0.2) };
  });
}

describe('triangles that are turned', () => {
  for (const [name, shape] of Object.entries(PANES)) for (const mirrored of [false, true]) {
    it(`face the wanted side, and so does the light on them: a pane ${name}${mirrored ? ', mirrored' : ''}`, () => {
      const into = new THREE.Matrix4().makeRotationY(0.1).scale(new THREE.Vector3(mirrored ? -1 : 1, 1, 1)).setPosition(0.4, 1, 2);
      const before = JSON.stringify(shape);
      const turned = corners(turnFaces(shape, into, () => OUT), into);
      expect(turned.length).toBe((shape.getIndex() ?? shape.getAttribute('position')).count);
      for (const { front, light } of turned) {
        expect(front.dot(OUT)).toBeGreaterThan(0);
        expect(light.dot(front)).toBeGreaterThan(0);
      }
      expect(JSON.stringify(shape), 'the shape itself, which others may share, stays as it was').toBe(before);
    });
  }

  it('show a bump of one side as a dent on the other', () => {
    const into = new THREE.Matrix4();
    const [seen, turned] = [() => OUT, () => OUT.clone().negate()].map((wanted) => corners(turnFaces(PANES['facing outward']!, into, wanted), into));
    for (const { bump } of seen!) for (const { bump: dent } of turned!) expect(dent.distanceTo(bump.clone().negate())).toBeLessThan(1e-6);
  });
});

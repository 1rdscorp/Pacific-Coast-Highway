/** The models in public/models as the driver sees them from inside, for tests: read from disk, without a browser. */
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS, type Transmission } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { putRight } from '../../src/assets/fromBlender';
import { PHYSICS } from '../../src/config/physics';
import type { CarId } from '../../src/vehicles/carIds';
import { prepareModel } from '../../src/vehicles/prepareModel';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { readBytes } from './helpers';

const vector = ([x, y, z]: number[]): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** The objects that the game looks for. */
const WANTED = ['cabin', 'cabin_far', 'steering_wheel', 'needle_speed', 'needle_revs'];

/** Reads a model with the names of its objects and materials, and understands them as the game does. Windows are see-through. */
export async function readModel(id: CarId | 'tractor'): Promise<THREE.Group> {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const root = (await io.readBinary(readBytes(`${__dirname}/../../public/models/vehicles/${id}.glb`))).getRoot();
  const make = (node: Node): THREE.Object3D => {
    const pieces = (node.getMesh()?.listPrimitives() ?? []).map((p) => {
      const at = p.getAttribute('POSITION')!;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: at.getCount() }, (_, k) => at.getElement(k, [])).flat(), 3));
      const index = p.getIndices();
      if (index) geometry.setIndex(Array.from({ length: index.getCount() }, (_, k) => index.getScalar(k)));
      const made = p.getMaterial();
      return new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({
        name: made?.getName() ?? '', side: made?.getDoubleSided() ? THREE.DoubleSide : THREE.FrontSide, transparent: made?.getAlphaMode() === 'BLEND', opacity: made?.getAlpha() ?? 1,
        transmission: made?.getExtension<Transmission>('KHR_materials_transmission')?.getTransmissionFactor() ?? 0,
      }));
    });
    const object = pieces.length === 1 ? pieces[0]! : new THREE.Group(); // the loader of the game does the same
    object.name = object.userData.name = node.getName();
    object.applyMatrix4(new THREE.Matrix4().fromArray(node.getMatrix()));
    for (const o of [...pieces, ...node.listChildren().map(make)]) if (o !== object) object.add(o);
    return object;
  };
  const model = new THREE.Group();
  for (const node of root.listScenes()[0]!.listChildren()) model.add(make(node));
  putRight(model, WANTED);
  prepareModel(id, model);
  return model;
}

/** What the camera in the driver's seat needs of a vehicle that stands still, with its origin on the road where the settings measure from. The `car` is the sedan. */
export async function parked(kind: 'car' | CarId | 'truck'): Promise<Vehicle & { pull: THREE.Vector3 }> {
  const id = kind === 'car' ? 'sedan' : kind;
  const { views, size } = PHYSICS[id];
  const speed = new THREE.Vector3();
  const object = await readModel(id === 'truck' ? 'tractor' : id);
  return {
    object, speed: 0, dash: id === 'truck' ? { truck: {} } : 'offroad' in PHYSICS[id] ? { offroad: {} } : {}, pull: speed,
    bodies: [{ object, width: size.width, restHeight: 0, rigid: { linvel: () => speed, angvel: () => ({ x: 0, y: 0, z: 0 }) } }],
    views: { driver: vector(views.driver), back: { ...views.back, at: vector(views.back.at) } },
  } as unknown as Vehicle & { pull: THREE.Vector3 };
}

export interface Triangle { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; what: string; both: boolean }

/**
 * Every triangle that is nearer to a place than `reach`, in the frame of the model. Windows do not count, nor does the plain cabin of a model
 * that has a better one for the driver to sit in.
 */
export function trianglesNear(model: THREE.Object3D, place: THREE.Vector3, reach: number): Triangle[] {
  const out: Triangle[] = [];
  const unseen = model.getObjectByName('cabin') && model.getObjectByName('cabin_far');
  const triangle = new THREE.Triangle();
  const nearest = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || (o.material as THREE.Material).transparent) return;
    for (let within: THREE.Object3D | null = o; unseen && within; within = within.parent) if (within === unseen) return;
    const at = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    const { index } = o.geometry as THREE.BufferGeometry;
    const corner = (k: number) => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(k) : k).applyMatrix4(o.matrixWorld);
    const { material, parent } = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    for (let k = 0; k < (index ?? at).count; k += 3) {
      const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)];
      if (triangle.set(a, b, c).closestPointToPoint(place, nearest).distanceTo(place) > reach) continue;
      out.push({ a, b, c, what: `${parent?.name} (${material.name})`, both: material.side === THREE.DoubleSide });
    }
  });
  return out;
}

/**
 * How far in front of the camera the nearest thing in its picture is, metres, measured straight ahead as the near plane is: whatever is nearer
 * than that plane is cut open. Surfaces that show the camera their back are not drawn.
 */
export function nearestInPicture(camera: THREE.PerspectiveCamera, triangles: readonly Triangle[]): { depth: number; what: string } {
  const [high, wide] = [Math.tan((camera.fov * Math.PI) / 360), Math.tan((camera.fov * Math.PI) / 360) * camera.aspect];
  const best = { depth: Infinity, what: '' };
  const toView = camera.matrixWorldInverse;
  /** Inside each of them is what the picture shows: x and y from the middle, and z ahead of the camera. */
  const sides: ((p: THREE.Vector3) => number)[] = [(p) => p.z * wide - p.x, (p) => p.z * wide + p.x, (p) => p.z * high - p.y, (p) => p.z * high + p.y, (p) => p.z];
  for (const t of triangles) {
    let shape = [t.a, t.b, t.c].map((p) => { const q = p.clone().applyMatrix4(toView); q.z = -q.z; return q; });
    if (shape.every((p) => p.z > best.depth) || shape.every((p) => p.z < 0)) continue;
    const [p, q, r] = shape as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    // with z pointing away from the camera the handedness is swapped, so a front shows itself the other way round
    const facing = q.clone().sub(p).cross(r.clone().sub(p)).dot(p);
    if (!t.both && facing <= 0) continue;
    for (const inside of sides) {
      shape = shape.flatMap((from, k) => {
        const to = shape[(k + 1) % shape.length]!;
        const [d, e] = [inside(from), inside(to)];
        const cut = d * e < 0 ? [from.clone().lerp(to, d / (d - e))] : [];
        return d >= 0 ? [from, ...cut] : cut;
      });
      if (!shape.length) break;
    }
    for (const { z } of shape) if (z < best.depth) Object.assign(best, { depth: z, what: t.what });
  }
  return best;
}

/** What stands in for a vehicle of traffic whose model is missing or cannot be read: a box of its size, on wheels, with lamps where they belong. */
import * as THREE from 'three';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../config/trafficModels';

/** Size of the lenses, metres, and how far they stand out of the box. */
const LENS = { width: 0.24, height: 0.13, out: 0.01 };
/** The sides of the box slope inwards above this share of its height, down to this share of its width and length: enough to tell a car from a crate. */
const ROOF = { from: 0.55, width: 0.82, length: 0.62 };

const look = (name: string, color: number, roughness: number, clearcoat = 0): THREE.Material => new THREE.MeshPhysicalMaterial({ name, color, roughness, clearcoat });

export function plainVehicle(id: TrafficModelId): THREE.Group {
  const { length, width, height, ahead, axles, track, wheel, clearance, head, tail } = TRAFFIC_MODELS[id];
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, name = '') => group.add(Object.assign(new THREE.Mesh(geometry, material), { name }));
  const [paint, tyre, white, red] = [look('paint', 0xffffff, 0.5, 0.7), look('tyre', 0x161617, 0.9), look('headlight', 0xdde5ea, 0.12), look('taillight', 0x8a0d0c, 0.12)];
  const middle = ahead - length / 2;
  // whatever is higher than wide is a box up to its roof
  const high = height - clearance;
  const boxy = height > width * 1.05;
  const waist = boxy ? high : high * ROOF.from;
  add(new THREE.BoxGeometry(width, waist, length).translate(0, clearance + waist / 2, middle), paint);
  if (!boxy) {
    const cabin = new THREE.CylinderGeometry(Math.SQRT1_2 * ROOF.width, Math.SQRT1_2 * 0.96, 1, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
    cabin.scale(width, high - waist, length * ROOF.length).translate(0, clearance + (high + waist) / 2, middle - 0.05 * length).computeVertexNormals();
    add(cabin, look('window', 0x0d1113, 0.08));
  }
  axles.forEach((z, k) => {
    const apart = track[Math.min(1, k)]! / 2;
    for (const side of apart ? [1, -1] : [0]) {
      const name = `wheel_${k ? 'r' : 'f'}${side > 0 ? 'l' : side < 0 ? 'r' : ''}`;
      add(new THREE.CylinderGeometry(wheel.radius, wheel.radius, wheel.width, 14).rotateZ(Math.PI / 2).translate(side * apart, wheel.radius, z), tyre, name);
    }
  });
  const lens = (material: THREE.Material, { up, out }: { up: number; out: number }, way: 1 | -1) => {
    for (const side of out ? [1, -1] : [0]) {
      const pane = new THREE.PlaneGeometry(Math.min(LENS.width, width / 3), LENS.height).rotateY(way > 0 ? 0 : Math.PI);
      add(pane.translate(side * out, up, middle + way * (length / 2 + LENS.out)), material);
    }
  };
  if (TRAFFIC_MODELS[id].drives) lens(white, head, 1);
  lens(red, tail, -1);
  lens(look('brakelight', 0x6b0b0b, 0.12), { up: tail.up + LENS.height, out: tail.out }, -1);
  return group;
}

/** The needles on the dials of a dashboard. */
import * as THREE from 'three';
import type { Gauge, Needle } from '../../config/gauges';
import { clamp, damp } from '../../core/math';
import { ONLY_MAIN_VIEW } from '../../render/layers';

interface Hand { name: Needle; gauge: Gauge; node: THREE.Object3D; zero: THREE.Quaternion; shown: number }
/** One shape of a needle in a batch: its number there, and how it stands on its needle. */
interface Blade { node: THREE.Object3D; id: number; stands: THREE.Matrix4 }

/** The pin at each end of a dial stops the needle a little beyond its scale. */
const PIN = 0.02;
/** No needle is longer than this, metres. */
const REACH = 0.1;

export class Needles {
  private readonly hands: Hand[];
  private readonly batches: { mesh: THREE.BatchedMesh; blades: Blade[] }[] = [];

  constructor(private readonly model: THREE.Object3D, gauges: Partial<Record<Needle, Gauge>>) {
    this.hands = (Object.entries(gauges) as [Needle, Gauge][]).flatMap(([name, gauge]) => {
      const node = model.getObjectByName(name);
      return node ? [{ name, gauge, node, zero: node.quaternion.clone(), shown: gauge.from }] : [];
    });
    this.gather();
    this.move();
    for (const { mesh } of this.batches) {
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += REACH; // wherever they turn to
    }
  }

  get count(): number {
    return this.hands.length;
  }

  find(name: Needle): THREE.Object3D | null {
    return this.hands.find((hand) => hand.name === name)?.node ?? null;
  }

  set visible(on: boolean) {
    for (const { node } of this.hands) node.visible = on;
    for (const { mesh } of this.batches) mesh.visible = on;
  }

  /** Moves them on towards their readings. */
  turn(dt: number, readings: Record<Needle, number>): void {
    for (const hand of this.hands) {
      const { from, to, turns, lag } = hand.gauge;
      hand.shown += (readings[hand.name] - hand.shown) * damp(lag, dt);
      const share = clamp((hand.shown - from) / (to - from), -PIN, 1 + PIN);
      // the own z axis of a needle points away from the driver, as that of the steering wheel does, so for the driver this is clockwise
      hand.node.quaternion.copy(hand.zero).multiply(turned.setFromAxisAngle(AXIS, (share * turns * Math.PI) / 180));
    }
    this.move();
  }

  /** What is painted follows the needles. */
  private move(): void {
    for (const { mesh, blades } of this.batches) {
      for (const { node, id, stands } of blades) {
        node.updateMatrix();
        mesh.setMatrixAt(id, place.multiplyMatrices(node.matrix, stands));
      }
    }
  }

  /** A truck has nine needles. Those of the same material are painted together, in one draw call instead of one for each. */
  private gather(): void {
    this.model.updateWorldMatrix(true, true);
    const kinds = new Map<string, { node: THREE.Object3D; part: THREE.Mesh }[]>();
    for (const { node } of this.hands) {
      node.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const geometry = part.geometry as THREE.BufferGeometry;
        const shape = Object.entries(geometry.attributes).map(([name, { itemSize, normalized }]) => `${name} ${itemSize} ${normalized}`).sort();
        const kind = [(part.material as THREE.Material).uuid, node.parent!.uuid, !geometry.index, ...shape].join();
        kinds.set(kind, [...(kinds.get(kind) ?? []), { node, part }]);
      });
    }
    for (const list of kinds.values()) {
      if (list.length < 2) continue;
      const sum = (size: (geometry: THREE.BufferGeometry) => number) => list.reduce((n, { part }) => n + size(part.geometry as THREE.BufferGeometry), 0);
      const [corners, indices] = [sum((g) => g.getAttribute('position').count), sum((g) => g.index?.count ?? 0)];
      const mesh = new THREE.BatchedMesh(list.length, corners, indices, list[0]!.part.material as THREE.Material);
      mesh.name = 'needles';
      mesh.perObjectFrustumCulled = mesh.sortObjects = false;
      mesh.layers.set(ONLY_MAIN_VIEW);
      list[0]!.node.parent!.add(mesh); // the needles stand in the same frame, and are hidden together with it
      const blades = list.map(({ node, part }) => {
        part.layers.disableAll();
        return { node, id: mesh.addInstance(mesh.addGeometry(part.geometry)), stands: node.matrixWorld.clone().invert().multiply(part.matrixWorld) };
      });
      this.batches.push({ mesh, blades });
    }
  }

  dispose(): void {
    for (const { mesh } of this.batches) {
      mesh.removeFromParent();
      mesh.dispose();
    }
  }
}

const AXIS = new THREE.Vector3(0, 0, 1);
const turned = new THREE.Quaternion();
const place = new THREE.Matrix4();

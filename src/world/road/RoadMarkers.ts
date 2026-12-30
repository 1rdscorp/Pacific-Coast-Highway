/** The amber reflectors glued in pairs beside the double yellow line. One small instanced mesh near the camera, and points of light in headlights (light/Glints.ts). */
import * as THREE from 'three';
import { lerp, random } from '../../core/math';
import type { RoadPath, RoadPoint } from '../../map/RoadPath';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import type { ViewInfo } from '../context';
import type { Glint } from '../light/Glints';
import { LOOK } from './roadLook';

/** Caltrans sets a pair every 24 ft (7.32 m), 2 inches clear of the paint. */
const SPACING = 7.32;
const ASIDE = LOOK.paint.yellowGap / 2 + LOOK.paint.yellowWidth + 0.051 + 0.051;
/** Metres from the camera to which they are drawn; further off they are smaller than a pixel. */
const DISTANCE = 130;
/** Move this far before the set is worked out again. */
const REFRESH = 6;
/** 4 inches square at the base, sloping in to a smaller top 0.7 inch above the road. */
const HALF_BASE = 0.051;
const HALF_TOP = { across: 0.042, along: 0.02 };
const HEIGHT = 0.018;
const AMBER = 0xe8a92a;
/** Candela for each lux. New ones have 0.47; after a year of traffic a tenth of that may be left. No two are alike. */
const POWER = [0.08, 0.32] as const;
/** From here on they shine as points: nearer the driver sits too high above the lamps to see it, metres. */
const GLINT_FROM = 6;

/** Where they are, metres: how far apart, how far beside the middle of the road, and half as wide as one is. */
export const MARKERS = { spacing: SPACING, aside: ASIDE, half: HALF_BASE };

/** All of them along a road. */
export function amberGlints(road: RoadPath): Glint[] {
  const any = random(24);
  const list: Glint[] = [];
  for (let s = SPACING; s < road.length; s += SPACING) {
    const { heading } = road.at(s, point);
    for (const d of [-ASIDE, ASIDE]) {
      const { x, z } = road.offset(s, d);
      list.push({ x, y: road.height(s, d) + HEIGHT, z, heading, power: lerp(POWER[0], POWER[1], any()), colour: 'amber', from: GLINT_FROM });
    }
  }
  return list;
}

export class RoadMarkers {
  private readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(private readonly road: RoadPath, private readonly parent: THREE.Object3D) {
    const material = new THREE.MeshStandardMaterial({ color: AMBER, roughness: 0.3 });
    this.mesh = new THREE.InstancedMesh(markerShape(), material, 2 * (Math.ceil((2 * DISTANCE) / SPACING) + 1));
    this.mesh.name = 'road reflectors';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false; // they are always around the camera
    this.mesh.layers.set(ONLY_MAIN_VIEW); // too small for the truck's mirrors
    this.mesh.count = 0;
    parent.add(this.mesh);
  }

  update(view: ViewInfo): void {
    if (Math.abs(view.x - this.lastX) < REFRESH && Math.abs(view.z - this.lastZ) < REFRESH) return;
    this.lastX = view.x;
    this.lastZ = view.z;
    const { mesh, road } = this;
    const near = road.locate(view.x, view.z, DISTANCE);
    mesh.count = 0;
    if (!near) return;
    // positions are kept relative to the camera's spot, where 32-bit numbers are still precise
    mesh.position.set(Math.round(view.x), 0, Math.round(view.z));
    const last = Math.min(road.length, near.s + DISTANCE);
    for (let s = Math.ceil(Math.max(0, near.s - DISTANCE) / SPACING) * SPACING; s < last; s += SPACING) {
      const p = road.at(s, point);
      ahead.set(p.tx, p.grade, p.tz).normalize();
      left.set(p.tz, 0, -p.tx);
      up.crossVectors(ahead, left);
      matrix.makeBasis(left, up, ahead);
      for (const d of [-ASIDE, ASIDE]) {
        matrix.setPosition(p.x - p.tz * d - mesh.position.x, road.height(s, d), p.z + p.tx * d - mesh.position.z);
        mesh.setMatrixAt(mesh.count++, matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

/**
 * A low pyramid with its top cut off: x across the road, y up, z along it. Every side has corners of its own and so is flat. A shader could find out the same from the neighbours of a pixel (flatShading), but
 * not where a side is smaller than a pixel: there it has nothing to go by, and on some cards what comes out is no number.
 */
function markerShape(): THREE.BufferGeometry {
  const ring = (x: number, y: number, z: number) => [-x, y, -z, x, y, -z, x, y, z, -x, y, z];
  const corners = [...ring(HALF_BASE, 0, HALF_BASE), ...ring(HALF_TOP.across, HEIGHT, HALF_TOP.along)];
  const index = [4, 7, 6, 4, 6, 5];
  for (let k = 0; k < 4; k++) {
    const next = (k + 1) % 4;
    index.push(k, k + 4, next + 4, k, next + 4, next);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
  g.setIndex(index);
  const sides = g.toNonIndexed();
  sides.computeVertexNormals();
  return sides;
}

const matrix = new THREE.Matrix4();
const left = new THREE.Vector3();
const up = new THREE.Vector3();
const ahead = new THREE.Vector3();
const point = {} as RoadPoint;

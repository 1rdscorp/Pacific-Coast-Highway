/**
 * The net of triangles the sea is drawn with: rings and spokes centred under the camera, fine nearby and
 * coarser with distance, out to the horizon. Only the part inside the view is drawn.
 */
import * as THREE from 'three';

/** Share of the rings spent on the first stretch, where waves are big enough to see their shape. */
const NEAR_SHARE = 0.9;
const NEAR_REACH = 3500;
/** Innermost ring: a share of the camera height, within limits, metres. */
const INNER = { share: 0.35, least: 1.2, most: 60 };
/** A calm sea is seen sqrt(height) times this many metres far before the Earth curves away. */
const HORIZON = 3570;
/** Extra spokes drawn on each side of the view. */
const SPARE_SPOKES = 2;

/** The net in the shader: from ring number to metres from the camera. */
export const NET_GLSL = /* glsl */ `
uniform vec4 netRings; // innermost radius, growth over the near rings, radius where they end, growth over the far ones
uniform vec2 netGap; // angle between spokes, share of the near rings between one ring and the next
float netRadius(float ring) { // ring runs 0..1 from the middle to the horizon
  const float split = ${NEAR_SHARE.toFixed(3)};
  if (ring <= 0.0) return 0.0;
  return ring < split ? netRings.x * exp(netRings.y * ring / split) : netRings.z * exp(netRings.w * (ring - split) / (1.0 - split));
}
/** Metres between neighbouring points of the net. */
float netSpacing(float radius) { return radius * max(netGap.x, netRings.y * netGap.y); }`;

/** Corners of the picture, left to right and bottom to top. */
const CORNER_X = [-1, 1, -1, 1];
const CORNER_Y = [-1, -1, 1, 1];
const ray = new THREE.Vector3();
const toView = new THREE.Matrix4();

export class SeaNet {
  readonly geometry = new THREE.BufferGeometry();
  readonly uniforms = { netRings: { value: new THREE.Vector4(1, 1, NEAR_REACH, 1) }, netGap: { value: new THREE.Vector2() } };

  constructor(private readonly rings: number, private readonly spokes: number) {
    this.uniforms.netGap.value.set((2 * Math.PI) / spokes, 1 / (rings * NEAR_SHARE));
    // x and z: direction of the spoke, y: ring number as a share
    const position = new Float32Array(spokes * (rings + 1) * 3);
    let k = 0;
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * 2 * Math.PI;
      for (let r = 0; r <= rings; r++) {
        position[k++] = Math.cos(a);
        position[k++] = r / rings;
        position[k++] = Math.sin(a);
      }
    }
    // spoke by spoke and twice round, so any arc of the circle is one unbroken run of triangles
    const index = new Uint32Array(spokes * 2 * rings * 6);
    k = 0;
    for (let s = 0; s < spokes * 2; s++) {
      const a = (s % spokes) * (rings + 1);
      const b = ((s + 1) % spokes) * (rings + 1);
      for (let r = 0; r < rings; r++) {
        index[k++] = a + r; index[k++] = b + r; index[k++] = a + r + 1;
        index[k++] = b + r; index[k++] = b + r + 1; index[k++] = a + r + 1;
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    this.geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }

  /** False when the camera looks only at the sky. */
  sees(camera: THREE.PerspectiveCamera): boolean {
    let lowest = 1;
    for (let k = 0; k < 4; k++) lowest = Math.min(lowest, throughCorner(camera, k).y);
    return lowest < 0;
  }

  /** Fits the net to a camera, just before it is drawn. */
  fit(camera: THREE.PerspectiveCamera): void {
    const height = Math.max(0.5, camera.matrixWorld.elements[13]!);
    const inner = Math.min(INNER.most, Math.max(INNER.least, height * INNER.share));
    const horizon = Math.min(camera.far * 0.97, Math.max(3 * NEAR_REACH, HORIZON * Math.sqrt(height)));
    this.uniforms.netRings.value.set(inner, Math.log(NEAR_REACH / inner), NEAR_REACH, Math.log(horizon / NEAR_REACH));

    // compass angles of the edges of the view, left and right of straight ahead
    const e = camera.matrixWorld.elements;
    const ahead = Math.atan2(-e[10]!, -e[8]!);
    let left = 0;
    let right = 0;
    for (let k = 0; k < 4; k++) {
      const c = throughCorner(camera, k);
      const turn = Math.atan2(c.z, c.x) - ahead;
      const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
      left = Math.min(left, angle);
      right = Math.max(right, angle);
    }
    let first = 0;
    let count = this.spokes;
    if (right - left < Math.PI && !looksAlongPlumbLine(camera)) {
      const spoke = this.uniforms.netGap.value.x;
      first = Math.floor((ahead + left) / spoke) - SPARE_SPOKES;
      count = Math.min(count, Math.ceil((ahead + right) / spoke) + SPARE_SPOKES - first);
      first = ((first % this.spokes) + this.spokes) % this.spokes;
    }
    this.geometry.setDrawRange(first * this.rings * 6, count * this.rings * 6);
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** Direction from the eye through a corner of the picture. The result is reused by the next call. */
function throughCorner(camera: THREE.PerspectiveCamera, k: number): THREE.Vector3 {
  return ray.set(CORNER_X[k]!, CORNER_Y[k]!, 0.5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld);
}

/** True when straight down (or straight up) is in the picture: then every compass direction is in view. */
function looksAlongPlumbLine(camera: THREE.PerspectiveCamera): boolean {
  const back = camera.matrixWorld.elements[9]!; // height of the axis pointing out of the back of the camera
  if (Math.abs(back) < 0.2) return false;
  toView.copy(camera.matrixWorld).invert();
  ray.set(0, back > 0 ? -1 : 1, 0).transformDirection(toView).applyMatrix4(camera.projectionMatrix);
  return Math.abs(ray.x) <= 1 && Math.abs(ray.y) <= 1;
}

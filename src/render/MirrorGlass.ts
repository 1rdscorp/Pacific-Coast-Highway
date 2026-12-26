/**
 * The glass of one mirror in the model of a vehicle: every mesh whose material is called `mirror_left`, `mirror_right`, `mirror_inside`
 * and so on. It shows a live picture instead of the material that it came with.
 */
import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { TO_DRIVER, turnFaces } from '../vehicles/faces';
import type { MirrorView } from '../vehicles/Vehicle';
import { WETTEN_GLSL } from '../world/atmosphere/wet';
import { inPicture } from './couldSee';
import { DROP_GLSL, dropTexture, SHEET } from './dropTexture';
import { ONLY_MAIN_VIEW } from './layers';

/** Share of the light that the glass gives back. */
const TINT = 0.92;
/**
 * A real mirror is seen at an angle, so the picture on it is not evenly spread: it is worked out for corners that are no further apart than this, metres.
 * And how often a triangle may be divided for that.
 */
const CORNERS = 0.025;
const DIVIDED = 12;

/** As soon as this share of the width of the glass is on the page it counts fully, and less if there is only its rim. */
const ENOUGH = 0.2;

/**
 * Drops on the glass of the mirrors outside, in the rain. A drop shows the whole picture, small and upside down. `size` is that of the picture on the glass,
 * metres. No wiper gets there, but it faces back: so there are only some, of the numbers up to MANY on the sheet.
 */
const MANY = 0.4;
function letDrop(material: THREE.MeshBasicMaterial, size: THREE.Vector2): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { dropSheet: { value: dropTexture() }, glassSize: { value: size } });
    const own = `${WETTEN_GLSL}\n${DROP_GLSL}\nuniform sampler2D dropSheet;\nuniform vec2 glassSize;\n`;
    shader.fragmentShader = own + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      #include <map_fragment>
      float many = ${MANY.toFixed(2)} * dropsNow();
      if (many > 0.0) {
        vec4 drop = texture2D(dropSheet, vMapUv * glassSize / ${SHEET.toFixed(3)});
        float there = smoothstep(0.36, 0.6, drop.a) * dropThere(drop.b, many);
        vec2 slope = drop.rg * 2.0 - 1.0;
        vec3 lens = textureLod(map, clamp(vMapUv - slope * vec2(0.32, 0.45), 0.02, 0.98), 2.0).rgb;
        lens *= mix(1.05, 0.55, smoothstep(0.45, 1.0, dot(slope, slope))); // dark towards its rim
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * lens, there);
      }`);
  };
  material.customProgramCacheKey = () => 'mirror in the rain';
}

/** How far behind its glass one sees one's own eyes in a mirror, metres: as far as they are in front of a flat one, nearer in a curved one. */
export function behindGlass({ curve }: MirrorView, middle: THREE.Vector3, eyes: THREE.Vector3): number {
  return curve === undefined ? 0 : 1 / (1 / eyes.distanceTo(middle) + 2 / curve);
}

export class MirrorGlass {
  /** Its middle, in the vehicle's own frame. */
  readonly middle = new THREE.Vector3();
  private readonly material: THREE.MeshBasicMaterial;
  /** Around the glass, in the vehicle's own frame. */
  private readonly box = new THREE.Box3();

  /**
   * Null if the vehicle has no glass of that name. `eyes` are those of the driver, and `turned` is how the camera that paints the picture is turned, both
   * in the vehicle's own frame.
   */
  static find(vehicle: THREE.Object3D, mirror: string, view: MirrorView, eyes: THREE.Vector3, turned: THREE.Quaternion): MirrorGlass | null {
    const name = `mirror_${mirror}`;
    const meshes: THREE.Mesh[] = [];
    vehicle.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === name) meshes.push(o);
    });
    return meshes.length ? new MirrorGlass(vehicle, name, meshes, view, eyes, turned) : null;
  }

  private constructor(
    private readonly vehicle: THREE.Object3D, name: string, private readonly meshes: THREE.Mesh[],
    view: MirrorView, eyes: THREE.Vector3, turned: THREE.Quaternion,
  ) {
    this.material = new THREE.MeshBasicMaterial({ name, color: new THREE.Color(TINT, TINT, TINT), fog: false });
    vehicle.updateWorldMatrix(true, true);
    const { box } = this;
    const corners = meshes.map((mesh) => {
      const flat = shapeOf(mesh.geometry);
      const into = new THREE.Matrix4().copy(vehicle.matrixWorld).invert().multiply(mesh.matrixWorld);
      mesh.geometry = turnFaces(view.curve ? new TessellateModifier(CORNERS, DIVIDED).modify(flat) : flat, into, () => TO_DRIVER);
      const at = mesh.geometry.getAttribute('position');
      return Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
    });
    for (const list of corners) for (const p of list) box.expandByPoint(p);
    box.getCenter(this.middle);
    // Where each corner is as the camera sees it, from the middle of the glass. This does not depend on the texture coordinates of the model.
    // What is on the camera's right is on the vehicle's left, because it looks back. So on the glass left stays left, as in any mirror.
    const back = turned.clone().invert();
    const behind = behindGlass(view, this.middle, eyes);
    const seen = corners.map((list) => list.map((p) => {
      const at = p.clone().sub(this.middle);
      if (!behind) return at; // it stands in the glass itself
      at.applyQuaternion(back);
      return at.multiplyScalar(behind / (behind - at.z)); // the edge that is nearer to it looks larger
    }));
    // The picture is as large as it would be in real glass, or larger if it could not fill this one otherwise. It is not stretched, so some of it may be
    // cut off.
    const fill = seen.flat().reduce((most, { x, y }) => Math.max(most, Math.abs(x), Math.abs(y) * view.shape), 0);
    const wide = 2 * Math.max(fill, behind * Math.tan(view.across / 2));
    const high = wide / view.shape;
    if (name !== 'mirror_inside') letDrop(this.material, new THREE.Vector2(wide, high));
    meshes.forEach((mesh, i) => {
      mesh.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(seen[i]!.flatMap((p) => [0.5 + p.x / wide, 0.5 + p.y / high]), 2));
      mesh.material = this.material;
      mesh.layers.set(ONLY_MAIN_VIEW); // a mirror cannot paint a picture while it shows it
    });
  }

  set picture(picture: THREE.Texture) {
    this.material.map = picture;
  }

  /** How high it looks through a camera, as a share of the page, and less if only its rim is there. 0 while it cannot be seen. */
  height(camera: THREE.Camera): number {
    const { vehicle, box, middle } = this;
    if (!this.meshes.some(isShown)) return 0;
    const eye = vehicle.worldToLocal(from.setFromMatrixPosition(camera.matrixWorld));
    if (eye.z > middle.z) return 0; // from in front there is only the back of the mirror
    const high = ((box.max.y - box.min.y) / eye.distanceTo(middle)) * camera.projectionMatrix.elements[5]! * 0.5;
    toPicture.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(vehicle.matrixWorld);
    return high * Math.min(1, inPicture(box, toPicture) / ENOUGH);
  }

  dispose(): void {
    this.material.dispose();
    for (const mesh of this.meshes) mesh.geometry.dispose();
  }
}

/** The triangles of a geometry and nothing else, as plain numbers, however the file has stored them. */
function shapeOf(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const corners = Array.from({ length: (index ?? at).count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(k) : k).toArray());
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
}

/** The glass inside a car goes away with the finely made cabin while the camera is further off. */
const isShown = (part: THREE.Object3D): boolean => part.visible && (!part.parent || isShown(part.parent));

const from = new THREE.Vector3();
const toPicture = new THREE.Matrix4();

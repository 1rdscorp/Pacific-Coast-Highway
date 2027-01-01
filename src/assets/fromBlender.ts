/**
 * Puts right in a model what is easily overlooked in Blender, as long as there is no doubt about what was meant. So the rest of the game can go by the names
 * and materials that docs/MODELS.md describes.
 */
import * as THREE from 'three';

/** Glass that lets all light through still hides this share of what is behind it, or it could not be seen at all. */
const FILM = 0.25;
/** Where the Alpha of a picture is below this there is nothing. */
const HOLE = 0.02;

/** A name as the game spells it. Blender calls the second thing of a name `gauge.001`, and some people write `Wheel FL`. */
export const plainName = (name: string): string => name.trim().replace(/\.\d{3,}$/, '').replace(/[\s.-]+/g, '_').toLowerCase();

/** Of these there may be any number, and what stands behind the first word is up to whoever made the model: `wiper_left`, `wiper_middle`, `link_shaft`. */
const FREE = /^(wiper|link|arm)_./;

/** What an object is called in Blender, which the loader notes in userData. The pieces of an object with several materials have no such name. */
export const nameInBlender = (o: THREE.Object3D): string | undefined => o.userData.name as string | undefined;

/** `wanted` are the names of the objects that the game looks for in this model. Returns those that it does not have. */
export function putRight(model: THREE.Object3D, wanted: readonly string[]): string[] {
  takeOffBones(model);
  const objects: THREE.Object3D[] = [];
  const materials = new Set<THREE.MeshPhysicalMaterial>();
  model.traverse((o) => {
    if (nameInBlender(o) !== undefined) objects.push(o);
    else if (wanted.includes(o.name) || FREE.test(o.name)) o.name = ''; // a piece is called like the mesh in its object, and would be taken for the whole of it
    if (o instanceof THREE.Mesh) materials.add(o.material as THREE.MeshPhysicalMaterial);
  });
  for (const material of materials) {
    material.name = plainName(material.name);
    letLightThrough(material);
  }
  const free = objects.filter((o) => FREE.test(plainName(nameInBlender(o)!)));
  for (const o of free) o.name = plainName(nameInBlender(o)!);
  return wanted.filter((name) => {
    const kind = FREE.exec(name)?.[1];
    if (kind) return !free.some((o) => o.name.startsWith(`${kind}_`));
    const meant = objects.find((o) => nameInBlender(o) === name) ?? objects.find((o) => plainName(nameInBlender(o)!) === name);
    if (meant) meant.name = name;
    return !meant;
  });
}

/**
 * Something with an Armature modifier goes where its bones are, and not where the thing is that it hangs on. So the bodywork of a car would stay behind, and a wheel
 * would not roll. The game moves no bones: such a mesh gets the shape that they give it in the file, and is like any other then.
 */
function takeOffBones(model: THREE.Object3D): void {
  const bound: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if (o instanceof THREE.SkinnedMesh) bound.push(o); });
  if (bound.length) model.updateMatrixWorld(true);
  for (const old of bound) {
    const shape = new THREE.BufferGeometry().setIndex(old.geometry.getIndex());
    for (const [name, list] of Object.entries(old.geometry.attributes) as [string, THREE.BufferAttribute][]) {
      if (name.startsWith('skin')) continue;
      shape.setAttribute(name, ['position', 'normal', 'tangent'].includes(name) ? bent(old, name, list) : list);
    }
    const mesh = new THREE.Mesh().copy(old as THREE.Mesh, false);
    mesh.geometry = shape;
    for (const child of [...old.children]) mesh.add(child);
    old.parent!.add(mesh);
    old.removeFromParent();
  }
}

/** Places or directions of a mesh as its bones, and its shape keys, change them. */
function bent(mesh: THREE.SkinnedMesh, name: string, { count, itemSize }: THREE.BufferAttribute): THREE.BufferAttribute {
  const all = new Float32Array(count * itemSize);
  const one = itemSize === 4 ? new THREE.Vector4() : new THREE.Vector3();
  for (let k = 0; k < count; k++) mesh.getVertexAttribute(name, k, one).toArray(all, k * itemSize);
  return new THREE.BufferAttribute(all, itemSize);
}

/** One can see through glass everywhere. What is see-through only in places, because its picture says so, counts as solid: a sticker, for example. */
export const isGlass = ({ transparent, opacity }: THREE.Material): boolean => transparent && opacity < 1;

/**
 * For glass made with Transmission, three.js paints everything solid a second time and then blurs it. Glass that is simply see-through looks much the same:
 * the less light it lets through, the more it hides. (Blender colours light where it enters glass and where it comes out. So one sheet lets through the root
 * of its colour.) An Alpha below 1 always means see-through, also in files of older versions of Blender, which want to be told so in another place too.
 *
 * If Alpha comes from a picture, Blender always calls the material see-through, even if nothing in the picture is. So whatever there is of it hides what is
 * behind it, or one would look through the paint of a car at its wheels.
 */
function letLightThrough(m: THREE.MeshPhysicalMaterial): void {
  if (m.transmission > 0 && !m.transmissionMap) {
    const { r, g, b } = m.color;
    m.opacity *= 1 - (1 - FILM) * m.transmission * Math.sqrt(0.2126 * r + 0.7152 * g + 0.0722 * b);
    m.color.multiplyScalar(1 - m.transmission);
    m.transmission = 0;
  }
  if (m.alphaTest) return;
  if (m.opacity < 1) {
    m.transparent = true;
    m.depthWrite = false;
  } else if (m.transparent) {
    m.depthWrite = m.forceSinglePass = true;
    m.alphaTest = HOLE;
  }
}

/**
 * Puts right in a model what is easily overlooked in Blender, as long as there is no doubt about what was meant. So the rest of the game can go by the names
 * and materials that docs/MODELS.md describes.
 */
import * as THREE from 'three';

/** Glass that lets all light through still hides this share of what is behind it, or it could not be seen at all. */
const FILM = 0.25;

/** A name as the game spells it. Blender calls the second thing of a name `gauge.001`, and some people write `Wheel FL`. */
export const plainName = (name: string): string => name.trim().replace(/\.\d{3,}$/, '').replace(/[\s.-]+/g, '_').toLowerCase();

/** What an object is called in Blender, which the loader notes in userData. The pieces of an object with several materials have no such name. */
export const nameInBlender = (o: THREE.Object3D): string | undefined => o.userData.name as string | undefined;

/** `wanted` are the names of the objects that the game looks for in this model. Returns those that it does not have. */
export function putRight(model: THREE.Object3D, wanted: readonly string[]): string[] {
  const objects: THREE.Object3D[] = [];
  const materials = new Set<THREE.MeshPhysicalMaterial>();
  model.traverse((o) => {
    if (nameInBlender(o) !== undefined) objects.push(o);
    else if (wanted.includes(o.name)) o.name = ''; // a piece is called like the mesh in its object, and would be taken for the whole of it
    if (o instanceof THREE.Mesh) materials.add(o.material as THREE.MeshPhysicalMaterial);
  });
  for (const material of materials) {
    material.name = plainName(material.name);
    letLightThrough(material);
  }
  return wanted.filter((name) => {
    const meant = objects.find((o) => nameInBlender(o) === name) ?? objects.find((o) => plainName(nameInBlender(o)!) === name);
    if (meant) meant.name = name;
    return !meant;
  });
}

/**
 * For glass made with Transmission, three.js paints everything solid a second time and then blurs it. Glass that is simply see-through looks much the same:
 * the less light it lets through, the more it hides. (Blender colours light where it enters glass and where it comes out. So one sheet lets through the root
 * of its colour.) An Alpha below 1 always means see-through, also in files of older versions of Blender, which want to be told so in another place too.
 */
function letLightThrough(m: THREE.MeshPhysicalMaterial): void {
  if (m.transmission > 0 && !m.transmissionMap) {
    const { r, g, b } = m.color;
    m.opacity *= 1 - (1 - FILM) * m.transmission * Math.sqrt(0.2126 * r + 0.7152 * g + 0.0722 * b);
    m.color.multiplyScalar(1 - m.transmission);
    m.transmission = 0;
  }
  if (m.opacity === 1 || m.alphaTest) return;
  m.transparent = true;
  m.depthWrite = false;
}

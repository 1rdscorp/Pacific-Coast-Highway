/**
 * The order in which solid things are drawn. By itself three.js draws together what wears the same material, and takes the materials in the order in which they were made. But many materials share a
 * shader, and to change from one shader to another gives the script much more to do than to change from one material to another. So here all that is drawn with one shader comes together.
 */
import type * as THREE from 'three';
import type { RenderItem } from 'three/src/renderers/webgl/WebGLRenderLists.js';

export function drawByShader(gl: THREE.WebGLRenderer): void {
  /** The number of its shader for every material that has one. */
  const shaders = new WeakMap<THREE.Material, number>();
  const shaderOf = (material: THREE.Material): number => {
    let shader = shaders.get(material);
    if (shader === undefined) {
      shader = (gl.properties.get(material) as { currentProgram?: { id: number } }).currentProgram?.id;
      if (shader === undefined) return -1; // it has not been drawn yet
      shaders.set(material, shader);
    }
    return shader;
  };
  gl.setOpaqueSort((a: RenderItem, b: RenderItem) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
    || (a.material === b.material ? 0 : shaderOf(a.material) - shaderOf(b.material) || a.material.id - b.material.id) || a.materialVariant - b.materialVariant || a.z - b.z || a.id - b.id);
}

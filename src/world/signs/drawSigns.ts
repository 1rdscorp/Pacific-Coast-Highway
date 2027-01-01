/** Draws the panels and posts of signs as copies of a few models: one draw call for each part of a model, however many signs there are. */
import * as THREE from 'three';
import type { WorldContext } from '../context';
import { cullByCopies, instances } from '../inView';
import { throwsBack } from '../light/lampPatch';
import type { Copies } from './BreakableSign';

/** One piece of a model. What is called "face" shows the picture of its sign. */
export interface SignPart { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }
/** Signs are drawn up to `reach` metres away from `eye`, local coordinates. */
export interface Sight { eye: THREE.Vector3; reach: { value: number } }

/** Adds meshes for all copies of a model to `group`. `texture` holds the pictures of the faces. */
export function drawSigns(ctx: WorldContext, group: THREE.Group, parts: readonly SignPart[], copies: Copies, texture: THREE.Texture, { eye, reach }: Sight): void {
  const { matrices, areas } = copies;
  if (!matrices.length) return;
  for (const part of parts) {
    const printed = part.name === 'face';
    const geometry = part.geometry;
    const material = (part.material as THREE.MeshStandardMaterial).clone();
    if (printed) {
      const area = new Float32Array(areas.length * 4);
      areas.forEach((a, i) => a.toArray(area, i * 4));
      geometry.setAttribute('aArea', new THREE.InstancedBufferAttribute(area, 4));
      material.map = texture;
      material.color.set(0xffffff);
      material.alphaTest = 0.5; // the route marker is not a rectangle
    }
    material.customProgramCacheKey = () => `sign-${printed}`;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uReach = reach;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uReach;\n${printed ? 'attribute vec4 aArea;' : ''}`)
        .replace('#include <uv_vertex>', printed ? '#include <uv_vertex>\nvMapUv = aArea.xy + vMapUv * aArea.zw;' : '#include <uv_vertex>')
        // signs beyond reach shrink to nothing instead of flickering as single pixels
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { float away = distance((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, cameraPosition);
            transformed *= 1.0 - smoothstep(uReach * 0.92, uReach, away); }`);
    };
    if (printed) throwsBack(material);
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = !!ctx.graphics.shadows && !printed;
    mesh.receiveShadow = true;
    mesh.name = `signs ${part.name}`;
    mesh.computeBoundingSphere();
    geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    const size = (center.length() + radius) * Math.max(1, ...matrices.map((m) => m.getMaxScaleOnAxis()));
    cullByCopies(mesh, instances(mesh), () => size, { eye, reach: reach.value });
    copies.meshes.push(mesh);
    group.add(mesh);
  }
}

/** Frees what drawSigns() has made. */
export function dropSigns(group: THREE.Group): void {
  for (const m of group.children as THREE.InstancedMesh[]) {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
    m.dispose();
  }
}

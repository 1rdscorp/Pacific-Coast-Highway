/**
 * Road signs. The map says what stands where; every different face is painted once into a shared picture
 * (an atlas), and the panels and posts are GLB models drawn as instances: a few draw calls for all signs.
 */
import * as THREE from 'three';
import { loadJson, MANY } from '../../core/files';
import type { Breakable } from '../../physics/Breakable';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByCopies, instances } from '../inView';
import { throwsBack } from '../light/lampPatch';
import { BreakableSign, Copies, THICK, type SignCopies } from './BreakableSign';
import { FaceAtlas } from './FaceAtlas';
import { platesOf, type SignFile } from './faces';
import { signLayout } from './layout';
import { splinters } from './splinters';

/** Everything is drawn in the first frames, so that no shader has to be prepared when the first sign breaks. */
const WARM_UP = 3;

export class Signs implements WorldPart {
  private readonly group = new THREE.Group();
  private readonly atlas: FaceAtlas;
  private readonly reach = { value: 0 };
  private closed = false;
  private splinters: Copies | null = null;
  private warm = WARM_UP;
  /** The camera, local coordinates. */
  private readonly eye = new THREE.Vector3();

  /** Every sign is added to `breakables` once it can be seen. */
  constructor(private readonly ctx: WorldContext, private readonly breakables: Breakable[]) {
    this.group.name = 'signs';
    ctx.root.add(this.group);
    this.reach.value = ctx.graphics.propDistance * 1.3;
    this.atlas = new FaceAtlas(`${ctx.assets}signs/`, ctx.graphics.name === 'low' ? 1024 : 2048, ctx.graphics.anisotropy);
    this.build().catch((e: unknown) => console.error('Signs could not be built:', e));
  }

  private async build(): Promise<void> {
    const { section, ground, models, assets } = this.ctx;
    const files = await loadJson<SignFile>(`${assets}signs/index.json`, MANY);
    const copies: SignCopies = {
      panels: new Copies(), diamonds: new Copies(), paddles: new Copies(), posts: new Copies(), rods: new Copies(), splinters: new Copies(),
    };
    const signs = section.features.signs.map((sign) => {
      const layout = signLayout(sign, platesOf(sign, files), (x, z) => ground.terrain(x, z)?.height);
      return new BreakableSign(layout, copies, (plate) => this.atlas.add(plate), this.reach.value);
    });
    const texture = await this.atlas.finish();
    const [panel, diamond, post, paddle] = await Promise.all(['sign-panel', 'sign-diamond', 'sign-post', 'postmile-paddle'].map((id) => models.parts(id)));
    if (this.closed) return;
    this.instance(panel!, copies.panels, texture);
    this.instance(diamond!, copies.diamonds, texture);
    this.instance(paddle!.filter((p) => p.name !== 'post'), copies.paddles, texture);
    this.instance(paddle!.filter((p) => p.name === 'post'), copies.rods, texture);
    this.instance(post!, copies.posts, texture);
    const wood = post![0]!.material.clone();
    wood.vertexColors = true;
    this.instance([{ geometry: splinters(THICK.sign), material: wood, name: 'splinters' }], copies.splinters, texture);
    this.splinters = copies.splinters;
    this.breakables.push(...signs);
  }

  private instance(parts: { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }[], copies: Copies, texture: THREE.Texture): void {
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
        shader.uniforms.uReach = this.reach;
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
      mesh.castShadow = !!this.ctx.graphics.shadows && !printed;
      mesh.receiveShadow = true;
      mesh.name = `signs ${part.name}`;
      mesh.computeBoundingSphere();
      geometry.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere!;
      const size = (center.length() + radius) * Math.max(1, ...matrices.map((m) => m.getMaxScaleOnAxis()));
      cullByCopies(mesh, instances(mesh), () => size, { eye: this.eye, reach: this.reach.value });
      copies.meshes.push(mesh);
      this.group.add(mesh);
    }
  }

  update(view: ViewInfo): void {
    this.eye.copy(view.camera.position);
    if (!this.splinters) return;
    if (this.warm > 0) this.warm--;
    for (const m of this.group.children) m.frustumCulled = this.warm === 0;
    for (const m of this.splinters.meshes) m.visible = this.warm > 0 || this.splinters.broken > 0;
  }

  dispose(): void {
    this.closed = true;
    this.ctx.root.remove(this.group);
    for (const m of this.group.children as THREE.InstancedMesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.atlas.dispose();
  }
}

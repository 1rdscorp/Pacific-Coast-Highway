/**
 * Road signs. The map says what stands where; every different face is painted once into a shared picture
 * (an atlas), and the panels and posts are GLB models drawn as instances: a few draw calls for all signs.
 */
import * as THREE from 'three';
import { loadJson, MANY } from '../../core/files';
import type { SignInfo } from '../../map/types';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { FaceAtlas } from './FaceAtlas';
import { clearance, platesOf, type Plate, type SignFile } from './faces';

interface Placed {
  matrix: THREE.Matrix4;
  /** Where its picture is in the atlas. */
  area?: THREE.Vector4;
}
type Lists = Record<'panels' | 'diamonds' | 'paddles' | 'posts' | 'rods', Placed[]>;

const UP = new THREE.Vector3(0, 1, 0);

export class Signs implements WorldPart {
  private readonly group = new THREE.Group();
  private readonly atlas: FaceAtlas;
  private readonly reach = { value: 0 };
  private closed = false;

  constructor(private readonly ctx: WorldContext) {
    this.group.name = 'signs';
    ctx.root.add(this.group);
    this.reach.value = ctx.graphics.propDistance * 1.3;
    this.atlas = new FaceAtlas(`${ctx.assets}signs/`, ctx.graphics.name === 'low' ? 1024 : 2048, ctx.graphics.anisotropy);
    this.build().catch((e: unknown) => console.error('Signs could not be built:', e));
  }

  private async build(): Promise<void> {
    const files = await loadJson<SignFile>(`${this.ctx.assets}signs/index.json`, MANY);
    const lists: Lists = { panels: [], diamonds: [], paddles: [], posts: [], rods: [] };
    for (const sign of this.ctx.section.features.signs) this.place(sign, platesOf(sign, files), lists);
    const texture = await this.atlas.finish();
    const { models } = this.ctx;
    const [panel, diamond, post, paddle] = await Promise.all(['sign-panel', 'sign-diamond', 'sign-post', 'postmile-paddle'].map((id) => models.parts(id)));
    if (this.closed) return;
    this.instance(panel!, lists.panels, texture);
    this.instance(diamond!, lists.diamonds, texture);
    this.instance(paddle!.filter((p) => p.name !== 'post'), lists.paddles, texture);
    this.instance(paddle!.filter((p) => p.name === 'post'), lists.rods, texture);
    this.instance(post!, lists.posts, texture);
  }

  /** Works out where every plate and post of one sign goes. */
  private place(sign: SignInfo, plates: Plate[], out: Lists): void {
    const paddle = sign.plates[0] === 'postmile';
    const { face } = sign;
    // the front (+z) looks back at the traffic that should read it, turned a few degrees off to avoid glare
    const yaw = -sign.heading + (face === 1 ? 0 : Math.PI) + 0.06 * (sign.side === 'r' ? 1 : -1) * face;
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(turn);
    // heights are measured from the road edge or the ground at the post, whichever is higher
    const base = Math.max(sign.y, sign.road_y - 0.35);
    const gap = 0.025;
    let top = base + clearance(sign) + plates.reduce((h, p) => h + p.height, 0) + gap * (plates.length - 1);
    const highest = top;
    const width = Math.max(...plates.map((p) => p.width));
    // wide signs grow away from the road, not over it
    const outward = (sign.side === 'r' ? 1 : -1) * face * Math.max(0, width / 2 - 0.45);
    const centre = new THREE.Vector3(sign.x, 0, sign.z).addScaledVector(right, outward);
    for (const p of plates) {
      const at = centre.clone().setY(top - p.height / 2).addScaledVector(front, paddle ? 0.012 : 0.065);
      const list = paddle ? out.paddles : p.shape === 'diamond' ? out.diamonds : out.panels;
      list.push({ matrix: new THREE.Matrix4().compose(at, turn, new THREE.Vector3(p.width, p.height, 1)), area: this.atlas.add(p) });
      top -= p.height + gap;
    }
    for (const f of width > 1.4 ? [-0.3 * width, 0.3 * width] : [0]) {
      const at = centre.clone().addScaledVector(right, f);
      const foot = Math.min(this.ctx.ground.terrain(at.x, at.z)?.height ?? sign.y, sign.y) - 0.5;
      (paddle ? out.rods : out.posts).push({ matrix: new THREE.Matrix4().compose(at.setY(foot), turn, new THREE.Vector3(1, highest - 0.03 - foot, 1)) });
    }
  }

  private instance(parts: { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }[], list: Placed[], texture: THREE.Texture): void {
    if (!list.length) return;
    for (const part of parts) {
      const printed = part.name === 'face';
      const geometry = part.geometry;
      const material = (part.material as THREE.MeshStandardMaterial).clone();
      if (printed) {
        const area = new Float32Array(list.length * 4);
        list.forEach((p, i) => p.area!.toArray(area, i * 4));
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
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
      mesh.castShadow = !!this.ctx.graphics.shadows && !printed;
      mesh.receiveShadow = true;
      mesh.name = `signs ${part.name}`;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
  }

  update(_view: ViewInfo): void {}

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

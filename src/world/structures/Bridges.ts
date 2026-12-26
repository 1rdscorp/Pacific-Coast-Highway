/** Bridge structures and railings. Each bridge is one GLB, placed by its origin on the road. */
import * as THREE from 'three';
import type { BridgeInfo } from '../../map/types';
import { shadersFor } from '../../render/stages';
import { standStill } from '../../render/still';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByBox } from '../inView';
import { LateArrival } from '../LateArrival';

/**
 * The little windows in the railing are drawn up to this far away, metres. Beyond that a plain band takes their place.
 * Low draws without multisampling, where rows of openings thinner than a pixel would twinkle.
 */
const WINDOWS = { smooth: 420, low: 55 };
/** The band is as dark as concrete and openings together look from afar. */
const BAND_SHADE = 0.62;

/** The game's concrete: for anything, for the windows in the railing, or for the band that replaces them. */
type Use = 'plain' | 'windows' | 'band';
/** A bridge is downloaded when the camera comes this close to its middle, metres. */
const FETCH_DISTANCE = 5000;
/** Closer than this, a missing bridge would be noticed at once. */
const NEAR = 700;
/** The truck's mirrors show a bridge so many times further away than a sign or a guardrail. */
const IN_MIRRORS = 5;

interface Placed { model: THREE.Object3D; windows: THREE.Object3D[]; x: number; z: number; reach: number }

export class Bridges implements WorldPart {
  private readonly placed: Placed[] = [];
  private readonly sites: { x: number; z: number; arrival: LateArrival }[];
  /** True while a bridge close to the camera is still on its way. */
  waiting = false;
  private closed = false;

  constructor(private readonly ctx: WorldContext) {
    const { features, road } = ctx.section;
    this.sites = features.bridges.map((b) => {
      const { x, z } = road.at(b.origin);
      return { x, z, arrival: new LateArrival(b.name, () => this.add(b)) };
    });
  }

  private async add({ id, origin, s0, s1 }: BridgeInfo): Promise<void> {
    const { road } = this.ctx.section;
    const [model, concrete] = await Promise.all([this.ctx.models.get(`bridge-${id}`), (this.shared ??= this.makeConcrete())]);
    if (this.closed) return;
    const p = road.at(origin);
    model.position.set(p.x, road.height(origin, 0), p.z);
    model.rotation.y = Math.PI - p.heading;
    const windows: THREE.Object3D[] = [];
    const band = model.getObjectByName('railing_distant');
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshStandardMaterial;
      const use = o === band ? 'band' : band && o instanceof THREE.InstancedMesh ? 'windows' : 'plain';
      if (m.name === 'concrete' && !m.map) o.material = concrete[use]; // your own models keep their own materials
      o.castShadow = !!this.ctx.graphics.shadows && o !== band;
      o.receiveShadow = true;
      if (o instanceof THREE.InstancedMesh) {
        o.computeBoundingSphere();
        windows.push(o);
      } else {
        const { geometry } = o as THREE.Mesh;
        geometry.computeBoundingBox();
        cullByBox(o, geometry.boundingBox!, IN_MIRRORS);
      }
    });
    model.updateMatrixWorld(true);
    standStill(model);
    await shadersFor(model, this.ctx);
    if (this.closed) return free(model);
    this.ctx.root.add(model);
    // the origin is the middle of the main arch, not of the bridge
    this.placed.push({ model, windows, x: p.x, z: p.z, reach: Math.max(origin - s0, s1 - origin) + 5 });
  }

  private get windowReach(): number {
    return this.ctx.graphics.msaa ? WINDOWS.smooth : WINDOWS.low;
  }

  private shared: Promise<Record<Use, THREE.MeshStandardMaterial>> | null = null;
  private async makeConcrete(): Promise<Record<Use, THREE.MeshStandardMaterial>> {
    const make = await this.ctx.textures.load('concrete_c.webp', true).then((colour) => (use: Use) => this.concrete(colour, use), (e: unknown) => {
      console.error('The bridges stay plain:', e);
      return (use: Use) => new THREE.MeshStandardMaterial({ color: 0xaaa292, roughness: 0.92, visible: use !== 'band' });
    });
    return { plain: make('plain'), windows: make('windows'), band: make('band') };
  }

  /** Weathered concrete, projected in metres along the model's own axes, so models need no texture maps. */
  private concrete(colour: THREE.Texture, use: Use): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
    const reach = this.windowReach.toFixed(1);
    m.name = `bridge concrete, ${use}`;
    m.customProgramCacheKey = () => `bridge-concrete-${use}-${reach}`;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uConcrete = { value: colour };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vFacing; varying float vAway;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
            vAt = transformed; vFacing = objectNormal;
            #ifdef USE_INSTANCING
              vAt = (instanceMatrix * vec4(transformed, 1.0)).xyz; vFacing = mat3(instanceMatrix) * objectNormal;
              ${use === 'windows' ? `transformed *= step(distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz, cameraPosition), ${reach});` : ''}
            #endif
            vAway = distance((modelMatrix * vec4(vAt, 1.0)).xyz, cameraPosition);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uConcrete; varying vec3 vAt; varying vec3 vFacing; varying float vAway;')
        .replace('#include <map_fragment>', /* glsl */ `
            ${use === 'band' ? `if (vAway < ${reach}) discard;` : ''}
            vec3 facing = abs(normalize(vFacing));
            facing = pow(facing, vec3(6.0)); facing /= facing.x + facing.y + facing.z;
            vec3 near = texture2D(uConcrete, vAt.zy / 2.16).rgb * facing.x + texture2D(uConcrete, vAt.xz / 2.16).rgb * facing.y + texture2D(uConcrete, vAt.xy / 2.16).rgb * facing.z;
            vec3 far = texture2D(uConcrete, vAt.zy / 17.3).rgb * facing.x + texture2D(uConcrete, vAt.xz / 17.3).rgb * facing.y + texture2D(uConcrete, vAt.xy / 17.3).rgb * facing.z;
            // the scan is dark olive; bring it to the pale cream-grey of the real bridges
            vec3 stone = near * far * vec3(6.6, 7.9, 13.4);
            // rain streaks down the walls
            float streak = texture2D(uConcrete, vec2((vAt.x + vAt.z) * 0.31, vAt.y * 0.012)).g;
            stone *= mix(1.0, mix(0.7, 1.04, smoothstep(0.17, 0.27, streak)), 1.0 - facing.y);
            diffuseColor.rgb = stone${use === 'band' ? ` * ${BAND_SHADE}` : ''};`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;');
    };
    return m;
  }

  update(view: ViewInfo): void {
    this.waiting = false;
    for (const { x, z, arrival } of this.sites) {
      const away = Math.hypot(view.x - x, view.z - z);
      if (away < FETCH_DISTANCE) arrival.ask();
      if (away < NEAR && arrival.loading) this.waiting = true;
    }
    for (const p of this.placed) {
      const near = Math.hypot(view.x - p.x, view.z - p.z) - p.reach < this.windowReach;
      for (const w of p.windows) w.visible = near;
    }
  }

  dispose(): void {
    this.closed = true;
    for (const { model } of this.placed) {
      this.ctx.root.remove(model);
      free(model);
    }
    void this.shared?.then((all) => Object.values(all).forEach((m) => m.dispose()));
  }
}

function free(model: THREE.Object3D): void {
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    (o.geometry as THREE.BufferGeometry).dispose();
    (o.material as THREE.Material).dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

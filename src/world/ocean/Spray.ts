/**
 * Water that waves throw up at rocks and cliffs. The coast knows some two thousand places for it (sprayPlaces.ts). This keeps the nearest of them ready, and
 * the shader does the rest (spray.glsl.ts).
 */
import * as THREE from 'three';
import { hazeUniforms } from '../atmosphere/haze';
import { shadeUniforms } from '../atmosphere/ShadeMap';
import type { ViewInfo, WorldContext } from '../context';
import { PIECES, sprayFragmentShader, sprayVertexShader } from './spray.glsl';
import { PLACE_NUMBERS } from './sprayPlaces';

/** Nothing is thrown up farther away than this, metres. */
const FAR = 900;
/** The nearest places are looked for again when the camera has gone so many metres, or after so many seconds: more of the land may have arrived. */
const LOOK_AGAIN = { metres: 12, seconds: 2 };
/** What stands less than this above the sea, so many metres behind the water line, is a beach or awash, metres. */
const ROCK = { behind: 5, height: 1.4 };
/** Right after the sea. */
const AFTER_SEA = -950;

export class Spray {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly hit: THREE.InstancedBufferAttribute;
  private readonly reach = { value: 0 };
  /** Metres per second to the east and to the south. */
  readonly wind = { value: new THREE.Vector2() };
  /** Where and when that was done. */
  private readonly at = new THREE.Vector3(Infinity, 0, 0);

  /** `most` places at once. `uniforms` are those that SURF_GLSL and the foam read. */
  constructor(private readonly ctx: WorldContext, private readonly most: number, uniforms: Record<string, THREE.IUniform>, private readonly places: () => Float32Array) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    // one entry for all pieces of a place
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4, false, PIECES);
    this.hit = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2, false, PIECES);
    for (const a of [this.place, this.hit]) a.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aPlace', this.place);
    geometry.setAttribute('aHit', this.hit);
    geometry.instanceCount = 0;
    const { atmosphere } = ctx;
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      name: 'SeaSpray', vertexShader: sprayVertexShader, fragmentShader: sprayFragmentShader, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
      uniforms: {
        ...hazeUniforms, ...shadeUniforms, ...uniforms, sunlight: { value: atmosphere.sunlight }, skylight: { value: atmosphere.skylight }, sunAt: { value: atmosphere.sunDirection },
        wind: this.wind, reach: this.reach,
      },
    }));
    this.mesh.name = 'spray of the sea';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = AFTER_SEA;
    ctx.root.add(this.mesh);
  }

  update({ x, z, time }: ViewInfo): void {
    const { wind } = this.ctx.conditions.now;
    this.wind.value.set(wind[0], wind[1]);
    if (Math.hypot(x - this.at.x, z - this.at.y) < LOOK_AGAIN.metres && time - this.at.z < LOOK_AGAIN.seconds) return;
    const all = this.places();
    if (!all.length) return;
    this.at.set(x, z, time);
    const near: { k: number; far: number }[] = [];
    for (let k = 0; k < all.length; k += PLACE_NUMBERS) {
      const far = Math.hypot(all[k]! - x, all[k + 1]! - z);
      if (far < FAR) near.push({ k, far });
    }
    near.sort((a, b) => a.far - b.far);
    let count = 0;
    let reach = FAR;
    for (const { k, far } of near) {
      const [px, pz, ox, oz, force] = all.subarray(k, k + PLACE_NUMBERS) as unknown as [number, number, number, number, number];
      if ((this.ctx.ground.terrain(px - ox * ROCK.behind, pz - oz * ROCK.behind)?.height ?? 0) < ROCK.height) continue;
      if (count === this.most) {
        reach = far; // those just inside of it are fading already, so that none comes or goes at once
        break;
      }
      this.place.setXYZW(count, px, pz, ox, oz);
      this.hit.setXY(count++, force, (k / PLACE_NUMBERS % 97) / 97);
    }
    this.reach.value = reach;
    this.place.needsUpdate = this.hit.needsUpdate = true;
    this.mesh.geometry.instanceCount = count * PIECES;
  }

  dispose(): void {
    this.ctx.root.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * The mist that the tyres of a vehicle raise on a wet road. How much there is of it says sprayRules.ts, and what it looks like sprayShader.ts. As with dust,
 * there is only room for so many puffs, and if all tyres together ask for more, there are fewer and denser ones.
 */
import * as THREE from 'three';
import { gust } from '../conditions/gusts';
import { clamp, lerp, random } from '../core/math';
import type { TyreContact, Vehicle } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { showBodies } from './dustShader';
import { RecordRing } from './RecordRing';
import { BEHIND, MIST, mist, type Mist } from './sprayRules';
import { makeSprayMaterial } from './sprayShader';

const [BIRTH, PUSH, LOOK, KIND, STRIDE] = [0, 4, 8, 12, 16];
const LEAST = 0.03;
/** One puff never hides more than this share of what is behind it. */
const DENSEST = 0.42;
/** Mist is carried by this share of the wind: near the ground there is less of it. */
const CARRIED = 0.6;
/** The beginning of the mist: so far behind the middle of the tyre, metres, and so high above the road. */
const FROM = { behind: 0.35, up: 0.12 };
const WARM_UP = 3;

interface Wheel { touched: boolean; x: number; z: number; owed: number }

export class Spray {
  readonly ring: RecordRing;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly wheels: Wheel[] = [];
  private readonly any = random(9);
  private readonly unshift: () => void;
  private time = 0;
  private clearAt = 0;
  private warm = WARM_UP;
  /** The count of the jumps of the weather that this knows of. */
  private jumps = -1;

  constructor(private readonly ctx: WorldContext) {
    this.ring = new RecordRing(ctx.graphics.wheelSpray, STRIDE);
    const g = new THREE.InstancedBufferGeometry();
    const corner = (_: unknown, k: number) => [0.52 * Math.cos((k * Math.PI) / 4), 0.52 * Math.sin((k * Math.PI) / 4), 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, ...Array.from({ length: 8 }, corner).flat()], 3));
    g.setIndex(Array.from({ length: 8 }, (_, k) => [0, 1 + k, 1 + ((k + 1) % 8)]).flat());
    for (const [name, at] of [['aBirth', BIRTH], ['aPush', PUSH], ['aLook', LOOK], ['aKind', KIND]] as const) g.setAttribute(name, this.ring.attribute(at));
    this.ring.put(BIRTH, 0, 0, 0, -1);
    this.ring.put(PUSH, 0, 0, 0, 0.5);
    g.instanceCount = 1;
    this.mesh = new THREE.Mesh(g, makeSprayMaterial(ctx));
    this.mesh.name = 'spray';
    this.mesh.frustumCulled = false; // it is always around the vehicle
    this.mesh.renderOrder = 11; // after dust and splashes, before rain
    ctx.scene.add(this.mesh);
    this.unshift = ctx.origin.events.on('shift', ({ dx, dz }) => this.ring.shift(dx, dz, [BIRTH]));
  }

  /** Once per frame. `dt` is the time that has passed for the vehicle. */
  update(vehicle: Vehicle, dt: number): void {
    const { tyres } = vehicle;
    const { jumps } = this.ctx.conditions;
    if (jumps !== this.jumps) this.clearAt = this.time; // all of a sudden it is another weather, and has been for long
    this.jumps = jumps;
    if (this.time < this.clearAt) this.time += dt;
    let alive = 0;
    const asked = tyres.map((t, i) => {
      this.wheels[i] ??= { touched: false, x: 0, z: 0, owed: this.any() };
      const kind = MIST[t.dual ? 'truck' : 'car'];
      const amount = mist(t) * (i > 1 ? BEHIND : 1);
      const puffs = amount > LEAST ? kind.perMetre * t.speed : 0;
      alive += puffs * kind.seconds[1];
      return { kind, amount, puffs };
    });
    if (alive > 0) {
      const share = Math.min(1, this.ring.capacity / alive);
      forward.set(0, 0, 1).applyQuaternion(vehicle.object.quaternion);
      asked.forEach(({ kind, amount, puffs }, i) => {
        const [w, t] = [this.wheels[i]!, tyres[i]!];
        w.owed += puffs * share * dt;
        for (; w.owed >= 1; w.owed--) this.puff(w, t, i, kind, amount / Math.sqrt(share));
        Object.assign(w, { touched: t.touching, x: t.x, z: t.z });
      });
      this.ring.send();
      this.mesh.geometry.instanceCount = this.ring.count;
      this.mesh.visible = this.ring.count > 0;
    } else if (this.time >= this.clearAt && this.mesh.visible && !this.warm) {
      this.ring.clear();
      this.time = this.clearAt = 0;
      this.mesh.visible = false;
    }
    if (this.warm > 0 && --this.warm === 0 && !this.ring.made) this.mesh.visible = false;
    if (!this.mesh.visible) return;
    const { uniforms } = this.mesh.material;
    uniforms.time!.value = this.time;
    const [east, south] = this.ctx.conditions.now.wind;
    (uniforms.wind!.value as THREE.Vector2).set(east, south).multiplyScalar(CARRIED * gust(this.time));
    showBodies(this.mesh.material, vehicle.bodies);
  }

  /** The vehicle has been put somewhere else. */
  jump(): void {
    for (const w of this.wheels) w.touched = false;
  }

  /** Room for one more, or null while all of them still hang in the air. */
  private room(): number | null {
    const { ring, time } = this;
    const o = ring.at(ring.made);
    if (ring.made >= ring.capacity && ring.data[o + BIRTH + 3]! + ring.data[o + PUSH + 3]! > time) return null;
    ring.changed(ring.add());
    return o;
  }

  /** The way that a tyre has gone since the last frame, one metre long, and how far that was. */
  private way(w: Wheel, t: TyreContact): number {
    const [x, z] = [t.x - w.x, t.z - w.z];
    const far = Math.hypot(x, z);
    if (w.touched && far > 1e-3 && far < 5) {
      way.set(x / far, 0, z / far);
      return far;
    }
    way.copy(forward);
    return 0;
  }

  private puff(w: Wheel, t: TyreContact, i: number, kind: Mist, amount: number): void {
    const { any, ring, time, ctx: { origin } } = this;
    const o = this.room();
    if (o === null) return;
    const far = this.way(w, t);
    const back = any() * far + FROM.behind + 0.3 * any();
    const outside = i % 2 ? 1 : -1; // the left wheels come first; to the right of the way is +
    const [rightX, rightZ] = [-way.z, way.x];
    const beside = (any() - 0.5) * (t.width + (t.dual ?? 0)) + (t.dual ? outside * 0.25 * any() : 0);
    const [x, z] = [origin.toLocalX(t.x) - way.x * back + rightX * beside, origin.toLocalZ(t.z) - way.z * back + rightZ * beside];
    ring.put(o + BIRTH, x, t.y + FROM.up + 0.25 * any() * kind.width[0], z, time);
    const fast = t.speed / 24.6;
    const ahead = kind.dragged * t.speed * (0.7 + 0.6 * any());
    const aside = (any() - 0.5) * 1.6 * fast + outside * (t.dual ? 1.5 : 0.35) * fast * any();
    const seconds = lerp(kind.seconds[0], kind.seconds[1], any() ** 1.4) * clamp(0.5 + 0.5 * fast, 0.5, 1.15);
    ring.put(o + PUSH, way.x * ahead + rightX * aside, 0.4 * any(), way.z * ahead + rightZ * aside, seconds);
    const size = clamp(0.55 + 0.45 * fast * amount ** 0.25, 0.5, 1.5) * (0.75 + 0.5 * any());
    ring.put(o + LOOK, kind.width[0] * (0.8 + 0.4 * any()), kind.width[1] * size, Math.min(DENSEST, kind.opacity * amount ** 0.75 * (0.7 + 0.6 * any())), any());
    ring.put(o + KIND, t.y, lerp(kind.rises[0], kind.rises[1], any()) * fast * fast ** 0.5, Math.floor(any() * 4), 0);
    this.clearAt = Math.max(this.clearAt, time + seconds);
  }

  dispose(): void {
    this.unshift();
    this.ctx.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material.uniforms.puffs!.value as THREE.Texture).dispose();
    this.mesh.material.dispose();
  }
}

const forward = new THREE.Vector3();
const way = new THREE.Vector3();

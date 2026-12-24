/**
 * Dust from loose ground, and smoke from tyres that slide hard on asphalt.
 *
 * Every tyre asks for a number of puffs per second and says how dense they should be. There is only room for so many
 * puffs. When the tyres together ask for more, each gets its share, and the puffs are bigger and denser instead.
 */
import * as THREE from 'three';
import { clamp, lerp, random } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { TyreContact, Vehicle } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { makeDustMaterial, MOST_BODIES } from './dustShader';
import { RecordRing } from './RecordRing';
import { cloudColour, dustAmount, isLoose, smokeAmount } from './tyreRules';

interface Kind {
  /** Width of a puff at first and at last, metres. */
  width: readonly [number, number];
  /** How long it hangs in the air. */
  seconds: readonly [number, number];
  opacity: number;
  /** Share of the tyre's speed with which it is dragged along at first. */
  dragged: number;
  /** Speed at which it keeps rising, m/s. */
  rises: number;
}
const DUST: Kind = { width: [0.75, 3.2], seconds: [1.8, 3.4], opacity: 0.4, dragged: 0.45, rises: 0.12 };
const SMOKE: Kind = { width: [0.4, 1.9], seconds: [1.0, 1.9], opacity: 0.11, dragged: 0.35, rises: 0.35 };
/** No puff lasts longer than this. A ring of puffs is filled no faster than it empties. */
const LONGEST = Math.max(DUST.seconds[1], SMOKE.seconds[1]);

/** Puffs a tyre asks for per metre of way, and the least amount of dust that is worth one. */
const PER_METRE = 2.2;
const LEAST = 0.03;
/** One puff never hides more than this share of what is behind it. */
const DENSEST = 0.5;
/** Seconds of hard sliding after which a tyre smokes, and how much faster it cools down again. */
const HEATS_IN = 0.5;
const COOLS = 1.5;
/** Sideways push away from the vehicle for every m/s that a tyre slides, and the most of it, m/s. */
const BILLOWS = { perSlide: 0.22, most: 1.8 };

/** For so many frames after the scenery has been built, a puff that is over already is drawn, so that the first real one does not make the picture stutter. */
const WARM_UP = 3;

/** Where the parts of a puff start; dustShader.ts says what is in them. */
const [BIRTH, PUSH, LOOK, COLOUR, GROUND, STRIDE] = [0, 4, 8, 12, 16, 20];

/** What is remembered of a tyre from one frame to the next. */
interface Wheel {
  /** Where it was on the map, if it touched the ground. */
  touched: boolean;
  x: number; z: number;
  /** Part of a puff that it is still owed. */
  owed: number;
  /** 0 = cold, 1 = smoking. */
  heat: number;
  /** What it asks for now: how dense, and how many per second. */
  amount: number;
  rate: number;
}

export class Dust {
  readonly ring: RecordRing;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly wheels: Wheel[] = [];
  private readonly any = random(5);
  private readonly origin: FloatingOrigin;
  private readonly unshift: () => void;
  /** Seconds since the air was last clear, and when it will be clear again. */
  private time = 0;
  private clearAt = 0;
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext) {
    this.origin = ctx.origin;
    this.ring = new RecordRing(ctx.graphics.dust, STRIDE);
    const g = new THREE.InstancedBufferGeometry();
    // eight corners instead of four leave out most of the empty rim of the picture
    const corner = (_: unknown, k: number) => [0.52 * Math.cos((k * Math.PI) / 4), 0.52 * Math.sin((k * Math.PI) / 4), 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, ...Array.from({ length: 8 }, corner).flat()], 3));
    g.setIndex(Array.from({ length: 8 }, (_, k) => [0, 1 + k, 1 + ((k + 1) % 8)]).flat());
    g.setAttribute('aBirth', this.ring.attribute(BIRTH));
    g.setAttribute('aPush', this.ring.attribute(PUSH));
    g.setAttribute('aLook', this.ring.attribute(LOOK));
    g.setAttribute('aColour', this.ring.attribute(COLOUR));
    g.setAttribute('aGround', this.ring.attribute(GROUND));
    this.ring.put(BIRTH, 0, 0, 0, -1);
    this.ring.put(PUSH, 0, 0, 0, 0.5);
    g.instanceCount = 1;
    this.mesh = new THREE.Mesh(g, makeDustMaterial(ctx));
    this.mesh.name = 'dust';
    this.mesh.frustumCulled = false; // it is always around the vehicle
    this.mesh.renderOrder = 10; // after glass
    ctx.scene.add(this.mesh);
    this.unshift = this.origin.events.on('shift', ({ dx, dz }) => this.ring.shift(dx, dz, [BIRTH]));
  }

  /** Once per frame. `dt` is the time that has passed for the vehicle. */
  update(vehicle: Vehicle, dt: number): void {
    const { tyres } = vehicle;
    if (this.time < this.clearAt) this.time += dt;
    let asked = 0;
    for (let i = 0; i < tyres.length; i++) {
      const w = (this.wheels[i] ??= { touched: false, x: 0, z: 0, owed: this.any(), heat: 0, amount: 0, rate: 0 });
      asked += this.ask(w, tyres[i]!, dt);
    }
    if (asked > 0) {
      const room = this.ring.capacity / LONGEST;
      this.give(vehicle, Math.min(1, room / asked), dt);
    } else if (this.time >= this.clearAt && this.mesh.visible && !this.warm) {
      this.ring.clear();
      this.time = this.clearAt = 0; // a small number stays precise on the graphics card
      this.mesh.visible = false;
    }
    if (this.warm > 0 && --this.warm === 0 && !this.ring.made) this.mesh.visible = false;
    if (this.mesh.visible) this.show(vehicle);
  }

  /** The vehicle has been put somewhere else. What hangs in the air stays where it is. */
  jump(): void {
    for (const w of this.wheels) {
      w.touched = false;
      w.heat = 0;
    }
  }

  private ask(w: Wheel, t: TyreContact, dt: number): number {
    const smoke = smokeAmount(t);
    w.heat = clamp(w.heat + (smoke > 0 ? dt : -COOLS * dt) / HEATS_IN, 0, 1);
    w.amount = isLoose(t.surface) ? dustAmount(t) : smoke * w.heat ** 2;
    w.rate = w.amount > LEAST ? PER_METRE * Math.max(t.speed, 0.5 * t.slide) : 0;
    return w.rate;
  }

  /** Makes the new puffs of this frame. Each tyre gets `share` of what it asked for. */
  private give(vehicle: Vehicle, share: number, dt: number): void {
    const { tyres, object } = vehicle;
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    for (let i = 0; i < tyres.length; i++) {
      const w = this.wheels[i]!;
      const t = tyres[i]!;
      if (w.rate > 0) {
        const east = this.origin.toLocalX(t.x) - object.position.x;
        const south = this.origin.toLocalZ(t.z) - object.position.z;
        const outwards = south * forward.x > east * forward.z ? 1 : -1; // right of the vehicle is (-forward.z, forward.x)
        w.owed += w.rate * share * dt;
        for (; w.owed >= 1; w.owed--) this.puff(w, t, outwards, w.amount / Math.sqrt(share));
      }
      w.touched = t.touching;
      w.x = t.x;
      w.z = t.z;
    }
    this.ring.send();
    this.mesh.geometry.instanceCount = this.ring.count;
    this.mesh.visible = this.ring.count > 0;
  }

  /** `outwards` is 1 for a tyre on the right of the vehicle, -1 on the left. */
  private puff(w: Wheel, t: TyreContact, outwards: 1 | -1, amount: number): void {
    const { any, origin, ring, time } = this;
    const o = ring.at(ring.made); // here the oldest puff has to make way, unless it still hangs in the air
    if (ring.made >= ring.capacity && ring.data[o + BIRTH + 3]! + ring.data[o + PUSH + 3]! > time) return;
    ring.changed(ring.add());
    const kind = isLoose(t.surface) ? DUST : SMOKE;

    // the way the tyre moves over the ground, or if it stands still or has only just landed, the way the vehicle points
    let x = t.x - w.x;
    let z = t.z - w.z;
    let far = Math.hypot(x, z);
    if (w.touched && far > 1e-3 && far < 5) {
      x /= far;
      z /= far;
    } else {
      x = forward.x;
      z = forward.z;
      far = 0;
    }
    // it comes up somewhere on the way since the last frame, a little behind the tyre
    const back = any() * far + 0.15 + 0.3 * any();
    const height = 0.05 + 0.15 * any();
    const east = origin.toLocalX(t.x) - x * back + (any() - 0.5) * t.width;
    const south = origin.toLocalZ(t.z) - z * back + (any() - 0.5) * t.width;
    ring.put(o + BIRTH, east, t.y + height, south, time);
    ring.put(o + GROUND, -t.nx / t.ny, -t.nz / t.ny, height, kind.rises);

    // a rolling tyre drags it along, a spinning one throws it back, and a sliding one makes it billow out at the side
    const spinning = Math.max(0, t.slide - 1.2 * t.speed);
    const ahead = kind.dragged * t.speed * (0.6 + 0.8 * any()) - 0.35 * spinning;
    const lively = 0.4 + 0.045 * Math.max(t.speed, t.slide);
    const aside = 1.6 * lively * (any() - 0.5);
    const billow = outwards * any() * Math.min(BILLOWS.most, BILLOWS.perSlide * t.slide);
    const seconds = lerp(kind.seconds[0], kind.seconds[1], clamp(0.35 * amount + 0.5 * any(), 0, 1));
    const pushEast = x * ahead - z * aside - forward.z * billow;
    const pushSouth = z * ahead + x * aside + forward.x * billow;
    ring.put(o + PUSH, pushEast, lively * (0.6 + 1.2 * any()), pushSouth, seconds);

    const size = clamp(amount ** 0.3, 0.5, 1.5) * (0.75 + 0.5 * any());
    const opacity = Math.min(DENSEST, kind.opacity * amount ** 0.6 * (0.7 + 0.6 * any()));
    ring.put(o + LOOK, kind.width[0] * size, kind.width[1] * size, opacity, any() * 2 * Math.PI);
    const [red, green, blue] = cloudColour(t.surface);
    ring.put(o + COLOUR, red!, green!, blue!, Math.floor(any() * 4));
    this.clearAt = Math.max(this.clearAt, time + seconds);
  }

  /** Tells the shader the time, and where the bodywork is. */
  private show(vehicle: Vehicle): void {
    const { time, intoBody, body } = this.mesh.material.uniforms as {
      time: { value: number }; intoBody: { value: THREE.Matrix4[] }; body: { value: THREE.Vector4[] };
    };
    time.value = this.time;
    for (let k = 0; k < MOST_BODIES; k++) {
      const b = vehicle.bodies[k];
      if (b) {
        intoBody.value[k]!.compose(b.object.position, b.object.quaternion, UNSCALED).invert();
        body.value[k]!.set(b.width / 2, b.length / 2, b.middle.x, b.middle.z);
      } else body.value[k]!.set(0, 0, 0, 0);
    }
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
const UNSCALED = new THREE.Vector3(1, 1, 1);

/**
 * Dust from loose ground, smoke from tyres that slide hard on asphalt, and smoke from overheated brakes.
 *
 * Every tyre and every brake asks for a number of puffs per second and says how dense they should be. There is only room for
 * so many puffs. When all of them together ask for more, each gets its share, and the puffs are bigger and denser instead.
 */
import * as THREE from 'three';
import { clamp, lerp, random } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import type { TyreContact, Vehicle } from '../vehicles/Vehicle';
import type { WorldContext } from '../world/context';
import { makeDustMaterial, showBodies } from './dustShader';
import { RecordRing } from './RecordRing';
import { BRAKE_COLOUR, brakeSmoke, cloudColour, dustAmount, isLoose, smokeAmount } from './tyreRules';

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
const BRAKE: Kind = { width: [0.35, 2.4], seconds: [2.2, 3.4], opacity: 0.17, dragged: 0.5, rises: 0.4 };
/** No puff lasts longer than this. A ring of puffs is filled no faster than it empties. */
const LONGEST = Math.max(DUST.seconds[1], SMOKE.seconds[1], BRAKE.seconds[1]);

/** Puffs a tyre asks for per metre of way, and the least amount of dust that is worth one. */
const PER_METRE = 2.2;
const LEAST = 0.03;
/** Puffs a smoking brake asks for per second when the truck stands, and how many more for every m/s. The first wisps come at a third of that. */
const FROM_BRAKE = { still: 5, moving: 0.45 };
/** The tall back of a truck sucks up what its wheels have stirred: dust behind pairs of tyres is thrown up and keeps rising so much faster. */
const WAKE = 1.8;
/** Smoke of a brake comes out at the middle of the wheel, this far above the ground and outside of the tyre, metres. */
const HUB = { up: 0.5, out: 0.08 };
/** The wind of a moving truck spreads that smoke: its puffs are this much bigger for every m/s. */
const SPREADS = 0.04;
/** One puff never hides more than this share of what is behind it. */
const DENSEST = 0.5;
/** Seconds of hard sliding after which a tyre smokes, and how much faster it cools down again. */
const HEATS_IN = 0.5;
const COOLS = 1.5;
/** Sideways push away from the vehicle for every m/s that a tyre slides, and the most of it; and out of a hot brake, m/s. */
const BILLOWS = { perSlide: 0.22, most: 1.8, brake: 0.7 };

/** For so many frames after the scenery has been built, a puff that is over already is drawn, so that the first real one does not make the picture stutter. */
const WARM_UP = 3;

/** Where the parts of a puff start; dustShader.ts says what is in them. */
const [BIRTH, PUSH, LOOK, COLOUR, GROUND, STRIDE] = [0, 4, 8, 12, 16, 20];

/** Something that puffs come from. */
interface Source {
  /** Part of a puff that it is still owed. */
  owed: number;
  /** What it asks for now: how dense, and how many per second. */
  amount: number;
  rate: number;
}

/** What is remembered of a tyre from one frame to the next. */
interface Wheel {
  /** Where it was on the map, if it touched the ground. */
  touched: boolean;
  x: number; z: number;
  /** Of the rubber: 0 = cold, 1 = smoking. */
  heat: number;
  tread: Source;
  brake: Source;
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
      const w = (this.wheels[i] ??= {
        touched: false, x: 0, z: 0, heat: 0, tread: { owed: this.any(), amount: 0, rate: 0 }, brake: { owed: (i * 0.37) % 1, amount: 0, rate: 0 },
      });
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
    const { tread, brake } = w;
    const smoke = smokeAmount(t);
    w.heat = clamp(w.heat + (smoke > 0 ? dt : -COOLS * dt) / HEATS_IN, 0, 1);
    tread.amount = isLoose(t.surface) ? dustAmount(t) : smoke * w.heat ** 2;
    tread.rate = tread.amount > LEAST ? PER_METRE * Math.max(t.speed, 0.5 * t.slide) : 0;
    brake.amount = brakeSmoke(t);
    brake.rate = brake.amount > LEAST ? (FROM_BRAKE.still + FROM_BRAKE.moving * t.speed) * lerp(1 / 3, 1, brake.amount) : 0;
    return tread.rate + brake.rate;
  }

  /** Makes the new puffs of this frame. Each source gets `share` of what it asked for. */
  private give(vehicle: Vehicle, share: number, dt: number): void {
    const { tyres, object } = vehicle;
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    for (let i = 0; i < tyres.length; i++) {
      const w = this.wheels[i]!;
      const t = tyres[i]!;
      const kind = isLoose(t.surface) ? DUST : SMOKE;
      if (w.tread.rate + w.brake.rate > 0) this.pointOut(vehicle, i);
      for (const [from, what] of [[w.tread, kind], [w.brake, BRAKE]] as const) {
        if (from.rate <= 0) continue;
        from.owed += from.rate * share * dt;
        for (; from.owed >= 1; from.owed--) this.puff(w, t, what, from.amount / Math.sqrt(share));
      }
      w.touched = t.touching;
      w.x = t.x;
      w.z = t.z;
    }
    this.ring.send();
    this.mesh.geometry.instanceCount = this.ring.count;
    this.mesh.visible = this.ring.count > 0;
  }

  /** Sets `out` to the way that leads from a tyre straight out from under the vehicle. */
  private pointOut({ tyres, object }: Vehicle, i: number): void {
    const t = tyres[i]!;
    const twin = tyres[i ^ 1]; // at the other end of the same axle
    if (t.left && twin) { // a trailer need not point the same way as its tractor
      out.set(t.left.x, 0, t.left.z);
      if ((t.x - twin.x) * out.x + (t.z - twin.z) * out.z < 0) out.negate();
      return;
    }
    out.set(-forward.z, 0, forward.x); // to the right
    if ((this.origin.toLocalX(t.x) - object.position.x) * out.x + (this.origin.toLocalZ(t.z) - object.position.z) * out.z <= 0) out.negate();
  }

  private puff(w: Wheel, t: TyreContact, kind: Kind, amount: number): void {
    const { any, origin, ring, time } = this;
    const o = ring.at(ring.made); // here the oldest puff has to make way, unless it still hangs in the air
    if (ring.made >= ring.capacity && ring.data[o + BIRTH + 3]! + ring.data[o + PUSH + 3]! > time) return;
    ring.changed(ring.add());
    const brake = kind === BRAKE;
    const wake = kind === DUST && t.dual ? WAKE : 1;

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
    const height = (brake ? HUB.up : 0.05) + 0.15 * any();
    // from a pair of tyres it comes up behind either of them, and out of a wheel on its outer side
    const pair = t.dual ? t.dual / 2 : 0;
    const beside = brake ? pair + t.width / 2 + HUB.out : pair && (any() < 0.5 ? pair : -pair);
    const east = origin.toLocalX(t.x) - x * back + (any() - 0.5) * t.width + out.x * beside;
    const south = origin.toLocalZ(t.z) - z * back + (any() - 0.5) * t.width + out.z * beside;
    ring.put(o + BIRTH, east, t.y + height, south, time);
    ring.put(o + GROUND, -t.nx / t.ny, -t.nz / t.ny, height, kind.rises * wake);

    // a rolling tyre drags it along, a spinning one throws it back, and a sliding one makes it billow out at the side
    const spinning = brake ? 0 : Math.max(0, t.slide - 1.2 * t.speed);
    const ahead = kind.dragged * t.speed * (0.6 + 0.8 * any()) - 0.35 * spinning;
    const lively = 0.4 + 0.045 * Math.max(t.speed, brake ? 0 : t.slide);
    const aside = 1.6 * lively * (any() - 0.5);
    const billow = any() * (brake ? BILLOWS.brake : Math.min(BILLOWS.most, BILLOWS.perSlide * t.slide));
    const seconds = lerp(kind.seconds[0], kind.seconds[1], clamp(0.35 * amount + 0.5 * any(), 0, 1));
    const pushEast = x * ahead - z * aside + out.x * billow;
    const pushSouth = z * ahead + x * aside + out.z * billow;
    ring.put(o + PUSH, pushEast, lively * wake * (0.6 + 1.2 * any()), pushSouth, seconds);

    const size = clamp(amount ** 0.3, 0.5, 1.5) * (0.75 + 0.5 * any()) * (brake ? 1 + SPREADS * t.speed : 1);
    const opacity = Math.min(DENSEST, kind.opacity * amount ** 0.6 * (0.7 + 0.6 * any()));
    ring.put(o + LOOK, kind.width[0] * size, kind.width[1] * size, opacity, any() * 2 * Math.PI);
    const [red, green, blue] = brake ? BRAKE_COLOUR : cloudColour(t.surface);
    ring.put(o + COLOUR, red!, green!, blue!, Math.floor(any() * 4));
    this.clearAt = Math.max(this.clearAt, time + seconds);
  }

  /** Tells the shader the time, and where the bodywork is. */
  private show(vehicle: Vehicle): void {
    const { material } = this.mesh;
    material.uniforms.time!.value = this.time;
    showBodies(material, vehicle.bodies);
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
const out = new THREE.Vector3();

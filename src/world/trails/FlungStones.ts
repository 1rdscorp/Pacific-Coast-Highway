/**
 * Stones that a spinning tyre throws up from loose ground: they fly behind it, bounce once or twice, roll a little and lie. For the eye alone, a few lines of arithmetic for each: as solid things in the physics
 * they would cost two to four milliseconds, and no wheel would feel them anyway. They are drawn with a model and the material of the loose rocks.
 */
import * as THREE from 'three';
import type { QualityName } from '../../config/graphics';
import { PHYSICS } from '../../config/physics';
import { random } from '../../core/math';
import type { Surface } from '../../map/types';
import type { Vehicle } from '../../vehicles/Vehicle';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import type { Batch, Rocks } from '../rocks/Rocks';
import { finer } from '../rocks/rockShader';
import { COLOURS } from './trailRocks';

/** Most of them at once. */
const MOST: Record<QualityName, number> = { low: 8, medium: 20, high: 32 };
/** Half the width of the smallest and of the largest, metres; small ones are commoner by this power. */
const SIZE = { least: 0.012, most: 0.042, power: 2 };
/** How many a second one tyre throws for every m/s that it slides faster than the first number, by what it stands on. */
const SLIDES = 0.7;
const RATE: Partial<Record<Surface, number>> = { gravel: 3, dirt: 1.8, packed: 1 };
/** Of the speed at which the rubber slides they get this much backwards, at least and at most, and so much of that upwards; and so many m/s to either side. */
const THROWN = { least: 0.35, most: 0.95, up: [0.25, 0.75], aside: 0.7 } as const;
/** What a bounce leaves of the speed, upwards and along the ground. */
const BOUNCE = { up: 0.28, along: 0.55 };
/** One that is slower than this stays where it is, m/s. It lies for so many seconds, and has sunk into the ground after so many more. */
const STOPS = 0.35, LIES = 3, SINKS = 1;
/** So many turns a second for every m/s. */
const TUMBLES = 2.2;
/** Which of the models they are. */
const SHAPE = 2;
/** Level ground, where 0 and 255 are the steepest that there is (rocks/rockShader.ts). */
const LEVEL = 128;
/** The places are counted from a point near the vehicle, which moves on when that is so far away, metres. */
const AWAY = 200;

interface Stone { alive: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; rests: number; turned: number; axis: number }

export class FlungStones implements WorldPart {
  private batch: Batch | null = null;
  private readonly stones: Stone[];
  private readonly any = random(77);
  private next = 0;
  private alive = 0;
  private readonly from = { x: Infinity, z: 0 };
  private readonly forward = new THREE.Vector3();

  constructor(private readonly ctx: WorldContext, private readonly rocks: Pick<Rocks, 'handful'>, private readonly vehicle: () => Vehicle | null) {
    this.stones = Array.from({ length: MOST[ctx.graphics.name] }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, rests: 0, turned: 0, axis: 0 }));
  }

  update(view: ViewInfo): void {
    const vehicle = this.vehicle();
    // no more at once than the vehicle moves: in a longer moment their own weight would give them more speed than lying stones have, and they would hop for ever
    const dt = Math.min(view.dt, PHYSICS.world.maxFrameSeconds);
    if (dt <= 0 || !vehicle) return;
    this.throwUp(vehicle, dt);
    if (this.alive) this.move(dt);
    else if (this.batch) this.batch.mesh.visible = false;
  }

  private throwUp(vehicle: Vehicle, dt: number): void {
    const { tyres, object } = vehicle;
    for (let k = 0; k < tyres.length; k++) {
      const t = tyres[k]!;
      const rate = RATE[t.surface];
      if (!t.touching || !rate || t.slide < SLIDES || (t.water ?? 0) > 20 || this.any() > rate * (t.slide - SLIDES) * dt) continue;
      const s = this.stones[this.next]!;
      if (s.alive && !s.rests) return; // all of them are still on their way
      // a spinning tyre throws them back, and a locked one pushes them on
      this.forward.set(0, 0, 1).applyQuaternion(object.quaternion);
      const way = t.speed > 1 && Math.abs(t.slide - t.speed) < 0.1 * t.speed ? 1 : -1;
      const speed = Math.min(t.slide, 12) * (THROWN.least + (THROWN.most - THROWN.least) * this.any());
      const aside = (this.any() - 0.5) * 2 * THROWN.aside;
      this.next = (this.next + 1) % this.stones.length;
      if (!s.alive) this.alive++;
      s.alive = true;
      s.x = t.x + (this.any() - 0.5) * t.width;
      s.y = t.y + 0.04;
      s.z = t.z + (this.any() - 0.5) * t.width;
      s.vx = way * this.forward.x * speed + this.forward.z * aside;
      s.vy = speed * (THROWN.up[0] + (THROWN.up[1] - THROWN.up[0]) * this.any());
      s.vz = way * this.forward.z * speed - this.forward.x * aside;
      s.size = SIZE.least + (SIZE.most - SIZE.least) * this.any() ** SIZE.power;
      s.rests = 0;
      s.turned = this.any() * 6.28;
      s.axis = Math.floor(this.any() * AXES.length);
    }
  }

  private move(dt: number): void {
    const batch = (this.batch ??= this.rocks.handful(SHAPE, this.stones.length));
    if (!batch) return;
    const { ground } = this.ctx;
    let count = 0;
    for (const s of this.stones) {
      if (!s.alive) continue;
      if (!count && Math.hypot(s.x - this.from.x, s.z - this.from.z) > AWAY) {
        this.from.x = Math.round(s.x);
        this.from.z = Math.round(s.z);
      }
      let sunk = 0;
      if (s.rests > 0) {
        s.rests += dt;
        sunk = Math.max(0, s.rests - LIES) / SINKS;
      } else {
        s.vy -= PHYSICS.world.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const speed = Math.hypot(s.vx, s.vy, s.vz);
        s.turned += speed * TUMBLES * 6.28 * dt;
        const under = ground.height(s.x, s.z, s.y + 0.5) + 0.4 * s.size;
        if (s.y <= under) {
          s.y = under;
          s.vy = Math.abs(s.vy) * BOUNCE.up;
          s.vx *= BOUNCE.along;
          s.vz *= BOUNCE.along;
          if (Math.hypot(s.vx, s.vy, s.vz) < STOPS) s.rests = dt;
        }
      }
      if (sunk >= 1) {
        s.alive = false;
        this.alive--;
        continue;
      }
      this.put(batch, count++, s, sunk);
    }
    this.show(batch, count);
  }

  private put(b: Batch, k: number, s: Stone, sunk: number): void {
    const o = k * 4;
    b.place[o] = s.x - this.from.x;
    b.place[o + 1] = s.y - sunk * 1.5 * s.size;
    b.place[o + 2] = s.z - this.from.z;
    b.place[o + 3] = s.size;
    const sin = Math.sin(s.turned / 2), axis = AXES[s.axis]!;
    b.turn[o] = axis[0] * sin;
    b.turn[o + 1] = axis[1] * sin;
    b.turn[o + 2] = axis[2] * sin;
    b.turn[o + 3] = Math.cos(s.turned / 2);
    for (let c = 0; c < 3; c++) b.colour[o + c] = COLOURS.stone[c]!;
    b.colour[o + 3] = 0; // the ground is far below: no soil on its foot
    b.soil[o + 2] = b.soil[o + 3] = 255;
    b.lean[o] = b.lean[o + 1] = LEVEL;
    b.lean[o + 2] = finer(s.size);
  }

  private show(b: Batch, count: number): void {
    const { mesh } = b;
    b.count = count;
    mesh.geometry.instanceCount = count;
    mesh.visible = count > 0;
    mesh.position.set(this.from.x, 0, this.from.z);
    mesh.updateMatrix();
    for (const name of NUMBERS) {
      const a = mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, count * 4);
      a.needsUpdate = true;
    }
  }

  /** Its batch belongs to Rocks.ts, which takes it away. */
  dispose(): void {}
}

const NUMBERS = ['aPlace', 'aTurn', 'aColour', 'aSoil', 'aLean'] as const;
/** Ways about which they tumble. */
const AXES = [[1, 0, 0], [0, 0, 1], [0.6, 0, 0.8], [-0.8, 0, 0.6], [0.48, 0.6, 0.64], [0.64, -0.6, 0.48]] as const;

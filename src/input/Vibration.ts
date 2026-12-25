/**
 * Lets a gamepad shake with what the wheels go through: loose ground, sliding tyres, anti-lock brakes at work, and a hit. On smooth asphalt it
 * keeps still, so that it means something when it does not.
 */
import { PHYSICS } from '../config/physics';
import { clamp, smoothstep } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Controls } from './Controls';
import type { Device, Devices } from './Devices';

/** What a gamepad can do: a slow heavy motor, a fast light one, and on some of them one in the trigger on the left. 0 to 1 each. */
export interface Shake { heavy: number; light: number; trigger: number }

/** Bumps of the ground, metres: up to the first it counts as smooth, and from the second on it shakes in full. */
const ROUGH = [0.002, 0.02] as const;
/** Speeds between which rough ground begins to shake, m/s, and how much it does at most. The same for tyres that slide over the ground. */
const GROUND = { between: [0.5, 10], heavy: 0.75, light: 0.45 } as const;
const SLIDING = { between: [1, 7], heavy: 0.15, light: 0.55 } as const;
/** Anti-lock brakes: they knock against the foot. */
const KNOCK = { heavy: 0.4, light: 0.1, trigger: 0.7 };
/** Tyres can change the speed by so much, m/s^2. What goes beyond that by `least` m/s within one frame is a hit, and `hard` is one that is felt in full. */
const HIT = { tyres: 14, least: 0.15, hard: 5, softest: 0.3, seconds: 0.25 };
/** It is told what to do so often, seconds, and each time for so many milliseconds: a little longer, so that there are no gaps. */
const EVERY = 0.07;
const LASTS = 200;

/** The part of the browser's gamepad that shakes. Older browsers do not list what it can do. */
interface Motors { effects?: readonly string[]; playEffect?(type: string, how: object): Promise<unknown>; reset?(): Promise<unknown> }

export class Vibration {
  /** What is shaking now. */
  private motors: Motors | null = null;
  private wait = 0;
  private knock = false;
  /** The hit that is still felt: how hard, and for how many seconds. */
  private hit = 0;
  private ring = 0;
  /** Speed over the ground at the last frame, m/s. */
  private before: { x: number; z: number } | null = null;

  constructor(private readonly controls: Controls, private readonly devices: Devices, private readonly random = Math.random) {}

  /** Once per frame. `vehicle` is null while nobody drives, and `device` while no gamepad is in hand: then it keeps still. */
  update(dt: number, vehicle: Vehicle | null, device: Device | null): void {
    this.feelHit(dt, vehicle);
    const motors = device && (this.devices.gamepad(device) as { vibrationActuator?: Motors | null } | null)?.vibrationActuator;
    const strength = this.controls.dial('vibration');
    if (!vehicle || !motors || !strength) {
      this.stop();
      return;
    }
    if (this.motors && this.motors !== motors) this.stop();
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = EVERY;
    const { heavy, light, trigger } = this.shake(vehicle);
    if (heavy + light + trigger < 0.02) {
      this.stop();
      return;
    }
    this.motors = motors;
    const how = { startDelay: 0, duration: LASTS, strongMagnitude: clamp(heavy, 0, 1) * strength, weakMagnitude: clamp(light, 0, 1) * strength };
    if (motors.effects?.includes('trigger-rumble')) quietly(() => motors.playEffect?.('trigger-rumble', { ...how, leftTrigger: trigger * strength, rightTrigger: 0 }));
    else quietly(() => motors.playEffect?.('dual-rumble', how));
  }

  /** Keeps still, at once. */
  stop(): void {
    const { motors } = this;
    this.motors = null;
    this.wait = 0;
    if (motors) quietly(() => motors.reset?.());
  }

  /** The vehicle is put down somewhere else. Its speed changes at once then, but it has not hit anything. */
  jump(): void {
    this.before = null;
    this.ring = 0;
  }

  private feelHit(dt: number, vehicle: Vehicle | null): void {
    this.ring = Math.max(0, this.ring - dt);
    const v = vehicle?.bodies[0]!.rigid.linvel();
    if (v && this.before) {
      const beyond = Math.hypot(v.x - this.before.x, v.z - this.before.z) - HIT.tyres * dt;
      const hard = clamp(beyond / HIT.hard, HIT.softest, 1);
      if (beyond > HIT.least && (this.ring === 0 || hard > this.hit)) {
        this.hit = hard;
        this.ring = HIT.seconds;
        this.wait = 0; // it is felt at once
      }
    }
    this.before = v ? { x: v.x, z: v.z } : null;
  }

  private shake({ tyres, speed, dash }: Vehicle): Shake {
    let [rough, load, slide] = [0, 0, 0];
    for (const t of tyres) {
      load += t.touching ? t.load : 0;
      if (t.touching) rough += t.load * clamp((PHYSICS.surfaces[t.surface].bumps - ROUGH[0]) / (ROUGH[1] - ROUGH[0]), 0, 1);
      if (t.touching) slide = Math.max(slide, t.slide);
    }
    const ground = load ? (rough / load) * smoothstep(...GROUND.between, Math.abs(speed)) * (0.5 + 0.5 * this.random()) : 0; // no two stones are alike
    const sliding = smoothstep(...SLIDING.between, slide);
    this.knock = dash.lamps.abs && !this.knock;
    const knock = this.knock ? 1 : 0;
    const hit = this.ring > 0 ? this.hit : 0;
    return {
      heavy: Math.max(ground * GROUND.heavy, sliding * SLIDING.heavy, knock * KNOCK.heavy, hit),
      light: Math.max(ground * GROUND.light, sliding * SLIDING.light, knock * KNOCK.light, hit * 0.6),
      trigger: knock * KNOCK.trigger,
    };
  }
}

/** One short shake, like the roughest ground: so the player feels how strong it is while setting it. */
export function shakeOnce(pad: Gamepad | null, strength: number): void {
  const motors = (pad as { vibrationActuator?: Motors | null } | null)?.vibrationActuator;
  const how = { startDelay: 0, duration: LASTS, strongMagnitude: GROUND.heavy * strength, weakMagnitude: GROUND.light * strength };
  quietly(() => motors?.playEffect?.('dual-rumble', how));
}

/** A gamepad that cannot, or has just been pulled out, is no reason to stop the game. */
function quietly(ask: () => Promise<unknown> | undefined): void {
  try {
    ask()?.catch?.(() => {});
  } catch { /* the same */ }
}

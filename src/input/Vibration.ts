/**
 * Lets a gamepad shake with what the wheels go through: loose ground, sliding tyres, tyres that float on water, anti-lock brakes at work, and a hit. In a 4x4 also a wheel that comes down off a rock or a ledge,
 * and rims and steel that come down on rock, and scrape along it. On smooth asphalt it keeps still, so that it means something when it does not.
 */
import { PHYSICS } from '../config/physics';
import { clamp, lerp, smoothstep } from '../core/math';
import { Landings } from '../vehicles/offroad/Landings';
import type { Noise, Vehicle } from '../vehicles/Vehicle';
import type { Controls } from './Controls';
import type { Device, Devices } from './Devices';

/** What a gamepad can do: a slow heavy motor, a fast light one, and on some of them one in the trigger on the left. 0 to 1 each. */
export interface Shake { heavy: number; light: number; trigger: number }

/**
 * Bumps of the ground, metres: up to the first it counts as smooth, and from the second on it shakes in full. The motors of a gamepad hardly turn when
 * they are asked for less than about 0.15. So ground that is only just rough begins at this share of what it does in full, and is felt as well.
 */
const ROUGH = { bumps: [0.002, 0.02], least: 0.6 } as const;
/** Speeds between which rough ground begins to shake, m/s, and how much it does at most. The same for tyres that slide over the ground. */
const GROUND = { between: [0.5, 5], heavy: 0.9, light: 0.55 } as const;
const SLIDING = { between: [1, 7], heavy: 0.15, light: 0.55 } as const;
/** Water under the tyres: a soft buzz, from the first share of them that it has lifted off the road up to the second. */
const FLOATING = { between: [0.2, 0.5], light: 0.35 } as const;
/** No two stones are alike: from one moment to the next loose ground shakes less by up to this share. */
const UNEVEN = 0.3;
/** Anti-lock brakes: they knock against the foot. */
const KNOCK = { heavy: 0.4, light: 0.1, trigger: 0.7 };
/** Tyres can change the speed by so much, m/s^2. What goes beyond that by `least` m/s within one frame is a hit, and `hard` is one that is felt in full. */
const HIT = { tyres: 14, least: 0.15, hard: 5, softest: 0.3, seconds: 0.25 };
/** A rim or a skid plate that comes down on rock is felt like a hit, as hard as this at most. Steel that scrapes along buzzes: in full when it presses with so many newtons, and slides so fast, m/s. */
const ROCK: Partial<Record<Noise, number>> = { rimHit: 0.55, bellyHit: 0.8 };
const SCRAPING = { force: 6000, speed: 0.4, heavy: 0.2, light: 0.5 } as const;
/**
 * A wheel of a 4x4 that comes down off a rock or a ledge, whenever one hears that as well: as hard as this for so many newtons that it carries all at once. It is over sooner than a hit, and there is a pause of so
 * many seconds from one to the next, or a field of rocks would be one long rattle.
 */
const LANDING = { newtons: [1500, 3500], hard: [0.35, 0.6], seconds: 0.14, every: 0.45 } as const;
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
  private readonly landings = new Landings();
  private landed = 0;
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
    this.landings.forget();
  }

  private feelHit(dt: number, vehicle: Vehicle | null): void {
    this.ring = Math.max(0, this.ring - dt);
    const v = vehicle?.bodies[0]!.rigid.linvel();
    if (v && this.before) {
      const beyond = Math.hypot(v.x - this.before.x, v.z - this.before.z) - HIT.tyres * dt;
      if (beyond > HIT.least) this.strike(clamp(beyond / HIT.hard, HIT.softest, 1));
    }
    this.before = v ? { x: v.x, z: v.z } : null;
    if (vehicle?.dash.offroad) this.land(dt, vehicle);
    if (vehicle) for (const { what, strength } of vehicle.noises) if (ROCK[what]) this.strike(clamp(ROCK[what] * strength * 1.5, HIT.softest, ROCK[what]));
  }

  private land(dt: number, vehicle: Vehicle): void {
    const more = this.landings.look(vehicle, dt);
    this.landed += dt;
    if (!more || this.landed < LANDING.every) return;
    this.landed = 0;
    const [least, full] = LANDING.newtons;
    this.strike(lerp(...LANDING.hard, clamp((more - least) / (full - least), 0, 1)), LANDING.seconds);
  }

  private strike(hard: number, seconds: number = HIT.seconds): void {
    if (this.ring > 0 && hard <= this.hit) return;
    this.hit = hard;
    this.ring = seconds;
    this.wait = 0; // it is felt at once
  }

  private shake({ rolling: tyres, speed, dash, steel }: Vehicle): Shake {
    let [rough, loose, load, slide, lifted] = [0, 0, 0, 0, 0];
    for (const t of tyres) {
      if (!t.touching) continue;
      const how = roughness(PHYSICS.surfaces[t.surface].bumps);
      load += t.load;
      loose += how ? t.load : 0;
      rough += how * t.load;
      slide = Math.max(slide, t.slide);
      lifted += (t.lifted ?? 0) / tyres.length;
    }
    // two wheels on the shoulder shake less than all four, but by no means half as much
    const ground = loose ? (rough / loose) * Math.sqrt(loose / load) * smoothstep(...GROUND.between, Math.abs(speed)) * (1 - UNEVEN * this.random()) : 0;
    const sliding = smoothstep(...SLIDING.between, slide);
    const floating = smoothstep(...FLOATING.between, lifted);
    const scrapes = steel ? clamp(steel.force / SCRAPING.force, 0, 1) * clamp(steel.speed / SCRAPING.speed, 0, 1) * (1 - UNEVEN * this.random()) : 0;
    this.knock = dash.lamps.abs && !this.knock;
    const knock = this.knock ? 1 : 0;
    const hit = this.ring > 0 ? this.hit : 0;
    return {
      heavy: Math.max(ground * GROUND.heavy, sliding * SLIDING.heavy, scrapes * SCRAPING.heavy, knock * KNOCK.heavy, hit),
      light: Math.max(ground * GROUND.light, sliding * SLIDING.light, floating * FLOATING.light, scrapes * SCRAPING.light, knock * KNOCK.light, hit * 0.6),
      trigger: knock * KNOCK.trigger,
    };
  }
}

/** How much ground with such bumps shakes, compared with the roughest: 0 to 1. */
function roughness(bumps: number): number {
  const [smooth, full] = ROUGH.bumps;
  return bumps > smooth ? lerp(ROUGH.least, 1, clamp((bumps - smooth) / (full - smooth), 0, 1)) : 0;
}

/** One short shake, as strong as gravel is on average: so the player feels what the road will be like while setting it. */
export function shakeOnce(pad: Gamepad | null, strength: number): void {
  const motors = (pad as { vibrationActuator?: Motors | null } | null)?.vibrationActuator;
  const gravel = roughness(PHYSICS.surfaces.gravel.bumps) * (1 - UNEVEN / 2) * strength;
  const how = { startDelay: 0, duration: LASTS, strongMagnitude: GROUND.heavy * gravel, weakMagnitude: GROUND.light * gravel };
  quietly(() => motors?.playEffect?.('dual-rumble', how));
}

/** A gamepad that cannot, or has just been pulled out, is no reason to stop the game. */
function quietly(ask: () => Promise<unknown> | undefined): void {
  try {
    ask()?.catch?.(() => {});
  } catch { /* the same */ }
}

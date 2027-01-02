/**
 * Lets a steering wheel push back. Browsers cannot do that. The Windows program of the game can: it brings a small program of its own that talks to the motor (windows/wheel/wheel.c), and
 * lays a wire to it into the page, `window.pchDesktop`. Here the wishes of the vehicle become lines for that wire, one per frame.
 *
 * Which way a motor pushes is not the same for every wheel, and a wheel that is pushed the wrong way runs off by itself. So nothing is pushed until the game has tried it out once:
 * the button for that is on the page Wheel of the controls. What it has found is kept. When that is no longer true the small program finds it out by itself, and that is kept as soon as it is sure.
 */
import { PHYSICS } from '../config/physics';
import { clamp } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Controls } from './Controls';
import type { Device } from './Devices';

/** The wire to the Windows program. */
export interface WheelWire { tell(line: string): void; hear(listener: (news: string) => void): void }
export const desktopWire = (): WheelWire | null => (globalThis as { pchDesktop?: { wheel?: WheelWire } }).pchDesktop?.wheel ?? null;

/**
 * What is known about the motor of the wheel in hand. `no wire`: this is a browser. `none`: this wheel cannot push back, or is not there. `new`: nobody has tried yet which way it pushes.
 * `trying`: that is just being done. `ready`: it pushes back.
 */
export type Motor = 'no wire' | 'looking' | 'none' | 'new' | 'trying' | 'ready';
/** What has gone wrong the last time: it did not move, somebody held it, it was pulled out, or another program has its motor. */
export type Trouble = 'still' | 'busy' | 'gone' | 'taken' | null;
/** A game controller, as Windows itself sees it: also one that the browser part does not show yet, because nobody has pressed a button on it. `pushes`: it has a motor. */
export interface Seen { maker: string; model: string; pushes: boolean; name: string }

/** Where the wheel in hand is, -1 to 1 to the right, how far it turns to each side, radians, and at which share of that it is to stop, because the vehicle's own is at its end. */
export interface Turned { at: number; half: number; stop?: number | undefined }

/** The maker and the model of a wheel, as the browser tells them. */
const NUMBERS = /^([0-9a-f]{4})-([0-9a-f]{4})$/;
/** What Windows says when somebody else holds a motor: DIERR_OTHERAPPHASPRIO, DIERR_NOTEXCLUSIVEACQUIRED. */
const TAKEN = ['80070005', '80040205'];
/** So often it is asked in the menus what there is, seconds, as long as no wheel is held. */
const LOOKS = 3;
const { rim: RIM } = PHYSICS;

/** The motor's share for so many N m at the rim: in proportion at first, and near the end less and less, so that there is always something left to feel. */
export function shareOf(torque: number, strength: number): number {
  const asked = (Math.abs(torque) / RIM.full) * strength;
  const { soft } = RIM;
  return Math.sign(torque) * (asked <= soft ? asked : soft + (1 - soft) * Math.tanh((asked - soft) / (1 - soft)));
}

export class WheelForce {
  motor: Motor;
  trouble: Trouble = null;
  /** Its name, as Windows knows it. */
  name = '';
  /** The wheel that is held, or looked for. */
  private id: string | null = null;
  private slack = true;
  /** The program turns round by itself what it is told: what is kept has changed since it opened the wheel. */
  private turnedRound = false;
  /** It has turned the motor round, and is not sure yet whether that was right. */
  private unsure = false;
  /** What there is, and what is just being counted. */
  seen: readonly Seen[] = [];
  private counting: Seen[] = [];
  private looks = 0;
  /** A hit: N m to the right at its beginning, and how long it is still felt. */
  private hit = 0;
  private ring = 0;
  /** How long that one lasts in all. */
  private lasts: number = RIM.hit.seconds;
  private before: { x: number; z: number } | null = null;

  /** `found`: a wheel that could push back is there for the first time, and has to be tried out. */
  constructor(private readonly controls: Controls, private readonly found: () => void = () => {}, private readonly wire: WheelWire | null = desktopWire()) {
    this.motor = wire ? 'looking' : 'no wire';
    wire?.hear((news) => this.hear(news));
  }

  private get way(): 1 | -1 | undefined {
    const { motor, pushed } = this.id === null ? {} as { motor?: undefined; pushed?: undefined } : this.controls.device(this.id);
    return pushed === undefined ? undefined : motor;
  }

  /** Once per frame. `wheel` is the one that is plugged in and steers, `vehicle` what it drives: null while nobody drives with it. */
  update(dt: number, vehicle: Vehicle | null, wheel: Device | null, turned: Turned = { at: 0, half: 0 }): void {
    const { wire } = this;
    if (!wire) return;
    if (!vehicle && this.motor !== 'ready' && this.motor !== 'new' && this.motor !== 'trying' && (this.looks -= dt) <= 0) {
      this.looks = LOOKS;
      wire.tell('look');
    }
    const numbers = wheel && (NUMBERS.exec(wheel.id) ?? ['', '0000', '0000']); // no numbers: then the only one with a motor is meant
    if (numbers && wheel.id !== this.id) {
      this.id = wheel.id;
      this.motor = 'looking';
      this.turnedRound = this.unsure = false;
      this.trouble = null;
      wire.tell(`open ${numbers[1]} ${numbers[2]} ${this.controls.device(wheel.id).pushed ?? 0}`);
    }
    const strength = this.controls.dial('wheelForce');
    this.feelHit(dt, vehicle);
    const [torques, shakes] = [vehicle?.rim.torques.splice(0) ?? [], vehicle?.rim.shakes.splice(0) ?? []];
    if (!vehicle || !wheel || wheel.id !== this.id || this.motor !== 'ready' || !strength) {
      if (!this.slack) wire.tell('slack');
      this.slack = true;
      return;
    }
    if (!torques.length && !this.slack) torques.push(0); // it stands so still that the physics engine sleeps, or no tick fell into this frame
    if (!torques.length) return;
    this.slack = false;
    const { friction, damper, stiffness } = vehicle.rim;
    const blow = this.ring > 0 ? (this.hit * this.ring) / this.lasts : 0;
    const say = (v: number) => Number(v.toFixed(4)).toString();
    const [road, stiff] = [this.controls.dial('roadFeel'), this.controls.dial('wheelStiffness')];
    const forces = torques.map((t, k) => say(shareOf(t * stiff + blow + road * (shakes[k] ?? 0), strength))).slice(-16);
    // a stop is a stop, also for somebody who likes a light wheel
    const wall = turned.stop ? [turned.stop, Math.min(1, 0.5 + strength), RIM.stop.gives] : [0, 0, 0];
    const calm = (stiff * strength) / RIM.full;
    // what the program has turned round by itself it goes on turning round, so it is told the old way until it opens the wheel again
    wire.tell(`force ${this.turnedRound ? -this.way! : this.way} ${Math.round(clamp(dt, 0.004, 0.1) * 1000)} ${say(friction * calm)} ${say(damper * calm)} ${say(stiffness * turned.half * calm)} ${say(turned.at)} ${wall.map(say).join(' ')} ${forces.join(' ')}`);
  }

  /** Something small has been run over: N m to the right. */
  thump(torque: number): void {
    if (this.ring > 0 && Math.abs(this.hit) > Math.abs(torque)) return;
    this.hit = torque * this.controls.dial('roadFeel');
    this.ring = this.lasts = RIM.hit.seconds / 2;
  }

  /** The motor pushes the other way round than was believed: keeps that. */
  private flip(): void {
    const { way } = this;
    if (this.id && way) this.controls.setDevice(this.id, { motor: way === 1 ? -1 : 1 });
  }

  /** The player says so: for a wheel that runs away from the middle instead of coming back. */
  reverse(): void {
    if (this.motor !== 'ready') return;
    if (this.unsure) [this.unsure, this.turnedRound] = [false, !this.turnedRound]; // the program has just turned it round: that was the mistake, and what is kept was right
    else this.flip();
  }

  /** Shakes the wheel for a moment, so that the player can feel that it works. */
  shake(): void {
    if (this.motor === 'ready' && this.slack) this.wire?.tell('shake');
  }

  /** Turns the wheel a little to find out which way its motor works. */
  tryOut(): void {
    if (!this.wire || this.motor === 'none' || this.motor === 'looking' || this.motor === 'trying') return;
    this.motor = 'trying';
    this.turnedRound = this.unsure = false;
    this.trouble = null;
    this.wire.tell('slack');
    this.slack = true;
    this.wire.tell('try');
  }

  /** The vehicle is put down somewhere else: it has not hit anything. */
  jump(): void {
    this.before = null;
    this.ring = 0;
  }

  private hear(news: string): void {
    const [word, ...rest] = news.split(' ');
    const there = () => {
      this.motor = this.way ? 'ready' : 'new';
      if (this.motor === 'new') this.found();
    };
    if (word === 'seen') this.counting.push({ maker: rest[0] ?? '', model: rest[1] ?? '', pushes: rest[2] === '1', name: rest.slice(3).join(' ') });
    else if (word === 'looked') this.seen = this.counting.splice(0);
    else if (word === 'open') {
      this.name = rest.join(' ');
      this.trouble = null;
      there();
    } else if (word === 'back') {
      this.trouble = null;
      there();
    } else if (word === 'none') this.motor = 'none';
    else if (word === 'lost' || word === 'gone') {
      if (this.motor === 'trying') this.trouble = 'gone';
      this.motor = 'none';
      this.slack = true;
      if (word === 'gone') this.id = null; // the program for the motor has ended: ask anew
    } else if (word === 'tried' && this.motor === 'trying') {
      const found = Number(rest[0]);
      if (this.id && (found === 1 || found === -1)) this.controls.setDevice(this.id, { motor: found, pushed: Number(rest[1]) || 0 });
      else this.trouble = rest[0] === 'busy' ? 'busy' : 'still';
      this.motor = this.way ? 'ready' : 'new';
    } else if (word === 'turned') this.unsure = !this.unsure; // the program has turned it round by itself, or back again, and knows it until it opens the wheel anew
    else if (word === 'sure' && this.unsure) {
      [this.unsure, this.turnedRound] = [false, !this.turnedRound];
      this.flip();
    } else if (word === 'error') {
      if (TAKEN.includes(rest[0] ?? '')) this.trouble = 'taken';
      console.warn(`The steering wheel's motor: ${news}`);
    }
  }

  private feelHit(dt: number, vehicle: Vehicle | null): void {
    this.ring = Math.max(0, this.ring - dt);
    const v = vehicle?.bodies[0]!.rigid.linvel();
    if (v && this.before && dt > 0) {
      const [x, z] = [v.x - this.before.x, v.z - this.before.z];
      const beyond = Math.hypot(x, z) - 14 * dt; // tyres can do so much, as in Vibration.ts
      if (beyond > 0.5) {
        const { x: qx, y: qy, z: qz, w: qw } = vehicle!.bodies[0]!.rigid.rotation();
        const left = { x: 1 - 2 * (qy * qy + qz * qz), z: 2 * (qx * qz - qy * qw) };
        const aside = x * left.x + z * left.z;
        const hard = Math.min(RIM.hit.most, RIM.hit.each * beyond);
        // the wheels are thrown to the side to which the front is; a hit from straight ahead only jerks them
        this.hit = -Math.sign(aside || 1) * hard * clamp(0.3 + Math.abs(aside) / Math.max(beyond, 0.1), 0, 1);
        this.ring = this.lasts = RIM.hit.seconds;
      }
    }
    this.before = v ? { x: v.x, z: v.z } : null;
  }
}

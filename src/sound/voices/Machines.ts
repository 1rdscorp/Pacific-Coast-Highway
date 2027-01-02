/** What turns on a 4x4 besides its engine: the winch, the compressor for its tyres and the air that leaves them, the gears of the low range, and the valves of hill descent control. */
import { PHYSICS } from '../../config/physics';
import { DESCENT, LOW_RANGE, TIRE_AIR, WINCH } from '../../config/trailSounds';
import { clamp, lerp, smoothstep } from '../../core/math';
import { table } from '../../vehicles/parts/Engine';
import type { OffroadDash } from '../../vehicles/Vehicle';
import type { Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { levelOf, mph, ownOf, passes, powerOf } from './own';

type Machine = 'winch' | 'compressor' | 'hiss' | 'gears' | 'descent';
const MACHINES: readonly Machine[] = ['winch', 'compressor', 'hiss', 'gears', 'descent'];
/** The cabin takes the edge off all of them, hertz. */
const BELOW: Record<Machine, number> = { winch: 2600, compressor: 2200, hiss: 6500, gears: 2400, descent: 4500 };
/** The load of the winch jumps when a wheel finds grip. Its motor is heavier than that: seconds. */
const HEAVY = 0.15;
/** Below the first of these speeds, mph, it stands, and at the second one the gears are heard as loud as they are. */
const ROLLS = [0.4, 1.5] as const;
/** More than this much change of the pressure is pumping, psi a second, and less than the same below 0 is letting out. */
const FLOWS = 0.02;

const { speed: REELS } = PHYSICS.winch;
/** Share of its highest speed that the motor of the winch keeps when it pulls with so much of the most that it can, 0 to 1. */
export const winchSpeed = (load: number): number => table(REELS, load * REELS.at(-1)![0]) / REELS[0]![1];

export class Machines implements Voice {
  private readonly layers: Record<Machine, Layer>;
  /** How much of each is there, 0 to 1, and how loud it is, dBA at the ear. */
  private readonly runs: Record<Machine, number> = { winch: 0, compressor: 0, hiss: 0, gears: 0, descent: 0 };
  private readonly level: Record<Machine, number> = { winch: -Infinity, compressor: -Infinity, hiss: -Infinity, gears: -Infinity, descent: -Infinity };
  private heard: Heard | null = null;
  private load = 0;
  private psi = 0;
  private pumps = false;
  private turned: OffroadDash['winch']['turns'] = null;
  private relay = false;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    const layer = (name: string) => new Layer(desk.context, desk.buses.engine, () => recordings.get(name), { filter: true });
    this.layers = { winch: layer('winch-motor'), compressor: layer('air-compressor'), hiss: layer('tire-hiss'), gears: layer('gear-whine'), descent: layer('descent-valves') };
  }

  listen(heard: Heard, dt: number): number {
    const { vehicle } = heard;
    const gear = vehicle.dash.offroad;
    const same = heard.vehicle === this.heard?.vehicle;
    this.heard = heard;
    this.relay = false;
    if (!gear) {
      for (const name of MACHINES) {
        this.runs[name] = 0;
        this.level[name] = -Infinity;
      }
      return -Infinity;
    }
    const { winch, tires: { psi, changing }, descent, drive, shifting } = gear;
    this.relay = same && winch.turns !== this.turned;
    this.turned = winch.turns;
    this.load += ((winch.turns === 'in' ? winch.load : 0) - this.load) * (1 - Math.exp(-dt / HEAVY));
    const flow = dt > 0 ? (psi - this.psi) / dt : 0;
    if (same && Math.abs(flow) > FLOWS) this.pumps = flow > 0;
    this.psi = psi;

    this.go('winch', winch.turns !== null, WINCH.starts, WINCH.stops, dt);
    this.go('compressor', changing && this.pumps, TIRE_AIR.comes, TIRE_AIR.comes, dt);
    this.go('hiss', changing && !this.pumps, TIRE_AIR.comes, TIRE_AIR.comes, dt);
    const speed = mph(heard);
    this.go('descent', descent.holds && speed > ROLLS[0], DESCENT.comes, DESCENT.comes, dt); // brakes that hold it still need no valves
    this.runs.gears = drive === '4L' && !shifting ? smoothstep(ROLLS[0], ROLLS[1], speed) : 0;

    this.set('winch', ownOf(heard, WINCH.level) + WINCH.pulls * this.load + (winch.turns === 'out' ? WINCH.out : 0));
    this.set('compressor', ownOf(heard, TIRE_AIR.compressor));
    this.set('hiss', ownOf(heard, TIRE_AIR.hiss));
    this.set('descent', ownOf(heard, DESCENT.level));
    this.set('gears', ownOf(heard, LOW_RANGE.at5) + LOW_RANGE.perTen * Math.log10(Math.max(speed, 0.1) / 5) + LOW_RANGE.pulls * Math.abs(vehicle.engineNote.load));
    let sum = 0;
    for (const name of MACHINES) sum += powerOf(this.level[name]);
    return levelOf(sum);
  }

  /** It starts and stops, each in so many seconds. */
  private go(name: Machine, on: boolean, starts: number, stops: number, dt: number): void {
    this.runs[name] = clamp(this.runs[name] + (on ? dt / starts : -dt / stops), 0, 1);
  }

  private set(name: Machine, level: number): void {
    this.level[name] = this.runs[name] > 0 ? level + 20 * Math.log10(this.runs[name]) : -Infinity;
  }

  sound(ear: Ear): void {
    const { heard, layers, level, runs } = this;
    if (!heard) return;
    const { vehicle } = heard;
    // a motor that gets going or runs down does so in its pitch as well
    const winds = lerp(0.45, 1, runs.winch);
    const meters = Math.abs(vehicle.speed) * (vehicle.open ? LOW_RANGE.perMeter.open4x4 : LOW_RANGE.perMeter.suv);
    layers.winch.set(ear.loop(level.winch), WINCH.pitch * winchSpeed(this.load) ** WINCH.bends * winds, 0, passes(heard, BELOW.winch));
    layers.compressor.set(ear.loop(level.compressor), TIRE_AIR.pitch * lerp(0.7, 1, runs.compressor), 0, passes(heard, BELOW.compressor));
    layers.hiss.set(ear.loop(level.hiss), 1, 0, passes(heard, BELOW.hiss));
    layers.gears.set(ear.loop(level.gears), clamp(meters / LOW_RANGE.made, 0.1, 6), 0, passes(heard, BELOW.gears));
    layers.descent.set(ear.loop(level.descent), 1, 0, passes(heard, BELOW.descent));
    if (!this.relay) return;
    const { desk: { context, buses: { engine } }, recordings } = this.context;
    shoot(context, engine, recordings.get('lever-car-1'), { gain: ear.loop(ownOf(heard, WINCH.relay)), rate: 1.5, hold: 0.04, fades: 0.03, lowpass: passes(heard, 2000) });
  }

  dispose(): void {
    for (const layer of Object.values(this.layers)) layer.dispose();
  }
}

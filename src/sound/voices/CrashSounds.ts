/**
 * Blows and scraping: how hard decides what is heard and how loud. The physics tells of every blow with its energy (physics/Crashes.ts), of those among the others (physics/OtherBlows.ts), and of signs and
 * posts that give way (physics/Breakaway.ts).
 */
import { AIR, SHELL, TRAFFIC } from '../../config/sound';
import { CRASHES, LOUDEST } from '../../config/voices';
import { clamp, lerp, random } from '../../core/math';
import type { Crash } from '../../physics/Crashes';
import type { OtherBlow } from '../../physics/OtherBlows';
import { airLets, gainOf, locate, overGround, pan, type Ear, type Place } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { briefly, kindOf, levelOf, own, powerOf, suddenly } from './own';

const LIGHT = ['crash-light-1', 'crash-light-2'] as const;
const MIDDLE = ['crash-middle-1', 'crash-middle-2'] as const;
const HEAVY = ['crash-heavy-1', 'crash-heavy-2'] as const;
/** Sheet metal that is only touched gives a dull knock and no crash: joules, and hertz above which little of it is left. */
const TOUCH = { energy: 400, lowpass: 900 };
/** Weaker scraping than this is not heard, newtons and m/s. */
const SCRAPES = { force: 60, speed: 0.15 };
/** Scraping goes on this long after the last touch, seconds: bodywork that slides along a rail lets go of it for a moment again and again. */
const CLINGS = 0.12;
/** A place does not move. */
const STILL = { x: 0, y: 0, z: 0 };

/** The recordings for a blow of so many joules. */
const namesFor = (energy: number): readonly [string, string] => (energy < CRASHES.steps[0] ? LIGHT : energy < CRASHES.steps[1] ? MIDDLE : HEAVY);
/** How heavy a blow is: 0 for a bump at 2.5 mph, 1 for a crash at 40. */
const heaviness = (energy: number): number => clamp(Math.log10(Math.max(energy, 1) / 1000) / Math.log10(CRASHES.played.heavy / 1000), 0, 1);
/** How loud one to the own vehicle should come out of the loudspeakers, LUFS, when everything else together gives `rest` LUFS. */
export function blowPlayed(energy: number, rest: number): number {
  const { at1000, perTen, over } = CRASHES.played;
  return Math.min(LOUDEST, Math.max(at1000 + perTen * Math.log10(Math.max(energy, 1) / 1000), rest + lerp(over[0], over[1], heaviness(energy))));
}
/** How loud a blow is in real life for the driver, dBA. */
export const blowLevel = (energy: number): number => clamp(CRASHES.at1000 + CRASHES.perTen * Math.log10(Math.max(energy, 1) / 1000), CRASHES.least, CRASHES.most);

export class CrashSounds implements Voice {
  private readonly any = random(41);
  private readonly scrape: Layer;
  private crashes: readonly Crash[] = [];
  private heard: Heard | null = null;
  private readonly place: Place = { metres: 1, side: 0, pitch: 1 };
  /** Scraping, dBA at the ear: how loud it is when all of it is there, and at the moment. `come` is how much of it is there, 0 to 1, and `rest` everything else together, dBA. */
  private full = -Infinity;
  private level = -Infinity;
  private come = 0;
  private rest = -Infinity;
  private readonly bounds = { level: 0, least: CRASHES.scrape.least, most: 0 };
  private rate = 1;
  private side = 0;
  private since = 1;
  /** Seconds since the last blow, and its energy, joules. */
  private quiet = 1;
  private last = 0;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    this.scrape = new Layer(desk.context, desk.buses.road, () => recordings.get('scrape'), { pan: true, filter: true });
  }

  listen(heard: Heard, dt: number): number {
    this.heard = heard;
    this.crashes = heard.crashes;
    this.quiet += dt;
    const { force, speed } = heard.scraping;
    this.since = force > SCRAPES.force && speed > SCRAPES.speed ? 0 : this.since + dt;
    const { at, perForce, perSpeed, outside, most, weak, comes } = CRASHES.scrape;
    if (!this.since) {
      const { bounds } = this;
      const inside = at + perForce * Math.log10(force / 2000) + perSpeed * Math.log10(speed / 5);
      const strong = clamp((inside - weak[0]) / (weak[1] - weak[0]), 0, 1);
      bounds.level = own(heard, inside, inside + outside);
      bounds.most = lerp(most[0], most[1], strong);
      this.full = briefly(heard, bounds, this.rest);
      this.rate = lerp(0.72, 1.12, clamp(speed / 22, 0, 1));
    }
    const slides = this.since <= CLINGS;
    this.come = clamp(this.come + (slides ? dt : -dt) / comes, 0, 1);
    this.level = slides ? this.full + 20 * Math.log10(this.come) : -Infinity;
    return this.level;
  }

  sound(ear: Ear, total: number): void {
    const { heard, any } = this;
    if (!heard) return;
    const { desk, recordings } = this.context;
    const { rail, again, faint, dulls } = CRASHES;
    const rest = total + ear.gain;
    for (const crash of this.crashes) {
      const { energy, what, at } = crash;
      if (energy < faint) continue;
      if (heard.view === 'fly') {
        this.elsewhere(heard, ear, total, crash); // the free camera hears it as far away as it is
        continue;
      }
      const heavy = heaviness(energy);
      locate(heard.ear, at, STILL, this.place);
      this.side = pan(this.place.side, heard.enclosed);
      const more = this.quiet < again.seconds && energy < again.harder * this.last;
      this.quiet = 0;
      this.last = energy;
      const gain = suddenly(ear, ear.from(blowPlayed(energy, rest))) * (more ? gainOf(-again.softer) : 1);
      ear.dull(dulls * heavy);
      const size = heard.vehicle.dash.truck ? 0.86 : 1;
      const rate = lerp(0.9, 1.1, any()) * size;
      const knock = energy < TOUCH.energy || what === 'ground';
      shoot(desk.context, desk.buses.road, recordings.get(namesFor(energy)[any() < 0.5 ? 0 : 1]), {
        gain: gain * (knock ? gainOf(-3) : 1), rate, pan: this.side, ...(knock ? { lowpass: TOUCH.lowpass * (1 + 2 * heavy) } : heard.enclosed > 0.5 ? { lowpass: 7000 } : {}),
      });
      if (more) continue;
      shoot(desk.context, desk.buses.road, recordings.get('bump-1'), { gain: gain * gainOf(-2), rate: 0.8 * size, pan: this.side }); // what the seat gives on
      if (what === 'barrier') shoot(desk.context, desk.buses.road, recordings.get('rail'), { gain: gain * gainOf(rail), rate: lerp(0.94, 1.07, any()), pan: this.side });
    }
    for (const blow of heard.otherBlows) this.elsewhere(heard, ear, total, blow);
    for (const { what, strength } of heard.vehicle.noises) if (what === 'sign' || what === 'post') this.breaks(heard, ear, what, strength);
    this.rest = levelOf(powerOf(total) - powerOf(this.level));
    this.scrape.set(suddenly(ear, this.level), this.rate, this.side, heard.enclosed > 0.5 ? 5000 : 14000);
  }

  /** Others have run into each other or into a rail: as far away as it is, and through the walls of the cabin. */
  private elsewhere(heard: Heard, ear: Ear, total: number, { what, energy, at }: Pick<OtherBlow, 'what' | 'energy' | 'at'>): void {
    const { desk: { context, buses }, recordings } = this.context;
    const { any, place } = this;
    const { outside, others, rail } = CRASHES;
    const { metres } = locate(heard.ear, at, STILL, place);
    // the walls take their part of it on the way: what counts is how loud it is at the ear, and it sets out louder by that much
    const walls = SHELL.whole * heard.enclosed;
    const arrives = blowLevel(energy) + outside - 20 * Math.log10(Math.max(metres, TRAFFIC.nearest) / 7.5) - overGround(metres) - walls + TRAFFIC.inside[kindOf(heard)] * heard.enclosed;
    if (arrives < total + others.least) return;
    const gain = suddenly(ear, Math.min(arrives, total + others.most)) * gainOf(walls);
    const about = { pan: pan(place.side, heard.enclosed), lowpass: airLets(metres), after: metres / AIR.sound };
    shoot(context, buses.traffic, recordings.get(namesFor(energy)[any() < 0.5 ? 0 : 1]), { ...about, gain, rate: lerp(0.85, 1.1, any()) });
    if (what === 'barrier') shoot(context, buses.traffic, recordings.get('rail'), { ...about, gain: gain * gainOf(rail), rate: lerp(0.94, 1.07, any()) });
  }

  /** A sign rattles when it is hit, its post snaps, and a moment later it comes down on the ground. A post of plastic only slaps against the bumper. */
  private breaks(heard: Heard, ear: Ear, what: 'sign' | 'post', strength: number): void {
    const { desk, recordings } = this.context;
    const { any } = this;
    const { roadside } = CRASHES;
    const inside = roadside[what] - roadside.range * (1 - strength);
    const gain = suddenly(ear, own(heard, inside, inside + roadside.outside));
    const play = (name: string, share: number, rate: number, after = 0, lowpass = heard.enclosed > 0.5 ? 6000 : 16000): void => {
      shoot(desk.context, desk.buses.road, recordings.get(name), { gain: gain * share, rate: rate * lerp(0.93, 1.07, any()), after, lowpass });
    };
    if (what === 'post') {
      play('bump-2', 1, 1.9);
      play('lever-truck', 0.5, 1.3, 0.02, 2500);
      return;
    }
    play('crash-light-2', 1, 1.3);
    play('coupling-latch', 0.7, 1.35);
    play('coupling-latch', 0.25, 1.6, lerp(roadside.falls[0], roadside.falls[1], any()));
  }

  dispose(): void {
    this.scrape.dispose();
  }
}

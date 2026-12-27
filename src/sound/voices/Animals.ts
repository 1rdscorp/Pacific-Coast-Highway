/** Gulls over the shore and sparrows in the brush by day, crickets at night, and now and then sea lions down on the rocks. Rare and quiet: one notices them when everything else is still. */
import { ANIMALS } from '../../config/voices';
import { clamp, damp, lerp, random, smoothstep } from '../../core/math';
import { airLets, gainOf, pan, type Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { through, Window } from './Window';

/** From this light on the ground on birds are awake, lux. */
const DAY = 400;
/** Wind that blows harder than this, m/s, silences crickets, and rain of so many mm per hour everybody. */
const STORM = { wind: 8, rain: 0.3 };
/** Birds fall silent where somebody drives by faster than this, m/s. */
const SHY = 14;
/** The light does not change faster than that it would have to be asked for more often than this, seconds. */
const LOOKS = 1;
/** The land is looked for so far around the ears, metres. */
const AROUND = 40;
/** Nobody calls again sooner than this, seconds, whatever the settings say: hundreds of calls at once are more than a computer can play. */
const SOONEST = 1;
/** Crickets come and go with this half-life, seconds. */
const SLOWLY = 3;

export class Animals implements Voice {
  private readonly window: Window;
  private readonly any = random(53);
  private readonly crickets: Layer[];
  /** Seconds until the next one of each calls. */
  private readonly until = { gulls: 6, sparrows: 15, seaLions: 40 };
  private readonly calls = { gulls: false, sparrows: false, seaLions: false };
  private night = 0;
  /** On the ground, lux, and the seconds since it was looked at. */
  private light = 0;
  private since = Infinity;
  private enclosed = 0;
  /** Which side the land is on, -1 to 1, and how far the shore is, metres. */
  private land = 0;
  private shore = 0;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    this.window = new Window(desk);
    this.crickets = ANIMALS.crickets.voices.map((_, k) => new Layer(desk.context, this.window.outside, () => recordings.get('cricket'), { pan: true, begin: k * 0.37 }));
  }

  listen({ ear, section, conditions, enclosed, view }: Heard, dt: number): number {
    const { now } = conditions;
    this.enclosed = enclosed;
    this.since += dt;
    if (this.since > LOOKS) {
      this.light = conditions.lux(ear.y);
      this.since = 0;
    }
    const { light } = this;
    const inland = -section.shoreDistance(ear.x, ear.z);
    this.shore = Math.abs(inland);
    const east = section.shoreDistance(ear.x - AROUND, ear.z) - section.shoreDistance(ear.x + AROUND, ear.z);
    const south = section.shoreDistance(ear.x, ear.z - AROUND) - section.shoreDistance(ear.x, ear.z + AROUND);
    this.land = clamp((east * ear.rightX + south * ear.rightZ) / (2 * AROUND), -1, 1);
    const calm = now.rain < STORM.rain;
    const slow = view === 'fly' || Math.hypot(ear.vx, ear.vz) < SHY;
    const day = light > DAY && calm;
    this.wait('gulls', day && this.shore < ANIMALS.gulls.shore, dt);
    this.wait('sparrows', day && slow && inland > ANIMALS.sparrows.inland, dt);
    this.wait('seaLions', calm && this.shore < ANIMALS.seaLions.shore, dt);
    const { dark, inland: grass } = ANIMALS.crickets;
    const wish = calm ? smoothstep(dark[0], dark[1], light) * smoothstep(grass[0], grass[1], inland) * (1 - smoothstep(STORM.wind / 2, STORM.wind, Math.hypot(now.wind[0], now.wind[1])) * 0.7) : 0;
    this.night += (wish - this.night) * damp(SLOWLY, dt);
    return this.night > 0.01 ? through(ANIMALS.crickets.level + 20 * Math.log10(this.night), enclosed) : -Infinity;
  }

  private wait(who: keyof typeof this.until, awake: boolean, dt: number): void {
    this.calls[who] = false;
    if (!awake) return;
    this.until[who] -= dt;
    if (this.until[who] > 0) return;
    this.calls[who] = true;
    this.until[who] = Math.max(SOONEST, lerp(ANIMALS[who].every[0], ANIMALS[who].every[1], this.any()));
  }

  sound(ear: Ear): void {
    const { window, any, calls, land, enclosed, crickets } = this;
    window.set(enclosed);
    const { voices, level } = ANIMALS.crickets;
    const each = this.night > 0.01 ? (ear.loop(level) * this.night) / Math.sqrt(voices.length) : 0;
    for (let k = 0; k < voices.length; k++) crickets[k]!.set(each, voices[k]![0], pan(clamp(voices[k]![1] + land * 0.4, -1, 1), enclosed));
    if (calls.gulls) {
      // one calls over the water, and often another one answers
      const side = -land * 0.6 + any() - 0.5;
      this.call(ear, 'gull-2', ANIMALS.gulls.level, side, 60 + 120 * any());
      if (any() < 0.5) this.call(ear, 'gull-1', ANIMALS.gulls.level - 5, side + 0.4, 200);
    }
    if (calls.sparrows) this.call(ear, 'sparrow', ANIMALS.sparrows.level, land * 0.7 + 0.3 * (any() - 0.5), 30);
    if (calls.seaLions) this.call(ear, 'sea-lions', ANIMALS.seaLions.level, -land * 0.8, this.shore + 100);
  }

  /** No two calls are quite alike: some are weaker, and some a little higher. */
  private call(ear: Ear, name: string, loud: number, side: number, metres: number): void {
    const { any, enclosed, window: { outside } } = this;
    shoot(outside.context, outside, this.context.recordings.get(name), {
      gain: ear.loop(loud) * gainOf(-8 * any()), rate: lerp(0.94, 1.07, any()), pan: pan(clamp(side, -1, 1), enclosed), lowpass: airLets(metres),
    });
  }

  dispose(): void {
    for (const layer of this.crickets) layer.dispose();
    this.window.dispose();
  }
}

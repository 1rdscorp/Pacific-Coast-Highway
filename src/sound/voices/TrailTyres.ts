/**
 * What tyres do on a trail, besides the noise of rolling (Tyres.ts): single stones that crack at walking pace, loose rock that rolls away under wheels that spin, tread that grabs on bare rock, and water that
 * they wade through.
 */
import { CRUNCH, SPIN, WADING } from '../../config/trailSounds';
import { TIRES } from '../../config/voices';
import { clamp, lerp, MPS_TO_MPH, random, smoothstep } from '../../core/math';
import type { TyreContact } from '../../vehicles/Vehicle';
import { gainOf, pan, type Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { briefly, levelOf, mph, ownOf, passes, powerOf, suddenly } from './own';

/** Slower than this nothing of it is heard, mph. */
const STANDS = 0.2;
/** The cabin takes the edge off everything that comes from below, hertz. */
const BELOW = { stones: 3200, rubber: 2600, water: 3800, splash: 5200, flies: 4500 };
/** How fast each sound is played: as it is at `at` m/s, and by this power of the speed, between two limits. */
const PACE = { crunch: { at: 2.2, power: 0.25, least: 0.72, most: 1.25 }, stones: { at: 2, power: 0.25, least: 0.75, most: 1.3 }, wading: { at: 2.2, power: 0.2, least: 0.75, most: 1.3 } };
const pace = ({ at, power, least, most }: (typeof PACE)['crunch'], speed: number): number => clamp((speed / at) ** power, least, most);
/** More wheels than any vehicle has: how long each has been out of the water, seconds. */
const WHEELS = 20;
const STONES = ['stone-1', 'stone-2', 'stone-3'] as const;

export class TrailTyres implements Voice {
  private readonly layers: Record<'crunch' | 'stones' | 'water', Layer>;
  private readonly any = random(29);
  /** dBA at the ear, how fast it is played, and which side most of it comes from. */
  private readonly level = { crunch: -Infinity, stones: -Infinity, rubber: -Infinity, water: -Infinity };
  private readonly rate = { crunch: 1, stones: 1, water: 1 };
  private readonly side = { crunch: 0, stones: 0, rubber: 0, water: 0 };
  /** Hertz above which the ground under the tyres gives little. */
  private top = 9000;
  /** How long each tyre has been out of the water, seconds, and how hard one has just hit it, m/s. */
  private readonly dry = new Float32Array(WHEELS).fill(WADING.splash.dry);
  private splash = 0;
  private sinceSplash = 1;
  /** Seconds until the next stone flies, and whether that is now. */
  private untilStone = 0;
  private flies = false;
  /** The same for the next chirp of rubber. */
  private untilChirp = 0;
  private chirps = false;
  private heard: Heard | null = null;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    const layer = (name: string) => new Layer(desk.context, desk.buses.road, () => recordings.get(name), { pan: true, filter: true });
    this.layers = { crunch: layer('gravel-crunch'), stones: layer('stones-roll'), water: layer('tires-wading') };
  }

  listen(heard: Heard, dt: number): number {
    this.heard = heard;
    const { vehicle: { rolling: tyres }, ear } = heard;
    const { level, rate, side } = this;
    const share = 1 / tyres.length;
    let [crunch, stones, rubber, water, tops] = [0, 0, 0, 0, 0];
    let [crunchSide, stoneSide, rubberSide, waterSide] = [0, 0, 0, 0];
    let [turns, slides, wades] = [0, 0, 0];
    this.splash = 0;
    this.sinceSplash += dt;
    for (let k = 0; k < tyres.length; k++) {
      const t = tyres[k]!;
      const depth = t.touching ? (t.water ?? 0) / 1000 : 0;
      const deep = depth > WADING.from;
      this.enters(k, deep, t, dt);
      if (!t.touching) continue;
      const to = clamp((t.x - ear.x) * ear.rightX + (t.z - ear.z) * ear.rightZ, -1, 1);
      const fast = Math.max(t.speed, t.slide);
      const wet = deep ? 1 : t.wet ?? 0;
      if (wet > 0 && TIRES.ground[t.surface].loose && fast * MPS_TO_MPH > STANDS) {
        const much = share * (deep ? powerOf(WADING.deeper * Math.log10(depth / WADING.depth)) : wet * powerOf(WADING.slaps)) * powerOf(WADING.perTen * Math.log10((fast * MPS_TO_MPH) / 5));
        water += much;
        waterSide += much * to;
        wades = Math.max(wades, fast);
      }
      const { top } = TIRES.ground[t.surface] as { top?: number };
      const loose = CRUNCH.ground[t.surface];
      if (loose !== undefined && fast * MPS_TO_MPH > STANDS) {
        const cracks = share * powerOf(loose + (deep ? CRUNCH.flooded : 0) + CRUNCH.perTen * Math.log10((fast * MPS_TO_MPH) / 5));
        crunch += cracks;
        crunchSide += cracks * to;
        tops += cracks * (top ?? 9000);
        turns = Math.max(turns, fast);
      }
      const slid = smoothstep(SPIN.from, SPIN.all, t.slide) * powerOf(SPIN.perTen * Math.log10(Math.max(t.slide, 0.1) / 2)) * share;
      if (slid <= 0) continue;
      const [rolls, grabs] = [SPIN.ground[t.surface], SPIN.grabs[t.surface]];
      if (rolls !== undefined) {
        stones += slid * powerOf(rolls);
        stoneSide += slid * powerOf(rolls) * to;
      }
      if (grabs !== undefined && !deep) {
        const dryly = slid * powerOf(grabs) * (1 - (t.wet ?? 0)) ** 2; // on wet rock rubber only slips
        rubber += dryly;
        rubberSide += dryly * to;
      }
      slides = Math.max(slides, t.slide);
    }

    if (this.sinceSplash < WADING.splash.apart) this.splash = 0;
    else if (this.splash) this.sinceSplash = 0;

    const fades = 1 - smoothstep(CRUNCH.fades[0], CRUNCH.fades[1], mph(heard));
    level.crunch = ownOf(heard, CRUNCH.at5) + levelOf(crunch * fades);
    level.stones = ownOf(heard, SPIN.stones) + levelOf(stones);
    level.rubber = ownOf(heard, SPIN.rubber) + levelOf(rubber);
    level.water = ownOf(heard, WADING.at5) + levelOf(water);
    rate.crunch = pace(PACE.crunch, turns);
    rate.stones = pace(PACE.stones, slides);
    rate.water = pace(PACE.wading, wades);
    side.crunch = crunch ? crunchSide / crunch : 0;
    side.stones = stones ? stoneSide / stones : 0;
    side.rubber = rubber ? rubberSide / rubber : 0;
    side.water = water ? waterSide / water : 0;
    if (crunch) this.top = tops / crunch;

    this.untilStone -= dt * Math.min(SPIN.flies.most, SPIN.flies.perSlide * slides * (stones > 0 ? 1 : 0));
    this.flies = this.untilStone < 0;
    if (this.flies) this.untilStone = 0.4 + 1.2 * this.any(); // one on average, but never by the clock
    const { every } = SPIN.chirps;
    this.untilChirp = rubber > 0 ? this.untilChirp - dt : 0;
    this.chirps = rubber > 0 && this.untilChirp <= 0;
    if (this.chirps) this.untilChirp = lerp(every[0], every[1], this.any() ** 1.4);
    return levelOf(powerOf(level.crunch) + powerOf(level.stones) + powerOf(level.rubber) + powerOf(level.water));
  }

  /** Notices a tyre that runs into water. */
  private enters(k: number, deep: boolean, { speed }: TyreContact, dt: number): void {
    if (k >= WHEELS) return;
    if (deep && this.dry[k]! >= WADING.splash.dry && speed > WADING.splash.slow) this.splash = Math.max(this.splash, speed);
    this.dry[k] = deep ? 0 : this.dry[k]! + dt;
  }

  sound(ear: Ear, total: number): void {
    const { heard, layers, level, rate, side, any } = this;
    if (!heard) return;
    const { enclosed } = heard;
    layers.crunch.set(ear.loop(level.crunch), rate.crunch, pan(side.crunch, enclosed), Math.min(this.top * 1.4, passes(heard, BELOW.stones)));
    layers.stones.set(ear.loop(level.stones), rate.stones, pan(side.stones, enclosed), passes(heard, BELOW.stones));
    layers.water.set(ear.loop(level.water), rate.water, pan(side.water, enclosed), passes(heard, BELOW.water));
    const { desk: { context, buses: { road } }, recordings } = this.context;
    if (this.flies) {
      const { louder, differ } = SPIN.flies;
      shoot(context, road, recordings.get(STONES[Math.floor(any() * STONES.length)]!), {
        gain: ear.loop(level.stones) * gainOf(louder - differ * any()), rate: lerp(0.8, 1.3, any()), pan: pan(clamp(side.stones + 1.2 * (any() - 0.5), -1, 1), enclosed), lowpass: passes(heard, BELOW.flies),
      });
    }
    if (this.chirps) {
      const { hold, fades, pitch, differ } = SPIN.chirps;
      // a bit of a long skid, lower and slower: rock is rougher than a road
      shoot(context, road, recordings.get('tire-skid'), {
        gain: ear.loop(level.rubber) * gainOf(-differ * any()), rate: lerp(pitch[0], pitch[1], any()), from: 4 * any(), hold: lerp(hold[0], hold[1], any()), fades,
        pan: pan(side.rubber, enclosed), lowpass: passes(heard, BELOW.rubber),
      });
    }
    if (!this.splash) return;
    const { at5, perTen, least, most, hard } = WADING.splash;
    const loud = briefly(heard, { level: ownOf(heard, at5) + perTen * Math.log10((this.splash * MPS_TO_MPH) / 5), least, most }, total);
    shoot(context, road, recordings.get(this.splash > hard ? 'splash-2' : 'splash-1'), { gain: suddenly(ear, loud), rate: lerp(0.8, 1, any()), lowpass: passes(heard, BELOW.splash) });
  }

  dispose(): void {
    for (const layer of Object.values(this.layers)) layer.dispose();
  }
}

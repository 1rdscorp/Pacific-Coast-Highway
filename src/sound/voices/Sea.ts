/** The ocean: a roar that is always there, long swell that breaks along the shore, waves on the rocks near by, and now and then one that hits hard. It comes from where the shore is. */
import { SURF } from '../../config/sound';
import { SEA } from '../../config/voices';
import { clamp, damp, lerp, random, smoothstep } from '../../core/math';
import { airLets, gainOf, pan as toSide, type Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Recordings, Voice, VoiceContext } from '../types';
import { kindOf, mph } from './own';
import { listenToShore, type Coast } from './shoreline';
import { through, Window } from './Window';

/** The coast goes over from one place to the next with this half-life, seconds: the ears move on, the shore is looked for only now and then. */
const SMOOTHLY = 0.4;
/** Two halves of the shore stand so far apart, -1 to 1. */
const APART = 0.45;
/** The second half is the same recording, played slower, so that its waves never keep step with the first one. */
const RATES = [1, 0.93] as const;
const KEYS = ['level', 'east', 'south', 'nearest'] as const;

export class Sea implements Voice {
  private readonly window: Window;
  private readonly roar: Layer;
  private readonly swell: readonly [Layer, Layer];
  private readonly rocks: Layer;
  private readonly recordings: Recordings;
  private readonly any = random(77);
  private readonly wished: Coast = { level: -Infinity, east: 0, south: 0, nearest: SEA.reach };
  private readonly coast: Coast = { level: -Infinity, east: 0, south: 0, nearest: SEA.reach };
  private readonly looked = { x: Infinity, y: 0, z: 0, since: 0 };
  /** In the open, dBA, and where it comes from. */
  private level = -Infinity;
  private side = 0;
  private enclosed = 0;
  private untilHit = 5;
  private hits = false;

  constructor({ desk, recordings }: VoiceContext) {
    this.window = new Window(desk);
    this.recordings = recordings;
    const layer = (name: string, begin: number) => new Layer(desk.context, this.window.outside, () => recordings.get(name), { pan: true, filter: true, begin });
    this.roar = new Layer(desk.context, this.window.outside, () => recordings.get('sea-roar'), { filter: true });
    this.swell = [layer('surf-swell', 0), layer('surf-swell', 0.41)];
    this.rocks = layer('surf-rocks', 0.2);
  }

  listen(heard: Heard, dt: number): number {
    const { ear, section, conditions: { now }, enclosed, view } = heard;
    const { looked, wished, coast } = this;
    looked.since += dt;
    const moved = Math.hypot(ear.x - looked.x, ear.y - looked.y, ear.z - looked.z);
    if (moved > SEA.again.meters || looked.since > SEA.again.seconds) {
      const jumps = moved > SEA.reach / 10;
      listenToShore(section, ear.x, ear.y, ear.z, wished);
      Object.assign(looked, { x: ear.x, y: ear.y, z: ear.z, since: 0 });
      if (jumps) Object.assign(coast, wished);
    }
    const go = damp(SMOOTHLY, dt);
    for (const key of KEYS) coast[key] += (wished[key] - coast[key]) * go;
    this.enclosed = enclosed;
    const { from, to, outside } = SEA.lifted;
    const kind = kindOf(heard);
    const lift = view === 'fly' ? 0 : smoothstep(from, to[kind], mph(heard)) * lerp(outside, SEA.lifted[kind], enclosed);
    this.level = coast.level + SURF.perTen * Math.log10(Math.max(now.sea, 0.1)) + lift;
    this.side = coast.east * ear.rightX + coast.south * ear.rightZ;
    this.untilHit -= dt;
    this.hits = this.untilHit < 0;
    if (this.hits) this.untilHit = lerp(SEA.hits.every[0], SEA.hits.every[1], this.any());
    return through(this.level, enclosed);
  }

  sound(ear: Ear): void {
    const { level, coast, swell, window, enclosed } = this;
    window.set(enclosed);
    const pan = toSide(this.side, enclosed);
    const loud = ear.loop(level);
    const top = airLets(coast.nearest) * SEA.edge;
    this.roar.set(loud * gainOf(SEA.roar), 1, 0, top);
    for (let k = 0; k < 2; k++) swell[k]!.set(loud * gainOf(SEA.swell), RATES[k], clamp(pan * 0.7 + (k ? APART : -APART), -0.85, 0.85), top);
    const { from, all, level: rocks } = SEA.rocks;
    this.rocks.set(loud * gainOf(rocks) * smoothstep(from, all, coast.nearest), 1, clamp(pan * 0.7, -0.8, 0.8), top);
    if (!this.hits || coast.nearest > SEA.hits.within) return;
    const { any } = this;
    const near = smoothstep(SEA.hits.within, SEA.hits.within / 3, coast.nearest);
    shoot(window.outside.context, window.outside, this.recordings.get(any() < 0.5 ? 'surf-hit-1' : 'surf-hit-2'), {
      gain: loud * gainOf(SEA.hits.louder) * near * lerp(0.5, 1, any()), rate: lerp(0.85, 1.1, any()), pan: clamp(pan * 0.6 + any() - 0.5, -0.8, 0.8), lowpass: top,
    });
  }

  dispose(): void {
    for (const layer of [this.roar, ...this.swell, this.rocks]) layer.dispose();
    this.window.dispose();
  }
}

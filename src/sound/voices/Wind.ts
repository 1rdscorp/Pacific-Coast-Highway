/** The wind: at the windows, louder with the speed and in gusts; round the edges of the cab, where it howls; and in the brush beside the road. */
import { WIND } from '../../config/voices';
import { clamp, MPS_TO_MPH, smoothstep } from '../../core/math';
import type { LoopOptions } from '../Desk';
import { blend, insideWind, outsideTyres, type Ear } from '../hearing';
import { Layer } from '../Layer';
import type { Heard, Voice, VoiceContext } from '../types';
import { wander } from '../wander';
import { kindOf, levelOf, mph, outsideAt, powerOf } from './own';
import { through, Window } from './Window';

export class Wind implements Voice {
  private readonly window: Window;
  private readonly inside: Layer;
  private readonly outside: Layer;
  private readonly brush: Layer;
  private readonly howl: Layer;
  /** Counts the seconds for the gusts. */
  private clock = 0;
  private gust = 0;
  private enclosed = 0;
  /** At the ear, dBA: at the windows as the driver hears it and as it is in the open, in the brush, and howling. */
  private readonly level = { inside: -Infinity, outside: -Infinity, brush: -Infinity, howl: -Infinity };
  private howls = 1;

  constructor({ desk, recordings }: VoiceContext) {
    const { context, buses: { wind } } = desk;
    this.window = new Window(desk);
    const layer = (name: string, into: AudioNode, has: LoopOptions = {}) => new Layer(context, into, () => recordings.get(name), has);
    this.inside = layer('wind-inside', wind);
    this.outside = layer('wind-outside', wind);
    this.brush = layer('wind-outside', this.window.outside, { filter: true });
    this.howl = layer('wind-howl', wind, { pan: true });
  }

  listen(heard: Heard, dt: number): number {
    const { vehicle, enclosed, conditions: { now }, ear, body, view } = heard;
    this.clock += dt;
    this.enclosed = enclosed;
    const kind = kindOf(heard);
    const gust = this.gust = 0.65 * wander(this.clock / WIND.seconds, 1) + 0.35 * wander((3.1 * this.clock) / WIND.seconds, 2);
    const [east, south] = now.wind;
    const blows = Math.hypot(east, south);

    // the air as the vehicle meets it: its own speed, and what the wind does along and across the road
    const share = WIND.share * (1 + WIND.gusts * gust);
    const along = vehicle.speed - share * (east * body.aheadX + south * body.aheadZ);
    const across = share * (east * body.aheadZ - south * body.aheadX);
    const air = Math.hypot(along, across) * MPS_TO_MPH;
    const flutter = WIND.flutter * gust * smoothstep(10, 40, air);
    const { level } = this;
    level.inside = insideWind(kind, air) + WIND.louder[kind] + flutter;
    level.outside = outsideAt(heard, outsideTyres(kind, mph(heard)) + WIND.behind) + flutter;

    const open = WIND.open.at5 + WIND.open.perTen * Math.log10(Math.max(blows * (1 + 0.6 * gust), 0.3) / 5);
    const { at20, perTen, most } = WIND.flying;
    const flies = view === 'fly' ? Math.min(most, at20 + perTen * Math.log10(Math.max(Math.hypot(ear.vx, ear.vy, ear.vz), 0.5) / 20)) : -Infinity;
    level.brush = through(levelOf(powerOf(open) + powerOf(flies)), enclosed);

    const fast = Math.log10(Math.max(air, 1) / 55);
    const edges = level.inside + WIND.howl[kind] + WIND.howl.perTen * fast + WIND.howl.gusts * gust;
    level.howl = blend(edges, open + WIND.howl.open + WIND.howl.gusts * gust, enclosed);
    this.howls = 1 + WIND.howl.pitch * clamp(gust + fast, -1, 1);
    const rushes = enclosed ** 2 * powerOf(level.inside) + (1 - enclosed) ** 2 * powerOf(level.outside);
    return levelOf(rushes + powerOf(level.brush) + powerOf(level.howl));
  }

  sound(ear: Ear): void {
    const { level, enclosed, gust } = this;
    this.window.set(enclosed);
    this.inside.set(ear.loop(level.inside) * enclosed, 1 + 0.08 * gust);
    this.outside.set(ear.loop(level.outside) * (1 - enclosed), 1 + 0.08 * gust);
    this.brush.set(ear.loop(level.brush - through(0, enclosed)), 1.15 + 0.15 * gust, 0, 9000);
    this.howl.set(ear.loop(level.howl), this.howls);
  }

  dispose(): void {
    for (const layer of [this.inside, this.outside, this.brush, this.howl]) layer.dispose();
    this.window.dispose();
  }
}

/** Rain: on the roof and the windshield around the driver, harder the faster one drives into it; and in the open, on the road and the brush. Under a bridge it stops. */
import { RAIN } from '../../config/sound';
import { RAINING } from '../../config/voices';
import { damp, lerp } from '../../core/math';
import { deckAbove } from '../../world/weather/shelter';
import { gainOf, type Ear } from '../hearing';
import { Layer } from '../Layer';
import type { Heard, Recordings, Voice, VoiceContext } from '../types';
import { kindOf, levelOf, mph, powerOf } from './own';
import { through, Window } from './Window';

/** Less than this is no rain, mm per hour. */
const DRY = 0.05;
/** Without a roof the drops still hit the windshield and the hood: that share of the pressure is left of the noise that they make there. */
const WINDSHIELD = 0.5;
/** What is still heard of the rain outside by somebody who stands under a bridge, dB. */
const BESIDE = -7;
/** The two sides of the roof: the same recording from two places, each half as strong. */
const HALF = Math.SQRT1_2;
const SIDES = [[0, -0.55], [0.47, 0.55]] as const;
const KINDS = ['car', 'truck'] as const;

export class Rain implements Voice {
  private readonly window: Window;
  private readonly roofs: Record<'car' | 'truck', readonly Layer[]>;
  private readonly open: Layer;
  private readonly drops: Layer;
  private kind: 'car' | 'truck' = 'car';
  private enclosed = 0;
  /** 1 under the sky, 0 under a bridge. */
  private sky = 1;
  /** On the roof and in the open, dBA at the ear. */
  private roof = -Infinity;
  private outside = -Infinity;

  constructor({ desk, recordings }: VoiceContext) {
    this.window = new Window(desk);
    const { context, buses: { road } } = desk;
    const halves = (name: string, sounds: Recordings) => SIDES.map(([begin]) => new Layer(context, road, () => sounds.get(name), { pan: true, begin }));
    this.roofs = { car: halves('rain-car', recordings), truck: halves('rain-truck', recordings) };
    this.open = new Layer(context, this.window.outside, () => recordings.get('rain-outside'));
    this.drops = new Layer(context, this.window.outside, () => recordings.get('rain-car'), { begin: 0.7 });
  }

  listen(heard: Heard, dt: number): number {
    const { conditions: { now: { rain } }, ear, enclosed, aboard, section, vehicle } = heard;
    this.enclosed = enclosed;
    this.kind = kindOf(heard);
    if (rain < DRY) {
      this.roof = this.outside = -Infinity;
      return -Infinity;
    }
    this.sky += ((deckAbove(section.road, ear.x, ear.y, ear.z) ? 0 : 1) - this.sky) * damp(RAINING.under, dt);
    const much = RAIN.perTen * Math.log10(rain / 6);
    const runsInto = 10 * Math.log10(1 + RAINING.faster[this.kind] * (mph(heard) / 55) ** 1.5);
    this.roof = RAIN[this.kind === 'truck' ? 'truck' : 'inside'] + much + runsInto + 2 * levelOf(this.sky * (vehicle.open ? WINDSHIELD * aboard : enclosed));
    this.outside = RAIN.outside + much + lerp(BESIDE, 0, this.sky);
    return levelOf(powerOf(this.roof) + powerOf(through(this.outside, enclosed)));
  }

  sound(ear: Ear): void {
    const { roofs, kind, window, enclosed } = this;
    window.set(enclosed);
    const roof = ear.loop(this.roof) * HALF;
    for (const name of KINDS) for (let k = 0; k < SIDES.length; k++) roofs[name][k]!.set(name === kind ? roof : 0, 1, SIDES[k]![1]);
    const outside = ear.loop(this.outside);
    this.open.set(outside);
    this.drops.set(outside * gainOf(RAINING.drops), 1.3);
  }

  dispose(): void {
    for (const layer of [...this.roofs.car, ...this.roofs.truck, this.open, this.drops]) layer.dispose();
    this.window.dispose();
  }
}

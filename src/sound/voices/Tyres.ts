/** The own tyres: how they roll on every kind of ground, dry and wet, and how they squeal and skid. */
import { TIRES } from '../../config/voices';
import { clamp, lerp, MPS_TO_MPH, smoothstep } from '../../core/math';
import type { TyreContact } from '../../vehicles/Vehicle';
import { coarse, glide, type LoopOptions } from '../Desk';
import { gainOf, insideTyres, outsideTyres, pan, type Ear } from '../hearing';
import { Layer } from '../Layer';
import type { Heard, Voice, VoiceContext } from '../types';
import { wander } from '../wander';
import { bare, kindOf, levelOf, lineOf, mph, outsideAt, own, powerOf } from './own';

/** The noise is played as it is at this speed, mph, and higher by this share when the speed doubles. */
const EVEN = { speed: 45, share: 0.22, least: 0.6, most: 1.35 };
/** Slower than this they do not roll, mph. */
const STANDS = 0.3;
/** Slower than this rubber only creeps, m/s. */
const CREEPS = 0.4;
/** Time constant with which the filter of the tread follows the speed, seconds. */
const FOLLOWS = 0.05;
/** The cabin takes the edge off everything that comes from below, hertz. */
const BELOW = { wet: 5000, squeal: 4500 };
const OPEN = 16000;

export class Tyres implements Voice {
  private readonly tread: BiquadFilterNode;
  private readonly layers: Record<'recorded' | 'inside' | 'outside' | 'wet' | 'loose' | 'squeal' | 'skid', Layer>;
  /** At the ear, dBA: tyres on hard ground as the driver hears them and as they are in the open, the hiss of water, loose ground, rubber that slides, and that which is locked. */
  private readonly level = { inside: -Infinity, outside: -Infinity, wet: -Infinity, loose: -Infinity, squeal: -Infinity, skid: -Infinity };
  private heard: Heard | null = null;
  private rate = 1;
  /** The same for loose ground, which also flies about under wheels that spin while the vehicle stands. */
  private looseRate = 1;
  /** Which side most of it comes from: loose ground, and rubber that slides. */
  private looseSide = 0;
  private slideSide = 0;
  /** Hertz above which loose ground gives little, and the note of the tread. */
  private top: number = TIRES.ground.gravel.top;
  private note = 0;
  /** The fastest slide, m/s, smoothed. */
  private slides = 0;

  constructor({ desk, recordings }: VoiceContext) {
    const { context, buses: { road } } = desk;
    this.tread = coarse(new BiquadFilterNode(context, { type: 'peaking', frequency: 500, gain: 0 }));
    this.tread.connect(road);
    const layer = (name: string, into: AudioNode, has: LoopOptions = {}) => new Layer(context, into, () => recordings.get(name), has);
    const moves = { pan: true, filter: true };
    this.layers = {
      recorded: layer('road-inside', this.tread), inside: layer('tires-inside', this.tread), outside: layer('tires-outside', this.tread), wet: layer('tires-wet', road, { filter: true }),
      loose: layer('gravel', road, moves), squeal: layer('tire-squeal', road, moves), skid: layer('tire-skid', road, moves),
    };
  }

  listen(heard: Heard): number {
    const { vehicle, aboard, ear } = heard;
    const speed = mph(heard);
    const line = lineOf(heard);
    const { squeal } = TIRES;
    this.heard = heard;

    // the ground under each tyre, as power compared with that of dry asphalt under all of them
    const { rolling: tyres } = vehicle;
    const share = 1 / tyres.length;
    let [hardIn, hardOut, wet, loose, tops, looseSide] = [0, 0, 0, 0, 0, 0];
    let [rubber, locked, slideSide, slides, fastest] = [0, 0, 0, 0, speed];
    for (const t of tyres) {
      if (!t.touching) continue;
      const ground = TIRES.ground[t.surface];
      const side = clamp((t.x - ear.x) * ear.rightX + (t.z - ear.z) * ear.rightZ, -1, 1);
      if (ground.loose) {
        const turns = Math.max(t.speed, t.slide) * MPS_TO_MPH;
        if (turns < STANDS) continue;
        // wheels that slide or spin throw stones about
        const crunches = share * powerOf(lerp(ground.outside, ground.inside, aboard) + TIRES.loosePerTen * Math.log10(turns / 55)) * (1 + t.slide);
        fastest = Math.max(fastest, turns);
        loose += crunches;
        tops += crunches * ground.top;
        looseSide += crunches * side;
        continue;
      }
      hardIn += share * powerOf(ground.inside);
      hardOut += share * powerOf(ground.outside);
      const film = t.wet ?? 0;
      wet += share * film * powerOf(TIRES.wet.perTen * Math.log10(1 + (t.water ?? 0) / TIRES.wet.water));
      const slid = share * (1 - film) ** 2 * slideOf(t); // on water rubber does not squeal
      const skids = slid * smoothstep(squeal.locked[0], squeal.locked[1], t.slide / Math.max(t.speed, 1));
      rubber += slid - skids;
      locked += skids;
      slideSide += slid * side;
      slides = Math.max(slides, (1 - film) * t.slide);
    }

    const { level } = this;
    const patch = speed > STANDS ? TIRES.patches.change * wander(this.along(heard) / TIRES.patches.meters) : -Infinity;
    const inside = insideTyres(line, speed) + patch;
    const open = outsideTyres(line, speed) + TIRES.tread[line].louder + patch;
    level.inside = inside + levelOf(hardIn);
    level.outside = outsideAt(heard, open) + levelOf(hardOut);
    level.wet = own(heard, inside + TIRES.wet.inside, open + TIRES.wet.outside) + levelOf(wet);
    level.loose = own(heard, insideTyres(line, 55), outsideTyres(line, 55)) + levelOf(loose);
    const shrill = own(heard, vehicle.open ? squeal.open : squeal.inside, squeal.outside);
    level.squeal = shrill + levelOf(rubber);
    level.skid = shrill + levelOf(locked);

    this.rate = rateAt(speed);
    this.looseRate = rateAt(fastest);
    if (loose > 0) this.top = tops / loose;
    this.looseSide = loose > 0 ? looseSide / loose : 0;
    this.slideSide = rubber + locked > 0 ? slideSide / (rubber + locked) : this.slideSide;
    this.slides += (slides - this.slides) * 0.2;
    this.note = Math.abs(vehicle.speed) * TIRES.tread[line].perMeter;
    const hard = aboard ** 2 * powerOf(level.inside) + (1 - aboard) ** 2 * powerOf(level.outside);
    return levelOf(hard + powerOf(level.wet) + powerOf(level.loose) + powerOf(level.squeal) + powerOf(level.skid));
  }

  sound(ear: Ear): void {
    const { layers, level, heard, tread } = this;
    if (!heard) return;
    const { enclosed, aboard } = heard;
    const truck = kindOf(heard) === 'truck';
    const now = tread.context.currentTime;
    const { stands, narrow } = TIRES.tread[lineOf(heard)];
    glide(tread.frequency, clamp(this.note, 60, 4000), now, FOLLOWS);
    glide(tread.gain, stands * smoothstep(80, 250, this.note), now, FOLLOWS);
    glide(tread.Q, narrow, now, FOLLOWS);
    const rate = this.rate * (truck ? TIRES.truckRate : 1);
    const inside = ear.loop(level.inside);
    layers.recorded.set(inside * enclosed * gainOf(TIRES.recorded), rate);
    layers.inside.set(inside * enclosed * gainOf(TIRES.made), rate);
    layers.outside.set(Math.hypot(inside * bare(heard), ear.loop(level.outside) * (1 - aboard)), rate);
    layers.wet.set(ear.loop(level.wet), rate, 0, lerp(OPEN, BELOW.wet, enclosed));
    layers.loose.set(ear.loop(level.loose), clamp(this.looseRate * (truck ? TIRES.truckRate : 1), 0.7, 1.2), pan(this.looseSide, enclosed), this.top * lerp(1, 0.45, enclosed));
    const { pitch, all, truck: lower } = TIRES.squeal;
    const high = lerp(pitch[0], pitch[1], clamp(this.slides / (all * 3), 0, 1)) * (truck ? lower : 1);
    const side = pan(this.slideSide, enclosed);
    layers.squeal.set(ear.loop(level.squeal), high, side, lerp(OPEN, BELOW.squeal, enclosed));
    layers.skid.set(ear.loop(level.skid), high, side, lerp(OPEN, BELOW.squeal, enclosed));
  }

  /** Metres along the road, or along the map where there is none. */
  private along({ section, body }: Heard): number {
    return section.road.locate(body.x, body.z)?.s ?? body.x + body.z;
  }

  dispose(): void {
    for (const layer of Object.values(this.layers)) layer.dispose();
    this.tread.disconnect();
  }
}

/** How much faster or slower the noise of tyres is played at so many mph. */
const rateAt = (speed: number): number => clamp(1 + EVEN.share * Math.log2(Math.max(speed, 5) / EVEN.speed), EVEN.least, EVEN.most);

/** How loud the rubber of a tyre is while it slides: power compared with a slide of 3 m/s. */
function slideOf({ slide }: TyreContact): number {
  if (slide < CREEPS) return 0;
  const { from, all, at, perTen } = TIRES.squeal;
  return smoothstep(from, all, slide) * powerOf(perTen * Math.log10(slide / at));
}

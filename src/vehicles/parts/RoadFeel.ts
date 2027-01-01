/**
 * What shakes the steering wheel besides the forces of the front tyres (SteeringFeel.ts): the double yellow line, loose ground, tyres that slide, anti-lock brakes, and a trace of the grain, the cracks
 * and the patches of the road. On smooth asphalt it nearly keeps still, and standing still it does, so that it means something when it does not.
 *
 * The road is smooth for the physics engine, as its surface comes from a map with a point every few metres. So its unevenness is made up here. It belongs to the way that a wheel has rolled and not to
 * the clock: the faster one drives the quicker it follows, as on a real road, and whoever stands still feels nothing.
 */
import { PHYSICS } from '../../config/physics';
import { smoothstep } from '../../core/math';
import type { Wheel } from './Wheel';

/** N m at the rim: how much of it this vehicle lets through. `loose`: of what loose ground does, as a share. Tyres that feel every stone by themselves need less of it. */
export interface RoadNumbers { road: number; loose?: number }
/** What there is to feel of the rest of the vehicle. */
export interface Machine { abs(): boolean }

const { shakes: SHAKES } = PHYSICS.rim;
const DT = 1 / PHYSICS.world.ticksPerSecond;

/** -1 to 1, always the same for the same number. */
function chance(k: number, of: number): number {
  let h = Math.imul(k ^ (of * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 31 - 1;
}
/** Runs smoothly through one of those numbers at every whole place. */
function uneven(at: number, of: number): number {
  const k = Math.floor(at), f = at - k;
  return chance(k, of) + (chance(k + 1, of) - chance(k, of)) * f * f * (3 - 2 * f);
}

export class RoadFeel {
  /** How far each wheel has rolled, metres. */
  private readonly ways: number[];
  private turned = 0;
  private knocks = 0;
  private dents = 0;

  constructor(private readonly n: RoadNumbers, private readonly wheels: readonly Wheel[], private readonly machine: Machine, private readonly random = Math.random) {
    this.ways = wheels.map((_, k) => 1000 * k);
  }

  /** N m at the rim for this tick, to the right. */
  tick(): number {
    const { n, wheels, ways, machine, random } = this;
    const { bumps, cracks, loose, slides, abs, line } = SHAKES;
    let sum = 0, load = 0, rough = 0, slide = 0, fast = 0, onLine = 0;
    for (const [k, w] of wheels.entries()) {
      const v = Math.abs(w.vx);
      const way = (ways[k] = ways[k]! + v * DT);
      if (!w.touching || w.load <= 0) continue;
      fast = Math.max(fast, v);
      load += w.load;
      const side = k % 2 ? -1 : 1;
      const rolls = smoothstep(...bumps.between, v) * side;
      // what would come faster than the wheel is told about it is left out: it would come out as something else
      for (const [length, share] of bumps.lengths) sum += n.road * share * uneven(way / length, 2 * k + length) * rolls * (1 - smoothstep(bumps.most * 0.6, bumps.most, v / length));
      const patch = Math.floor(way / cracks.every);
      const past = way - (patch + 0.5 + 0.4 * chance(patch, 31 + k)) * cracks.every;
      const long = Math.max(cracks.length, v * cracks.seconds);
      if (chance(patch, 17 + k) < 2 * cracks.share - 1 && past > 0 && past < long) sum += n.road * cracks.hard * chance(patch, 5 + k) * Math.sin((Math.PI * past) / long) * Math.abs(rolls);
      const ground = PHYSICS.surfaces[w.surface].bumps;
      rough += w.load * smoothstep(...loose.bumps, ground) * smoothstep(...loose.between, v);
      if (w.fromMiddle !== null && Math.abs(w.fromMiddle) < line.aside + w.spec.width / 2) onLine = Math.max(onLine, v);
      slide = Math.max(slide, smoothstep(...slides.from, w.slip) * smoothstep(...slides.between, v));
    }
    if (load > 0) sum += (rough / load) * loose.most * (n.loose ?? 1) * (random() * 2 - 1);
    // rubber that slides hangs on and lets go, again and again
    this.turned += DT * slides.times * (1 + 0.3 * random());
    sum += slides.most * slide * Math.sin(2 * Math.PI * this.turned);
    if (machine.abs() && fast > 1) {
      this.knocks += DT * abs.times;
      sum += this.knocks % 1 < 0.5 ? abs.hard : -abs.hard;
    }
    if (onLine > 0) {
      this.dents += DT * Math.min(line.times, onLine / line.every);
      sum += line.most * smoothstep(...line.between, onLine) * Math.sin(2 * Math.PI * this.dents);
    }
    return sum;
  }
}

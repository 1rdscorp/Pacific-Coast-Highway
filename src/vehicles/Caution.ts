/**
 * How careful auto-drive has to be. On a wet road it goes slower, and it never goes faster than it can see and stop: in fog, and at night in the light of its
 * own lamps. When it has to slow down for that it does so as gently as for a bend. Nobody stamps on the brake because it begins to rain.
 */
import type { Conditions } from '../conditions/Conditions';
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import type { Manner } from './Autopilot';
import type { Outside } from './Vehicle';

type Weather = Pick<Conditions, 'wet' | 'sight' | 'lux'>;

/** Speeds for which the settings say how much slower it goes on a wet road, m/s: 20 and 50 mph. */
const SLOW = 9;
const FAST = 22;
/** How far one sees something without lights by daylight, dusk or the moon, metres: at one lux, which grows with the square root of the light; and at least. */
const BY_ONE_LUX = 126;
const AT_LEAST = 15;
/** Lamps shine through air in which one sees as far as the first of these by day, metres. In air of the second it is fog to them. */
const CLEAR = 1000;
const FOG = 300;

/** How far the road is from the grip of a dry one to that of a wet one, 0 to 1. */
const slippery = ({ wet }: Weather): number => Math.min(1, wet / PHYSICS.water.soon);

export class Caution {
  /** How wet the road is to this driver, 0 to 1, and the speed from which it can stop within what it sees, m/s. */
  private wet = 0;
  private stops = Infinity;
  /** It has just taken the wheel, of a vehicle that goes this fast, m/s. */
  private fresh = false;
  private speed = 0;

  constructor(private readonly n: Pick<Manner, 'wet' | 'sight' | 'braking'>) {}

  /** Somebody else has been driving, and perhaps much faster than it did the last time. It slows down from the speed that it finds. */
  begin(): void {
    this.fresh = true;
    this.stops = Infinity;
  }

  /** Once per frame: what it is like outside, how high the vehicle is above the sea, how fast it goes, and which lamps are on. */
  look(dt: number, weather: Weather, height: number, speed: number, headlights: Outside['headlights']): void {
    const { reacts, brakes } = this.n.sight;
    const wet = slippery(weather);
    const step = this.fresh ? 1 : dt / this.n.wet.notices;
    this.wet += clamp(wet - this.wet, -step, step);
    this.speed = speed;
    const slows = lerp(brakes.dry, brakes.wet, wet);
    const stops = slows * (Math.sqrt(reacts ** 2 + (2 * this.sees(weather, height, headlights)) / slows) - reacts);
    // whoever is slower than that already need not slow down
    this.stops = speed > stops ? Math.max(stops, Math.min(this.stops, speed) - this.n.braking * dt) : stops;
  }

  /** How far ahead something without lights shows, metres. */
  sees(weather: Weather, height: number, headlights: Outside['headlights']): number {
    const { low, high, murky } = this.n.sight;
    const air = weather.sight(height);
    const daylight = Math.max(AT_LEAST, BY_ONE_LUX * Math.sqrt(weather.lux(height)));
    // a wet road throws the light of the lamps away, and fog throws it back at the driver: high beams are no help there
    const fog = clamp((CLEAR - air) / (CLEAR - FOG), 0, 1);
    const reach = headlights === 'off' ? 0 : headlights === 'high' ? lerp(high, low, fog) : low;
    return Math.min(air, Math.max(daylight, reach * lerp(1, murky, Math.max(fog, slippery(weather)))));
  }

  /** The most it drives where it would go at `planned` on a dry road on a clear day, m/s. */
  most(planned: number): number {
    const { slow, fast } = this.n.wet;
    const share = lerp(slow, fast, clamp((planned - SLOW) / (FAST - SLOW), 0, 1));
    if (this.fresh) { // it sees at once how wet the road is. Where that asks for less than the speed that it finds, it gets there bit by bit all the same
      this.wet = clamp((1 - this.speed / Math.max(planned, 1)) / Math.max(1 - share, 1e-3), 0, this.wet);
      this.fresh = false;
    }
    return Math.min(this.stops, planned * lerp(1, share, this.wet));
  }
}

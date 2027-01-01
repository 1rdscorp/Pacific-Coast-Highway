/**
 * How much a tyre marks the ground, raises dust and smokes, and how much its brake smokes. The numbers to tune are all in this file.
 *
 * What matters most is `slide`, the speed at which the rubber slides over the ground, m/s. A rolling tyre stays below 0.1
 * and below 0.5 in ordinary bends. Braking hard with ABS makes short bursts of 1 to 4. For a locked wheel it is the speed
 * of the car. On wet ground there is neither rubber nor smoke nor dust: water cools the tyre and carries the rest away. Ruts there are all the same.
 */
import { clamp, lerp, smoothstep } from '../core/math';
import type { Surface } from '../map/types';
import type { TyreContact } from '../vehicles/Vehicle';
import { LOOK as ROAD } from '../world/road/roadLook';
import { SCANS } from '../world/terrain/groundLook';

type Colour = readonly number[];
const mix = (a: Colour, b: Colour, t: number): Colour => a.map((v, k) => lerp(v, b[k]!, t));

/** Hard ground takes rubber: 1 is asphalt. */
const HARD: Partial<Record<Surface, number>> = { asphalt: 1, concrete: 1, rock: 0.4 };
/** Loose ground takes ruts and gives off dust, each compared with the best there is. Its colour is that of the ground itself. */
const LOOSE: Partial<Record<Surface, { ruts: number; dusty: number; colour: Colour }>> = {
  packed: { ruts: 0.25, dusty: 1.1, colour: ROAD.track.colour },
  gravel: { ruts: 0.8, dusty: 1, colour: ROAD.gravel.colour },
  dirt: { ruts: 1, dusty: 1.3, colour: SCANS.earth.paint },
  sand: { ruts: 1, dusty: 0.7, colour: SCANS.sand.paint },
  grass: { ruts: 0.7, dusty: 0.22, colour: mix(SCANS.drygrass.paint, SCANS.earth.paint, 0.5) },
};
export const isLoose = (s: Surface): boolean => s in LOOSE;
/** In a creek, and not in a puddle: the water stands deeper than this, millimetres. */
const CREEK = 30;
export const wades = ({ water = 0 }: TyreContact): boolean => water > CREEK;

/** Rubber starts to come off at the first sliding speed and does so freely at the second, m/s. */
const RUBS_OFF = [0.6, 1.8] as const;
/** The same for ruts in loose ground. */
const DIGS_IN = [0.8, 5] as const;
/**
 * How dark a mark gets depends on the rubber left on each metre: 1 for a locked wheel that carries NORMAL_PRESS (newtons
 * per metre of tread, a parked car), but only about 0.2 when ABS lets it slide a fifth of the way. The mark is
 * 1 - exp(-DEPOSIT * rubber ^ SHOWS) strong. A bigger SHOWS hides the faint ones.
 */
const DEPOSIT = 3;
const SHOWS = 1.15;
const NORMAL_PRESS = 18500;
/** Truck tyres press several times harder, but their rubber wears more slowly: more than this many NORMAL_PRESS leave no more. */
const MOST_PRESS = 2;

/** Dust from a rolling tyre is 1 at 20 m/s (45 mph) and grows with this power of the speed. */
const ROLLING_POWER = 1.3;
/** Dust from sliding or spinning: this much for every m/s above the first number. */
const SLIDING = { from: 0.6, perMetre: 0.09 };
const MOST_DUST = 1.8;
/** Tyre smoke starts at the first sliding speed and is as thick as it gets at the second, m/s. */
const SMOKES = [6, 15] as const;
/** Newtons on one tyre of a parked car. */
const NORMAL_LOAD = 4000;
/** A brake begins to smoke when its drum is this hot, and smokes as much as it ever does at the second temperature, degrees Fahrenheit. */
const BRAKE_SMOKES = [600, 900] as const;

/** What is left of dust, smoke and dark rubber on ground that is getting wet. */
const dryness = (t: TyreContact): number => 1 - (t.wet ?? 0);

/** Newtons on a single tyre: a pair of them shares the load. */
const onOne = (t: TyreContact): number => (t.dual ? t.load / 2 : t.load);

/** How strongly the tyre marks the ground at the moment, 0 to 1. In a creek it leaves nothing. */
export function markStrength(t: TyreContact): number {
  if (!t.touching || wades(t)) return 0;
  const loose = LOOSE[t.surface];
  if (loose) return loose.ruts * smoothstep(DIGS_IN[0], DIGS_IN[1], t.slide);
  const rubber = Math.min(MOST_PRESS, onOne(t) / (t.width * NORMAL_PRESS)) * (t.slide / Math.max(t.speed, 0.5));
  return dryness(t) * (HARD[t.surface] ?? 0) * smoothstep(RUBS_OFF[0], RUBS_OFF[1], t.slide) * (1 - Math.exp(-DEPOSIT * rubber ** SHOWS));
}

/** How much dust the tyre raises: 1 is a car's tyre rolling over gravel at 45 mph. */
export function dustAmount(t: TyreContact): number {
  const loose = LOOSE[t.surface];
  if (!t.touching || !loose) return 0;
  const sliding = SLIDING.perMetre * Math.max(0, t.slide - SLIDING.from);
  return dryness(t) * Math.min(MOST_DUST, loose.dusty * ((t.speed / 20) ** ROLLING_POWER + sliding) * press(t));
}

/** How much smoke the tyre gives off once it is hot. */
export function smokeAmount(t: TyreContact): number {
  if (!t.touching || !HARD[t.surface]) return 0;
  return dryness(t) * smoothstep(SMOKES[0], SMOKES[1], t.slide) * press(t);
}

const press = (t: TyreContact): number => clamp(Math.sqrt(onOne(t) / NORMAL_LOAD), 0.3, 1.6);

/** How much smoke comes from an overheated brake, 0 to 1. One that is merely warm does not smoke. */
export function brakeSmoke(t: TyreContact): number {
  const [from, to] = BRAKE_SMOKES;
  return t.touching && t.heat ? clamp((t.heat - from) / (to - from), 0, 1) : 0;
}

/** Fine dust is much paler than the ground it comes from: brighter by this factor, then this share of the way to `powder`. */
const PALER = { brighter: 1.35, share: 0.5, powder: [0.48, 0.43, 0.34] };
const SMOKE_COLOUR: Colour = [0.72, 0.73, 0.75];
/** Thin smoke of glowing brake linings looks bluish. */
export const BRAKE_COLOUR: Colour = [0.55, 0.62, 0.73];
const DUST_COLOURS = new Map(Object.entries(LOOSE).map(([surface, { colour }]) =>
  [surface, mix(colour.map((v) => v * PALER.brighter), PALER.powder, PALER.share)]));

/** Share of light thrown back by what a tyre stirs up on this ground: dust, or smoke. */
export const cloudColour = (s: Surface): Colour => DUST_COLOURS.get(s) ?? SMOKE_COLOUR;

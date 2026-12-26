/**
 * What it is like outside at this moment: the clock, sun and moon, the weather, and how wet the road is. There is one of these for the whole
 * game. It outlives the scenery, which is made afresh when the picture quality changes. Sky, sea, road, rain, lamps, tires and auto-drive all look here, and
 * nobody but the game itself changes it.
 */
import { CHANGES, DATE, WEATHERS, type Weather, type WeatherName } from '../config/conditions';
import { clamp, lerp } from '../core/math';
import type { Place } from '../map/types';
import type { FogBank } from '../world/atmosphere/FogBank';
import { airLoss, beamShare, daylight, deck, moonlight, SHOWN, STARS, throughLayers, visibility } from './brightness';
import { moonAt, moonStrength, sunAt, type Direction, type Spot } from './sunPath';

/** A weather in which every number can change. */
type Changing = { -readonly [K in keyof Weather]: Weather[K] };

/** On the map, metres. */
interface Here { x: number; z: number }
/** The middle of this coast, for as long as there is no map that tells where it is. */
const COAST: Place = { latitude: 36.4, longitude: -121.9 };
/** A place on the day of the drive, for the formulas of sunPath.ts. */
export const onTheDay = ({ latitude, longitude }: Place): Spot => ({ latitude, longitude, day: DATE.day, clocks: DATE.clocks });

const DAY = 24;
/** Without a map the fog is the same everywhere: so many metres below its top it has no more edge. */
const FOG_EDGE = 10;
const around = (hours: number): number => ((hours % DAY) + DAY) % DAY;

export class Conditions {
  /** Local time, hours from 0 to 24. */
  clock: number = CHANGES.clock;
  /** Hours that go by on that clock in one real hour: 1 is real time, 0 stands still. */
  pace = 1;
  /** The weather that was chosen, and what it is like right now: after a change it takes a while to come. */
  weather: WeatherName;
  readonly now: Changing;
  /** Where on earth that is, with the towns nearby. The map tells it: see `moveTo`. */
  place = COAST;
  /** The same for whoever asks where sun, moon and stars stand. */
  spot = onTheDay(COAST);
  /** Towards the sun and the moon, one unit long: x east, y up, z south. They may be below the horizon. */
  readonly sun: Direction = { x: 0, y: 1, z: 0 };
  readonly moon: Direction = { x: 0, y: 1, z: 0 };
  /** The light of the moon compared with that of a full moon. */
  readonly moonStrength = moonStrength(DATE.moon);
  /** How wet the road is, from dry to a film of water on all of it, and how full its hollows are, both 0 to 1. */
  wet = 0;
  puddles = 0;
  /** The bank of fog over this map, once there is one. World.ts sets it. */
  bank: Pick<FogBank, 'above' | 'lossAt' | 'thickest'> | null = null;
  /** Where the player's vehicle is. Light and sight are asked for there, unless somebody wants to know about another place. */
  here: Here | null = null;
  /** Counts up whenever something jumps instead of changing bit by bit: whoever remembers the frames before has to begin afresh. */
  jumps = 0;
  private from: Weather;
  /** Share of the time that the new weather needs to come. */
  private share = 1;

  constructor(weather: WeatherName = 'clear', clock: number = CHANGES.clock) {
    this.weather = weather;
    this.from = WEATHERS[weather];
    this.now = { ...this.from };
    this.setTime(clock);
    this.settle();
  }

  /** Rain falling on the road right now, 0 to 1: 1 is a downpour of 20 mm per hour. */
  get raining(): number {
    return clamp(Math.sqrt(this.now.rain / 20), 0, 1);
  }

  /** Light on level ground, from the sun, the moon and the whole sky, lux: 100,000 on a summer noon, 0.1 on a night with a bright moon. `height` is that of the ground, metres. */
  lux(height = 50, at = this.here): number {
    const { sun, moon, stars } = this.arriving(height, at);
    return sun + moon + stars;
  }

  /** The same as it is in the picture, where nights are brighter than they are (SHOWN). Eyes get used to that. */
  luxShown(height = 50, at = this.here): number {
    const { sun, moon, stars } = this.arriving(height, at);
    return sun + moon * SHOWN.moon + stars * SHOWN.stars;
  }

  /** Share of the sky that clouds and fog hide from somebody at this height above the sea, 0 to 1. */
  hidden(height = 50, at = this.here): number {
    return 1 - (1 - deck(this.now.clouds)) * Math.exp(-this.fogAbove(height, at));
  }

  /** How thick the fog above this height is, as an optical depth. */
  private fogAbove(height: number, at: Here | null): number {
    const { now, bank } = this;
    return bank && at ? bank.above(at.x, height, at.z) : now.fog * Math.max(0, now.fogTop - height);
  }

  private arriving(height: number, at: Here | null): { sun: number; moon: number; stars: number } {
    const { sun, moon, now } = this;
    const fogDepth = this.fogAbove(height, at);
    const below = (light: number, up: number) => {
      const straight = light * beamShare(up);
      return throughLayers(straight, light - straight, up, now, fogDepth).all;
    };
    return {
      sun: below(daylight(Math.asin(sun.y)), sun.y), moon: below(moonlight(Math.asin(moon.y), this.moonStrength) - STARS, moon.y),
      stars: below(STARS, 0), // they stand all over the sky
    };
  }

  /** Light that haze, rain and fog take away at this height above the sea, per meter. */
  loss(height: number, at = this.here): number {
    const { now, bank } = this;
    return airLoss(now, height) + (bank && at ? bank.lossAt(at.x, height, at.z) : this.evenFog(height));
  }

  /** How far one sees from this height above the sea, meters: in fog no further than its thickest part around there allows. */
  sight(height: number, at = this.here): number {
    const { now, bank } = this;
    return visibility(airLoss(now, height) + (bank && at ? bank.thickest(at.x, height, at.z) : this.evenFog(height)));
  }

  private evenFog(height: number): number {
    return this.now.fog * clamp((this.now.fogTop - height) / FOG_EDGE, 0, 1);
  }

  /** To the coast of another map, where the sun rises and sets at other times. */
  moveTo(place: Place): void {
    this.place = place;
    this.spot = onTheDay(place);
    this.jumps++;
    this.look();
  }

  /** Sets the clock, hours. */
  setTime(hours: number): void {
    this.clock = around(hours);
    this.jumps++;
    this.look();
  }

  /** The weather that was chosen is not there yet: it comes bit by bit while time goes by. */
  get coming(): boolean {
    return this.share < 1;
  }

  /** Another weather. It comes bit by bit, or is there `atOnce`, with a road that has long been wet or dry. */
  setWeather(name: WeatherName, atOnce = false): void {
    if (name !== this.weather) {
      this.from = { ...this.now };
      this.share = alike(this.now, WEATHERS[name]) ? 1 : 0; // whoever takes back a choice at once has nothing to wait for
      this.weather = name;
    }
    if (atOnce) this.settle();
  }

  /** A new drive begins: the chosen weather is there, and has been for long. If that is so already, nothing jumps. */
  begin(): void {
    const { wet, puddles } = this.lasting;
    if (this.coming || wet !== this.wet || puddles !== this.puddles) this.settle();
  }

  private settle(): void {
    this.share = 1;
    this.blend();
    Object.assign(this, this.lasting);
    this.jumps++;
  }

  /** How wet the road gets in the chosen weather if that lasts. */
  private get lasting(): { wet: number; puddles: number } {
    const { rain, damp } = WEATHERS[this.weather];
    return { wet: rain > 0 ? 1 : damp, puddles: clamp(rain / CHANGES.puddles.rain, 0, 1) };
  }

  /** Once per frame, while time goes by. */
  update(dt: number): void {
    this.clock = around(this.clock + (this.pace * dt) / 3600);
    this.look();
    if (this.share < 1) {
      this.share = Math.min(1, this.share + dt / CHANGES.weather);
      this.blend();
    }
    const { rain, damp } = this.now;
    const { wetting, drying, dampening, puddles } = CHANGES;
    if (rain > 0.05) this.wet = Math.min(1, this.wet + (dt / wetting) * (rain / 5));
    else this.wet = this.wet > damp ? Math.max(damp, this.wet - dt / drying) : Math.min(damp, this.wet + (dt / dampening) * damp);
    const full = this.wet >= 1 ? clamp(rain / puddles.rain, 0, 1) : 0; // the road drinks first
    this.puddles = full > this.puddles ? Math.min(full, this.puddles + dt / puddles.grow) : Math.max(full, this.puddles - dt / puddles.drain);
  }

  private look(): void {
    sunAt(this.spot, this.clock, this.sun);
    moonAt(this.spot, this.clock, DATE.moon, this.moon);
  }

  /** Every number on its way from the old weather to the new one. They go fast at first, so that one soon sees that something happens, and slower towards the end. */
  private blend(): void {
    const { now, from, share } = this;
    const to = WEATHERS[this.weather];
    const come = 1 - (1 - share) ** 2;
    for (const key of Object.keys(to) as (keyof Weather)[]) {
      if (key === 'wind') now.wind = share < 1 ? [lerp(from.wind[0], to.wind[0], come), lerp(from.wind[1], to.wind[1], come)] : to.wind;
      else now[key] = share < 1 ? lerp(from[key], to[key], come) : to[key];
    }
  }
}

/** Whether two weathers are the same in every number. */
const alike = (a: Weather, b: Weather): boolean => (Object.keys(b) as (keyof Weather)[]).every((key) => String(a[key]) === String(b[key]));

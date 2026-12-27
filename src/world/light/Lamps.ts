/**
 * All lamps that shine at this moment. Whoever has one, the player's vehicle or a barricade, hands it in once per frame, and this puts the nearest of them
 * into the numbers that all shaders share (lampShader.ts).
 *
 * How bright a lamp looks depends on what eyes are used to (Atmosphere.units). But a screen cannot show a hill in moonlight and a road in headlights side by
 * side as eyes see them. So the light of lamps is never counted for more than eyes would that look at a lit road. With high beams in fog they look at a white
 * wall instead, and get used to that too: everything else is darker then, and one still sees the road through it, but not as well as with low beams.
 */
import * as THREE from 'three';
import type { Conditions } from '../../conditions/Conditions';
import type { GraphicsPreset } from '../../config/graphics';
import { lerp, smoothstep } from '../../core/math';
import type { BodyLamps, LampKind } from '../../vehicles/BodyLamps';
import { candelaOf, DAYTIME, isSignal, signalCandela } from '../../vehicles/BodyLamps';
import { dimDashboards } from '../../vehicles/cockpit/glow';
import { blinks, type Vehicle } from '../../vehicles/Vehicle';
import type { Atmosphere } from '../atmosphere/Atmosphere';
import type { ViewInfo } from '../context';
import { HEADLIGHT, LampList, type SeenLamp } from './LampList';
import { LampShadows, noLampShadow } from './LampShadows';
import { Glints } from './Glints';
import { counts, eye, GLOWS, lampValues, PAIRS, ROWS } from './lampShader';
import { LampSpots } from './LampSpots';

/** One lux of lamp light, or one candela per square metre of something that it lights, is never more than this in the units of the game. */
const MOST = 0.2;
/**
 * High beams in fog: light that the fog throws back at the driver, in lux for each unit of light that it takes away per metre, if the eyes are one metre beside
 * the axis of the lamps; it is less the further away they are, but they count as no closer than `least`. So much of it halves what the light of lamps counts for:
 * eyes that look at a road in low beams are used to that much.
 */
const WALL = { lux: 12, least: 0.3, halves: 0.22 };
/** By day nobody sees the light of headlights: it fades out between so many lux of daylight. */
const DAYLIGHT = [6000, 20_000] as const;
/** Glare is as strong as it gets below so many lux, and as weak above the second number. */
const DAZZLES = [3, 3000] as const;
/** Share of the light that glass beads in the lines on the road still throw back when water stands on them. The raised amber reflectors lose nothing. */
const WET_BEADS = 0.25;
/** A lamp that is too weak to be seen on anything is left out: its light at one metre, units. */
const LEAST = 1e-3;

/**
 * Colours of light: a white LED of 5,500 kelvin, red and amber ones. The brightness of the white one is 1. Red light that looks as bright to the eye would
 * need 4.7 times as much of the red of a screen, and everything in it would burn out. So on the road red and amber are shown weaker than they are. The more
 * light there is, the yellower the picture shows amber. Turn signals are the strongest amber lamps, so theirs has less green and is weaker still: `signal`.
 */
export const LAMP_COLOURS = { white: [1.1, 0.99, 0.82], red: [1.1, 0.015, 0.01], amber: [1.5, 0.45, 0.02], signal: [1.1, 0.26, 0.01] } as const;
export type LampColour = readonly [red: number, green: number, blue: number];

/** How far lamps light anything, metres: headlights, and the others by what they give. */
export const REACH = { headlight: 600, brakelight: 18, taillight: 10, reverselight: 26, signal: 20 };
/** How narrow the light of a lens is, and what lies nearer than this behind it is the bodywork around it, metres. */
export const NARROW = { brakelight: 7, taillight: 7, reverselight: 2.5, signal: 7 };
export const CLEAR = 0.3;
/**
 * The law wants 8 lux on every spot of a license plate. The lamp for it is this far from the middle of its upper edge, metres, and nobody sees its light
 * further away.
 */
const OVER_PLATE = { at: new THREE.Vector3(0, 0.03, -0.07), reach: 0.32, candela: 0.2 };
const DOWN = new THREE.Vector3(0, -1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);
/**
 * How narrow each kind of lens looks: marker lamps are made to be seen from the side, too, but 20 degrees above its axis a reverse lamp has less than half of
 * its light. A turn signal on the side of a vehicle can be seen from nearly everywhere beside it.
 */
export const LENS_NARROW: Record<LampKind, number> = { headlight: 14, taillight: 4, markerlight: 3, brakelight: 8, reverselight: 14, indicator_left: 14, indicator_right: 14 };
export const NARROW_ASIDE = 1;
/**
 * All the light of a turn signal in the place of its small lens would be a yellow point. So its glare is spread as if half its lens were at least so wide, metres, and has only
 * this share of its light: with all of it the hazard lights would hide half of the car from whoever drives behind it at night.
 */
export const SOFT = { half: 0.18, share: 0.6 };
export const LENS_COLOURS: Record<LampKind, LampColour> = {
  headlight: LAMP_COLOURS.white, taillight: LAMP_COLOURS.red, markerlight: LAMP_COLOURS.amber, brakelight: LAMP_COLOURS.red, reverselight: LAMP_COLOURS.white,
  indicator_left: LAMP_COLOURS.signal, indicator_right: LAMP_COLOURS.signal,
};
/** Frames in which the points of light are drawn even if there are none, so that their shader is ready. */
const WARM_UP = 3;

/** Two headlights, in the axes of the scene. */
export interface HeadlightPair {
  middle: THREE.Vector3;
  aside: THREE.Vector3;
  ahead: THREE.Vector3;
  /** Half the distance between them, metres; how far they are lit, and the share of the high beam, both 0 to 1. */
  half: number;
  lit: number;
  high: number;
  colour: LampColour;
}
/** Another lamp, or two that count as one. `narrow` 0 shines all round. */
export interface Glow {
  from: THREE.Vector3;
  to: THREE.Vector3;
  facing: THREE.Vector3;
  narrow: number;
  clear: number;
  reach: number;
  candela: number;
  colour: LampColour;
}

export class Lamps {
  /** One lux or one candela per square metre of lamp light in the units of the game, now. Ask for it in every frame. */
  unit = 0;
  /** Lamps as one sees them. */
  readonly seen = new LampList();
  /** Reflectors that are too small to be seen from afar. Whoever puts some up adds them once. */
  readonly glints: Glints;
  /** 0 by day, 1 when it is so dark that every lamp dazzles. */
  dark = 0;
  /** So many times brighter than it is painted is what the headlights light: 1 while there are none. */
  held = 1;
  /** What is left of the light that lamps throw on things, 0 by day. */
  private night = 0;
  private readonly pairs: HeadlightPair[] = [];
  private readonly glows: Glow[] = [];
  private high = 0;
  /** Eyes of the player's driver, in the scene. */
  private readonly driver = new THREE.Vector3();
  private readonly spots: LampSpots;
  private warm = WARM_UP;

  constructor(scene: THREE.Scene, root: THREE.Object3D, private readonly atmosphere: Atmosphere, private readonly conditions: Conditions, preset: GraphicsPreset) {
    this.spots = new LampSpots(scene, this.seen);
    this.glints = new Glints(root);
    counts.set([0, 0, preset.lamps.both ** 2, 1]);
  }

  /** At the beginning of a frame, when the atmosphere knows its light. */
  begin(): void {
    this.pairs.length = this.glows.length = 0;
    const plain = this.atmosphere.units(1);
    this.unit = plain / (1 + (plain / MOST) * (1 + this.atmosphere.usedTo / WALL.halves));
    const lux = this.conditions.lux();
    this.night = 1 - smoothstep(DAYLIGHT[0], DAYLIGHT[1], lux);
    this.dark = 1 - smoothstep(Math.log(DAZZLES[0]), Math.log(DAZZLES[1]), Math.log(lux));
    this.seen.clear();
    this.atmosphere.thrownBack = 0; // unless somebody drives with high beams
    dimDashboards(lux);
  }

  /** The light of lamps falls on things. By day nobody would see it. */
  get shining(): boolean {
    return this.night > 0;
  }

  addPair(pair: HeadlightPair): void {
    this.pairs.push(pair);
  }

  /** A lamp that one can see. `spot` if no model shows its lens, or only from near by. */
  see(lamp: SeenLamp, spot = false): void {
    this.seen.add(lamp, spot);
  }

  addGlow(glow: Glow): void {
    this.glows.push(glow);
  }

  /** The vehicle of the player with everything that is lit on it. */
  carry(vehicle: Vehicle, dt: number): void {
    const { outside, dash, bodies } = vehicle;
    if (!carried.has(vehicle)) {
      carried.add(vehicle);
      noLampShadow(bodies[0]!.object);
    }
    this.driver.copy(vehicle.views.driver).applyQuaternion(vehicle.object.quaternion).add(vehicle.object.position);
    this.high += Math.max(-dt / 0.12, Math.min(dt / 0.12, Number(outside.headlights === 'high') - this.high));
    const daytime = dash.selector !== 'P';
    bodies.forEach(({ object, lamps }, k) => {
      if (!lamps) return;
      lamps.left = blinks(outside, 'left');
      lamps.right = blinks(outside, 'right');
      lamps.shine(dt, outside.headlights, daytime, this.atmosphere.units(1));
      if (!k && lamps.lit.headlight > 0 && outside.headlights !== 'off') this.headlights(object, lamps);
      this.lenses(object, lamps);
      this.behind(object, lamps, 'reverselight', LAMP_COLOURS.white);
      if (!k) this.signal(object, lamps, 'ahead');
      // under a trailer nobody sees what the lamps of the tractor light, and there are few places for lamps. Only its reverse lamps are needed: most trailers have none
      if (bodies[k + 1]?.lamps?.current) return;
      this.behind(object, lamps, 'brakelight', LAMP_COLOURS.red);
      if (!lamps.brake) this.behind(object, lamps, 'taillight', LAMP_COLOURS.red);
      this.signal(object, lamps, 'back');
      if (lamps.plate && lamps.lit.taillight > 0) this.overPlate(object, lamps.plate, lamps.lit.taillight);
    });
  }

  /** The glare of everything that is lit on a body. */
  private lenses({ position, quaternion }: THREE.Object3D, lamps: BodyLamps): void {
    for (const { kind, at, facing, half, share, way: shines } of lamps.lenses) {
      const lit = lamps.lit[kind];
      if (lit <= 0) continue;
      const beam = kind === 'headlight' && lit > DAYTIME;
      this.see({
        at: at.clone().applyQuaternion(quaternion).add(position), facing: (beam ? AHEAD.clone() : facing.clone()).applyQuaternion(quaternion),
        narrow: beam ? HEADLIGHT - this.high : shines === 'aside' ? NARROW_ASIDE : LENS_NARROW[kind],
        candela: share * lit * (beam ? 1 : candelaOf(kind) * (isSignal(kind) ? SOFT.share : 1)), half, soft: isSignal(kind) ? SOFT.half : 0, colour: LENS_COLOURS[kind],
      });
    }
  }

  private headlights(object: THREE.Object3D, lamps: BodyLamps): void {
    const [left, right] = lamps.front.map((at) => at.clone().applyQuaternion(object.quaternion).add(object.position)) as [THREE.Vector3, THREE.Vector3];
    const middle = left.clone().add(right).multiplyScalar(0.5);
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(object.quaternion);
    this.addPair({
      middle, aside: right.clone().sub(left).normalize(), half: left.distanceTo(right) / 2, ahead, lit: lamps.lit.headlight, high: this.high, colour: LAMP_COLOURS.white,
    });
    const beside = way.copy(this.driver).sub(middle).cross(ahead).length();
    this.atmosphere.thrownBack = (WALL.lux * this.conditions.loss(this.driver.y) * this.high * lamps.lit.headlight * this.dark) / Math.max(beside, WALL.least);
  }

  /** The light of two lamps of a kind at the back, on the road and on whatever else is there. */
  private behind(object: THREE.Object3D, lamps: BodyLamps, kind: 'brakelight' | 'taillight' | 'reverselight', colour: LampColour): void {
    const pair = lamps.lit[kind] > 0 && lamps.back[kind];
    if (!pair) return;
    const place = (at: THREE.Vector3) => at.clone().applyQuaternion(object.quaternion).add(object.position);
    this.addGlow({
      from: place(pair[0]), to: place(pair[1]), facing: new THREE.Vector3(0, 0, -1).applyQuaternion(object.quaternion),
      narrow: NARROW[kind], clear: CLEAR, reach: REACH[kind], candela: (lamps.single(kind) ? 1 : 2) * lamps.lit[kind] * candelaOf(kind), colour,
    });
  }

  /** The light of the turn signals that shine ahead or back. Hazard lights on the left and on the right count as one. */
  private signal(object: THREE.Object3D, { lit, signals }: BodyLamps, way: 'ahead' | 'back'): void {
    const [left, right] = (['indicator_left', 'indicator_right'] as const).map((kind) => {
      const at = lit[kind] > 0 && signals[way][kind];
      return at ? { at: at.clone().applyQuaternion(object.quaternion).add(object.position), lit: lit[kind] } : null;
    });
    const [one, other] = [left ?? right, right ?? left];
    if (!one || !other) return;
    this.addGlow({
      from: one.at, to: other.at, facing: new THREE.Vector3(0, 0, way === 'ahead' ? 1 : -1).applyQuaternion(object.quaternion),
      narrow: NARROW.signal, clear: CLEAR, reach: REACH.signal, candela: ((left?.lit ?? 0) + (right?.lit ?? 0)) * signalCandela(way), colour: LAMP_COLOURS.signal,
    });
  }

  /** The small lamp above a license plate, and a little behind it. */
  private overPlate(object: THREE.Object3D, plate: THREE.Vector3, lit: number): void {
    const at = plate.clone().add(OVER_PLATE.at).applyQuaternion(object.quaternion).add(object.position);
    this.addGlow({ from: at, to: at, facing: DOWN, narrow: 0, clear: 0, reach: OVER_PLATE.reach, candela: OVER_PLATE.candela * lit, colour: LAMP_COLOURS.white });
  }

  /** When all lamps are in: the nearest of them to the camera light the world. The first pair is that of the player. */
  end({ camera }: ViewInfo): void {
    const { pairs, glows, unit, night, atmosphere: { shadows } } = this;
    const strength = unit * night;
    const near = (place: THREE.Vector3) => place.distanceToSquared(camera.position);
    const [own, ...others] = pairs;
    others.sort((a, b) => near(a.middle) - near(b.middle));
    const lit = strength > LEAST / 1e4 ? [...(own ? [own] : []), ...others].slice(0, PAIRS) : [];
    const shaded = shadows instanceof LampShadows ? shadows : null;
    if (shaded) shaded.wanted = lit.length > 0;
    lit.forEach(({ middle, aside, ahead, half, lit: on, high, colour }, k) => {
      const shadow = !k && shaded;
      if (shadow) shadow.lookFrom(middle, ahead, up.crossVectors(aside, ahead));
      const row = 4 * ROWS * k;
      put(row, middle, strength * on);
      put(row + 4, aside, shadow ? -half : half);
      put(row + 8, ahead, high);
      lampValues.set(colour, row + 12);
      lampValues[row + 15] = REACH.headlight;
    });
    const seen = glows.filter(({ candela }) => candela * strength > LEAST).sort((a, b) => near(a.from) - near(b.from)).slice(0, GLOWS);
    seen.forEach(({ from, to, facing, narrow, clear, reach, candela, colour }, k) => {
      const row = 4 * ROWS * (PAIRS + k);
      put(row, from, reach);
      put(row + 4, to, narrow);
      put(row + 8, facing, narrow > 0 ? clear : -1);
      colour.forEach((v, i) => { lampValues[row + 12 + i] = v * candela * strength; });
      lampValues[row + 15] = 0;
    });
    this.held = lit.length ? lerp(1, this.atmosphere.units(1) / unit, lit[0]!.lit) : 1;
    counts[0] = lit.length;
    counts[1] = seen.length;
    counts[3] = lerp(1, WET_BEADS, this.conditions.wet);
    this.driver.toArray(eye);
    eye[3] = this.conditions.loss(this.driver.y);
    this.glints.show(lit.length > 0 || this.warm > 0);
    this.seen.send(unit);
    this.spots.visible = this.warm > 0 || this.seen.count > 0;
    if (this.warm > 0) this.warm--;
  }

  dispose(): void {
    this.spots.dispose();
    this.glints.dispose();
  }
}

function put(at: number, { x, y, z }: THREE.Vector3, last: number): void {
  lampValues[at] = x;
  lampValues[at + 1] = y;
  lampValues[at + 2] = z;
  lampValues[at + 3] = last;
}

/** Vehicles whose bodywork has been told so. */
const carried = new WeakSet<Vehicle>();
const up = new THREE.Vector3();
const way = new THREE.Vector3();

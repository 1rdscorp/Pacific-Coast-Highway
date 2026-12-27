/**
 * The picture of the traffic: everybody on the road but the player, all of them together in two draw calls and one for the shade below. In every frame it writes down where each vehicle is and what it does
 * (trafficPage.ts), in how much detail it is worth being drawn, and hands its lamps to the light of the world (TrafficLamps.ts).
 */
import * as THREE from 'three';
import { TRAFFIC_MODELS } from '../../config/trafficModels';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import { brightnessOf } from '../../vehicles/BodyLamps';
import type { ViewInfo, WorldContext, WorldPart } from '../../world/context';
import type { TrafficVehicle } from '../types';
import { KINDS, switchLamps } from './lampsOf';
import { type PlateCode, plateCode, plateLetters, plateText } from './plates';
import { NONE, TrafficBatch } from './TrafficBatch';
import { TrafficLamps } from './TrafficLamps';
import { glassMaterial, shadowMaterial, solidMaterial } from './trafficMaterial';
import { LEVELS, type Look, type TrafficModels } from './TrafficModels';
import { AT, LEANS_ALL, LOOKS, ROWS, TrafficPage, WIDE } from './trafficPage';
import { LAMP } from './trafficShape';
import { TrafficShade } from './TrafficShade';

/** The distances in the settings are for a car, whose ball has this radius, metres, seen through a lens of this angle, as the slope of half of it. What is larger or seen larger shows its details as much further away. */
const CAR = 2.6;
const LENS = Math.tan((55 * Math.PI) / 360);
/** A vehicle that keeps its distance must not go back and forth between two levels: it has to come closer by this share again. */
const STAYS = 0.06;
/** So much of the new level of detail there is at first. With 0 the old one would be `-0`, which the graphics card takes for a 0: nothing of either would be drawn in that frame. */
const BEGINS = 1e-3;
/** Seconds in which one level of detail gives way to another. */
const CHANGES = 0.3;
/** In a mirror nothing is large enough for the finest model, and beyond this many metres the plainest will do. */
const MIRROR_MIDDLE = 60;
/** From this speed on spokes begin to melt into the disc behind them, and at the second one nothing is left of them, m/s. */
const SPOKES = [4, 11] as const;
/** The darkest place under a vehicle, 0 to 1: with real shadows and without. A motorcycle keeps less light from the road, this share, and is narrower down there than its handlebars, metres. */
const SHADE = { soft: 0.6, alone: 0.92, motorcycle: 0.6, narrow: 0.45 };
/** The shade fades out over the last part of its reach, as a share of that; and where a vehicle does not stand on its wheels. */
const SHADE_ENDS = 0.75;
/** Frames in which something is drawn even if nobody is there, so that shaders and buffers are ready. */
const WARM_UP = 3;

/** What is remembered of a vehicle from one frame to the next. */
export interface Shown {
  id: number;
  look: Look;
  level: number;
  /** What it looked like until just now, and how far that has given way, 0 to 1. */
  before: Look;
  levelBefore: number;
  changed: number;
  paint: THREE.Color;
  plate: PlateCode;
  /** How far each kind of lamp is lit, 0 to 1. */
  lit: Float32Array;
  /** Metres from the camera, and how much of the light of its headlights falls on the road, 0 to 1 (TrafficLamps.ts). */
  far: number;
  beam: number;
  /** The last frame in which it was there. */
  frame: number;
  /** Half the way from one corner of it to the opposite one, metres. */
  readonly radius: number;
}

export class TrafficView implements WorldPart {
  /** What it wears outside, for whoever has a light of its own for that (render/VehicleSky.ts). */
  readonly materials: readonly THREE.MeshStandardMaterial[];
  private readonly solid: TrafficBatch;
  private readonly glass: TrafficBatch;
  private readonly shade = new TrafficShade();
  private readonly page = new TrafficPage();
  private readonly letters = plateLetters();
  private readonly balls = new Float32Array(4 * ROWS);
  /** How bright the lens of a lit lamp is painted now, by the number of its kind. */
  private readonly bright = new Float32Array(KINDS);
  private readonly lamps: TrafficLamps;
  private readonly shown = new Map<TrafficVehicle, Shown>();
  private rows = 0;
  /** Rows that are left when everybody has one. */
  private spare = 0;
  private frame = 0;
  private warm = WARM_UP;

  /** `more` tells whether models may be downloaded now. */
  constructor(private readonly ctx: WorldContext, private readonly models: TrafficModels, private readonly vehicles: () => readonly TrafficVehicle[], private readonly more: () => boolean) {
    const { scene, gl, graphics } = ctx;
    const together = gl.extensions.has('WEBGL_multi_draw');
    const [outside, windows] = [solidMaterial(this.letters), glassMaterial()];
    this.materials = [outside, windows];
    this.solid = new TrafficBatch(models.solid, outside, this.balls, together);
    this.glass = new TrafficBatch(models.glass, windows, this.balls, together);
    this.solid.customDepthMaterial = shadowMaterial();
    this.solid.castShadow = !!graphics.shadows;
    this.solid.receiveShadow = this.glass.receiveShadow = true;
    this.solid.name = 'traffic';
    this.glass.name = 'windows of traffic';
    this.glass.layers.set(ONLY_MAIN_VIEW);
    this.glass.renderOrder = -0.5; // after the shade on the road, and before the windshield of the player
    this.lamps = new TrafficLamps(ctx);
    scene.add(this.solid, this.glass, this.shade.mesh);
  }

  update(view: ViewInfo): void {
    if (!this.models.complete && this.more()) this.models.bringMore();
    this.solid.eye = this.glass.eye = view.camera;
    this.frame++;
    this.rows = 0;
    this.lamps.begin(view);
    for (const { is, number } of LAMPS) this.bright[number] = this.lamps.bright(is);
    const vehicles = this.vehicles();
    this.spare = ROWS - vehicles.length;
    for (const v of vehicles) if (this.rows < ROWS && v.presence > 0) this.put(v, view);
    if (this.shown.size > vehicles.length) for (const [v, { frame }] of this.shown) if (frame !== this.frame) this.shown.delete(v);
    if (!this.rows && this.warm > 0) this.nobody();
    if (this.warm > 0) this.warm--;
    this.solid.rows = this.glass.rows = this.shade.rows = this.rows;
    this.solid.visible = this.glass.visible = this.shade.mesh.visible = this.rows > 0;
    if (this.rows) this.page.send();
  }

  private put(v: TrafficVehicle, view: ViewInfo): void {
    const { origin, graphics } = this.ctx;
    const { length, width, height, ahead } = TRAFFIC_MODELS[v.model];
    at.set(v.position.x - origin.x, v.position.y, v.position.z - origin.z);
    turn.makeRotationFromQuaternion(v.quaternion);
    const e = turn.elements;
    const middle = ahead - length / 2;
    ball.set(at.x + e[4]! * height / 2 + e[8]! * middle, at.y + e[5]! * height / 2 + e[9]! * middle, at.z + e[6]! * height / 2 + e[10]! * middle);
    const known = this.shown.get(v);
    const s = known?.id === v.id ? known : this.meet(v); // who has gone may come back as somebody else
    const { radius } = s;
    const first = s.frame === 0;
    s.frame = this.frame;
    s.far = ball.distanceTo(view.camera.position);
    this.choose(s, this.models.look(v.model), first, view);
    switchLamps(s.lit, v, first ? Infinity : view.dt);

    const row = this.rows++;
    this.place(row, v, s, s.look, v.presence);
    this.surround(row, radius);
    const changing = s.changed < 1 && this.spare >= 2; // when too many change at once, some do so without a transition
    if (changing) this.spare -= 2;
    // a mirror and the sun see it from elsewhere, and they do not mind if it changes at once
    const { look: { solid, glass, inMirrors }, level } = s;
    this.solid.shows.main[row] = changing ? NONE : solid[level]!;
    this.glass.shows.main[row] = changing ? NONE : glass[level]!;
    this.solid.shows.mirror[row] = s.far >= graphics.mirrors.distance ? NONE : s.far < MIRROR_MIDDLE ? inMirrors : solid[LEVELS - 1]!;
    this.solid.shows.shadow[row] = graphics.shadows && s.far < graphics.shadows.distance + radius ? solid[Math.max(1, level)]! : NONE;
    this.glass.shows.mirror[row] = this.glass.shows.shadow[row] = NONE;
    this.shadeBelow(row, s.far, length, v.model === 'motorcycle' ? SHADE.narrow : width, middle - s.look.forward, e[5]!);
    if (changing) {
      this.part(v, s, s.look, s.level, s.changed, radius);
      this.part(v, s, s.before, s.levelBefore, -s.changed, radius);
    }
    this.lamps.shine(v, s, at, turn);
  }

  /** Somebody who has not been there before. */
  private meet(v: TrafficVehicle): Shown {
    const look = this.models.look(v.model);
    const { drives, length, width, height } = TRAFFIC_MODELS[v.model];
    const works = drives === 'boxTruck' || drives === 'dumpTruck' || drives === 'bus' || drives === 'semi';
    const s: Shown = {
      id: v.id, look, level: 0, before: look, levelBefore: 0, changed: 1, paint: new THREE.Color(v.paint), plate: plateCode(plateText(v.plate, works)), lit: new Float32Array(KINDS), far: Infinity, beam: 0, frame: 0,
      radius: Math.hypot(length, width, height) / 2,
    };
    this.shown.set(v, s);
    return s;
  }

  /** Decides how much detail it is worth, by how large it looks. */
  private choose(s: Shown, look: Look, first: boolean, { camera, dt }: ViewInfo): void {
    const { near, middle } = this.ctx.graphics.traffic;
    if (s.changed < 1) {
      s.changed = Math.min(1, s.changed + dt / CHANGES);
      return;
    }
    const far = (s.far * (CAR / s.radius)) / (camera.projectionMatrix.elements[5]! * LENS); // so far away a car would be that looks as large, metres
    const level = far < near * (s.level === 0 ? 1 : 1 - STAYS) ? 0 : far < middle * (s.level <= 1 ? 1 : 1 - STAYS) ? 1 : 2;
    // somebody near by who turns into another vehicle would be noticed. So whoever came as something like himself, because his own model was not there, stays so until he is far away
    if (!first && level < LEVELS - 1) look = s.look;
    if (level === s.level && look === s.look) return;
    s.before = s.look;
    s.levelBefore = s.level;
    s.look = look;
    s.level = level;
    s.changed = first ? 1 : BEGINS;
  }

  /** One of the two levels of detail of which one gives way to the other. Only the main view shows that. */
  private part(v: TrafficVehicle, s: Shown, look: Look, level: number, there: number, radius: number): void {
    const row = this.rows++;
    this.place(row, v, s, look, there);
    this.surround(row, radius);
    this.solid.shows.main[row] = look.solid[level]!;
    this.glass.shows.main[row] = look.glass[level]!;
    this.solid.shows.mirror[row] = this.solid.shows.shadow[row] = this.glass.shows.mirror[row] = this.glass.shows.shadow[row] = NONE;
    this.page.numbers[row * WIDE + AT.shade + 2] = 0;
  }

  private surround(row: number, radius: number): void {
    ball.toArray(this.balls, 4 * row);
    this.balls[4 * row + 3] = radius;
  }

  /** Writes down a row of the page. */
  private place(row: number, v: TrafficVehicle, s: Shown, { stretch, forward }: Look, there: number): void {
    const { numbers } = this.page;
    const from = row * WIDE;
    const e = turn.elements;
    for (let r = 0; r < 3; r++) {
      const o = from + AT.place + 4 * r;
      numbers[o] = e[r]! * stretch[0];
      numbers[o + 1] = e[4 + r]! * stretch[1];
      numbers[o + 2] = e[8 + r]! * stretch[2];
      numbers[o + 3] = at.getComponent(r) + e[8 + r]! * forward;
    }
    s.paint.toArray(numbers, from + AT.paint);
    numbers[from + AT.plate] = s.plate[0];
    numbers[from + AT.plateEnd] = s.plate[1];
    numbers[from + AT.wheels] = v.spin % (2 * Math.PI);
    numbers[from + AT.wheels + 1] = v.steer;
    numbers[from + AT.roll] = v.roll;
    numbers[from + AT.roll + 1] = v.pitch;
    numbers[from + AT.there] = there;
    numbers[from + AT.blur] = THREE.MathUtils.smoothstep(Math.abs(v.speed), SPOKES[0], SPOKES[1]);
    numbers[from + AT.occupied] = Number(v.occupied);
    numbers[from + AT.twist] = v.model === 'motorcycle' ? LEANS_ALL : v.twist;
    numbers[from + AT.look] = v.id % LOOKS;
    for (let k = 1; k < KINDS; k++) numbers[from + AT.lamps + k] = s.lit[k]! * this.bright[k]!;
  }

  /** How dark it is on the road below. `ahead` is how far the middle of the body is in front of the origin that the row has, metres, and `up` is 1 for a vehicle that stands on its wheels. */
  private shadeBelow(row: number, far: number, length: number, width: number, ahead: number, up: number): void {
    const { traffic: { shade }, shadows } = this.ctx.graphics;
    const { numbers } = this.page;
    const o = row * WIDE + AT.shade;
    numbers[o] = width;
    numbers[o + 1] = length;
    numbers[row * WIDE + AT.shadeAhead] = ahead;
    numbers[o + 2] = (shadows ? SHADE.soft : SHADE.alone) * (width === SHADE.narrow ? SHADE.motorcycle : 1) * (1 - THREE.MathUtils.smoothstep(far, shade * SHADE_ENDS, shade)) * THREE.MathUtils.smoothstep(up, 0.5, 0.95);
  }

  /** Something to draw while nobody is there: the first shape has no size. */
  private nobody(): void {
    this.balls.set([this.solid.eye!.position.x, this.solid.eye!.position.y, this.solid.eye!.position.z, 1e6]);
    this.page.numbers.fill(0, 0, WIDE);
    for (const batch of [this.solid, this.glass]) for (const picture of ['main', 'mirror', 'shadow'] as const) batch.shows[picture][0] = 0;
    this.rows = 1;
  }

  dispose(): void {
    this.ctx.scene.remove(this.solid, this.glass, this.shade.mesh);
    for (const m of [...this.materials, this.solid.customDepthMaterial!]) m.dispose();
    this.models.dispose();
    this.shade.dispose();
    this.page.dispose();
    this.letters.dispose();
  }
}

const LAMPS = [
  ['headlight', LAMP.headlight], ['taillight', LAMP.taillight], ['brakelight', LAMP.brakeLeft], ['brakelight', LAMP.brakeRight], ['brakelight', LAMP.brakeMiddle], ['reverselight', LAMP.reverselight],
  ['indicator_left', LAMP.signalLeft], ['indicator_right', LAMP.signalRight], ['markerlight', LAMP.markerlight],
].map(([is, number]) => ({ is, number })) as readonly { is: Parameters<typeof brightnessOf>[0]; number: number }[];
const at = new THREE.Vector3();
const ball = new THREE.Vector3();
const turn = new THREE.Matrix4();

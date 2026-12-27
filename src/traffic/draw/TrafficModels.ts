/**
 * Gets the models of all vehicles of traffic, one after the other, the commonest first, and puts each into the lists from which they are drawn (ShapeStore.ts). Until one is there another vehicle that is
 * much like it stands in, stretched to its size. Where there is none, no such vehicle comes along (`ready`). If a model is missing or cannot be read, and nothing like it is there either, one sees a plain box.
 *
 * They outlive the scenery: when it is built anew for another picture quality, all of them are there at once.
 */
import type * as THREE from 'three';
import type { ModelLibrary } from '../../assets/ModelLibrary';
import { WaitingLine } from '../../core/WaitingLine';
import { MIX } from '../../config/traffic';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../config/trafficModels';
import { type TrafficLens, lensesOf } from './lenses';
import { plainVehicle } from './plainVehicle';
import { ShapeStore } from './ShapeStore';
import { NONE } from './TrafficBatch';
import { bake, type Baked, calledAs, shut } from './trafficShape';

/** Levels of detail, from near to far. */
export const LEVELS = 3;

/** How a vehicle is drawn: the number of its shape for each level of detail, solid parts and windows, and where its lamps are. */
export interface Look {
  readonly solid: readonly number[];
  readonly glass: readonly number[];
  /** Its middle level for the mirrors, in which there are no windows that one looks through: one draw more in each of their pictures would be a high price for that. */
  readonly inMirrors: number;
  readonly lenses: readonly TrafficLens[];
  /** How many times wider, higher and longer than its own model it is drawn, and how far that goes forward, metres. */
  readonly stretch: readonly [number, number, number];
  readonly forward: number;
}

/** Who is much like whom. A motorcycle is like nothing else. */
const ALIKE: Partial<Record<TrafficModelId, readonly TrafficModelId[]>> = {
  hatch: ['sedan2', 'suv'], sedan2: ['hatch', 'suv'], convertible: ['sedan2', 'hatch', 'suv'], suv: ['suv-large', 'hatch'], 'suv-large': ['suv', 'van'], pickup: ['suv-large', 'suv'], van: ['suv-large', 'suv'],
  camper: ['van', 'suv-large', 'suv'], 'rv-c': ['rv-a', 'camper', 'box-truck'], 'rv-a': ['bus', 'rv-c'], bus: ['rv-a', 'rv-c'], 'box-truck': ['rv-c'], 'dump-truck': ['box-truck'], semi: ['dump-truck', 'box-truck'],
};
/** Room for so many corners, and numbers of corners, of solid things and of windows: a little more than 17 models of 14,000 triangles have. More of them is no harm, see ShapeStore. */
const ROOM = { solid: [255_000, 740_000], glass: [6000, 17_000] } as const;
/** A model of more triangles than this slows the game down wherever such a vehicle is near. */
const MOST = 25_000;
/** As long as its own model may still come, nobody shows himself as something that has to be stretched so many times more in one direction than in another. */
const BENT = 1.3;

/** What models.json calls it. */
const nameOf = (id: TrafficModelId): string => `traffic-${id}`;
const IDS = Object.keys(TRAFFIC_MODELS) as TrafficModelId[];

export class TrafficModels {
  readonly solid = new ShapeStore(...ROOM.solid);
  readonly glass = new ShapeStore(...ROOM.glass);
  private readonly looks = new Map<TrafficModelId, Look>();
  /** Those that have been made for want of something better. */
  private readonly instead = new Map<TrafficModelId, Look>();
  /** Those that are not there so far, the commonest first; trailers come with what pulls them. */
  private readonly wanted = new WaitingLine([...IDS].sort((a, b) => often(b) - often(a)));
  /** One that has arrived and is waiting for its turn. */
  private arrived: { id: TrafficModelId; model: THREE.Group } | null = null;
  private busy = false;
  private told = false;

  constructor(private readonly library: ModelLibrary) {}

  /** All that can be had is there. */
  get complete(): boolean {
    return this.wanted.empty && !this.busy && !this.arrived;
  }

  /** Call once per frame when the player may spend a download on it. It asks for one model at a time, and puts one into the lists in a frame. */
  bringMore(): void {
    if (this.arrived) {
      const { id, model } = this.arrived;
      this.arrived = null;
      this.take(id, model);
    } else if (!this.busy) {
      const { next } = this.wanted;
      if (next) void this.fetch(next);
    }
  }

  private async fetch(id: TrafficModelId): Promise<void> {
    this.busy = true;
    try {
      if (await this.library.knows(nameOf(id))) this.arrived = { id, model: await this.library.get(nameOf(id), true) };
      this.wanted.came();
    } catch (e) {
      // about a missing or broken file the library has told the player
      if (this.wanted.failed(e) && this.wanted.rests && !this.looks.size && !this.told) {
        this.told = true;
        this.library.complain('The other vehicles could not be loaded. Check your internet connection.');
      }
    }
    this.busy = false;
  }

  private take(id: TrafficModelId, model: THREE.Group): void {
    const [near] = levelsOf(model);
    if (!meshIn(near!)) {
      this.library.complain(`Your ${nameOf(id)} model has nothing in ${near === model ? 'it' : 'its lod0'}, so something else is shown in its place. ${near === model
        ? 'Export it from Blender again. If "Selected Objects" is ticked there, select all of the vehicle first.' : 'In Blender, all parts of the vehicle have to hang on that empty.'}`);
      return;
    }
    try {
      const look = this.put(model, id);
      this.looks.set(id, look);
      this.instead.clear(); // it may be a better match for others
    } catch (e) {
      this.library.refuse([nameOf(id)], e);
    }
  }

  /** Such a vehicle can show itself: with its own model, with one that is much like it, or as whatever there is because nothing better will ever come. */
  ready(id: TrafficModelId): boolean {
    if (this.looks.has(id)) return true;
    const alike = ALIKE[id] ?? [];
    return alike.some((other) => this.looks.has(other) && bent(other, id) < BENT) || ![id, ...alike].some((one) => this.wanted.has(one) || this.arrived?.id === one);
  }

  /** How to draw this vehicle now. */
  look(id: TrafficModelId): Look {
    const own = this.looks.get(id) ?? this.instead.get(id);
    if (own) return own;
    const alike = ALIKE[id]?.find((other) => this.looks.has(other));
    const look = alike ? stretched(this.looks.get(alike)!, alike, id) : this.boxes.get(id) ?? this.box(id);
    this.instead.set(id, look);
    return look;
  }

  private readonly boxes = new Map<TrafficModelId, Look>();
  private box(id: TrafficModelId): Look {
    const look = this.put(plainVehicle(id));
    this.boxes.set(id, look);
    return look;
  }

  /** Puts a model into the lists. `id` for a real one, which may not be as it should. */
  private put(model: THREE.Group, id?: TrafficModelId): Look {
    const own = levelsOf(model);
    const baked: Baked[] = [];
    const [solid, glass]: number[][] = [[], []];
    let inMirrors = NONE;
    const middle = own[1] ? 1 : 0;
    for (let k = 0; k < LEVELS; k++) {
      const level = own[k];
      if (level) {
        const shape = bake(level, model);
        baked.push(shape);
        if (k === middle) inMirrors = this.solid.add(shut(shape));
        solid!.push(k === middle ? (shape.glass ? this.solid.begin(inMirrors, shape.solid.index.length) : inMirrors) : this.solid.add(shape.solid));
        glass!.push(shape.glass ? this.glass.add(shape.glass) : NONE);
      } else {
        solid!.push(solid!.at(-1) ?? NONE);
        glass!.push(glass!.at(-1) ?? NONE);
      }
    }
    if (id) this.complain(id, everything(model), baked);
    return { solid: solid!, glass: glass!, inMirrors, lenses: lensesOf(baked[0]!.solid), stretch: [1, 1, 1], forward: 0 };
  }

  private complain(id: TrafficModelId, parts: readonly THREE.Object3D[], [near]: Baked[]): void {
    const triangles = (near!.solid.own + (near!.glass?.own ?? 0)) / 3;
    if (!parts.some((o) => calledAs(o).startsWith('wheel_'))) this.library.complain(`Your ${nameOf(id)} model has no objects called wheel_fl, wheel_fr and so on, so its wheels will not turn.`);
    if (triangles > MOST) this.library.complain(`Your ${nameOf(id)} model has ${Math.round(triangles / 1000)},000 triangles near by. More than ${MOST / 1000},000 slow the game down.`);
  }

  /** Off the graphics card. All of it comes back when it is drawn again. */
  dispose(): void {
    this.solid.dispose();
    this.glass.dispose();
  }
}

function everything(model: THREE.Object3D): THREE.Object3D[] {
  const all: THREE.Object3D[] = [];
  model.traverse((o) => { all.push(o); });
  return all;
}

/** The levels of detail of a model, from near to far. One without any is the same at every distance, one that lacks some goes on with the last one that it has, and one without the first begins with the next. */
function levelsOf(model: THREE.Group): (THREE.Object3D | undefined)[] {
  const parts = everything(model);
  const levels = Array.from({ length: LEVELS }, (_, k) => parts.find((o) => calledAs(o) === `lod${k}`));
  levels[0] ??= levels.find((l) => l) ?? model;
  return levels;
}

const meshIn = (level: THREE.Object3D): boolean => everything(level).some((o) => (o as THREE.Mesh).isMesh);

/** So many of 1,000 vehicles are of this kind. A trailer is as common as what pulls it, and comes right after it. */
function often(id: TrafficModelId): number {
  const puller = IDS.find((other) => TRAFFIC_MODELS[other].tows === id);
  return puller ? often(puller) - 0.5 : MIX[id] ?? 0;
}

/** How far its shape is from that of another one: how many times more it has to be stretched in one direction than in another. */
function bent(own: TrafficModelId, as: TrafficModelId): number {
  const [from, to] = [TRAFFIC_MODELS[own], TRAFFIC_MODELS[as]];
  const by = [to.width / from.width, to.height / from.height, to.length / from.length];
  return Math.max(...by) / Math.min(...by);
}

/** One vehicle drawn as large as another. */
function stretched(look: Look, own: TrafficModelId, as: TrafficModelId): Look {
  const [from, to] = [TRAFFIC_MODELS[own], TRAFFIC_MODELS[as]];
  const long = to.length / from.length;
  return { ...look, stretch: [to.width / from.width, to.height / from.height, long], forward: to.ahead - from.ahead * long };
}

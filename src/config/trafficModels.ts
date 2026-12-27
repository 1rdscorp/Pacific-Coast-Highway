/**
 * The vehicles that make up the traffic: their sizes, lamps and colors. Each has a model of its own, public/models/traffic/<id>.glb, which can be replaced from Blender (docs/MODELS.md). When a model of
 * yours has another size, change its numbers here: `npm test -- trafficModels` lists those that differ. How heavy and how strong they are stands in physics.ts, and how they are driven in traffic.ts.
 */
import type { Driving } from './traffic';

export type TrafficModelId =
  | 'hatch' | 'sedan2' | 'convertible' | 'suv' | 'suv-large' | 'pickup' | 'van' | 'camper' | 'rv-c' | 'rv-a' | 'motorcycle' | 'box-truck' | 'dump-truck' | 'bus' | 'semi'
  | 'trailer-travel' | 'trailer-semi';

/** Where a lamp is: height of its middle above the road, and distance from the middle of the vehicle to the side, meters. */
export interface LampPlace { up: number; out: number }

export interface TrafficModel {
  /** What it is, with the invented maker, for whoever reads this. The game never shows it. */
  about: string;
  /** Whose way of driving it is (traffic.ts). Trailers have none. */
  drives: Driving | null;
  /**
   * Meters. The middle of a model, x = 0, y = 0, z = 0, is the point on the road half way between its first and its last axle, and it looks toward +z. For a trailer it is the middle of its axles.
   * `ahead` is how far its front bumper is in front of that point. For the trailer it is the front of its body, without the drawbar.
   */
  length: number; width: number; height: number;
  ahead: number;
  /** Where its axles are, from the first to the last, and how far apart the wheels of the first and of the last one are (between the middles of the tires). A motorcycle has 0. */
  axles: readonly number[];
  track: readonly [front: number, rear: number];
  wheel: { radius: number; width: number };
  /** Two tires side by side on each end of these axles, counted from 0. */
  duals?: readonly number[];
  clearance: number;
  head: LampPlace; tail: LampPlace;
  /** American: at the back the brake lamp itself flashes in red, instead of an amber lamp beside it. */
  redSignals?: boolean;
  /** Behind it can hang this trailer; `hitch` is where the ball or the plate is that it hangs on, and in the trailer the point that sits there: meters, height and place along the vehicle. */
  tows?: TrafficModelId;
  hitch?: { y: number; z: number };
  /** Colors of its paint with their shares, or the usual colors of cars. */
  paints?: readonly (readonly [color: number, share: number])[];
}

/** Colors of cars on American roads, and their shares (from the statistics of Axalta and iSeeCars; cars on the road are older than new ones). */
export const CAR_PAINTS: readonly (readonly [color: number, share: number])[] = [
  [0xd9dbdb, 20], [0xcfccc4, 7], [0x0a0b0d, 21], [0x4a4e52, 13], [0x6d7276, 7], [0x8f9498, 11], [0x1c3a5e, 7], [0x4a6f94, 3], [0x6b1110, 7], [0x24392f, 2], [0xb9a98a, 1.5], [0xc05a1c, 0.5],
];
const WHITE = 0xd9dbdb;
const CREAM = 0xcfc6ae;
const SILVER = 0x8f9498;
const MOTORHOMES = [[WHITE, 70], [CREAM, 20], [SILVER, 10]] as const;
const DELIVERY = [[WHITE, 80], [0x1c3a5e, 8], [0xb9a98a, 6], [0x6b1110, 6]] as const;

const half = (...axles: [first: number, last: number]): readonly number[] => axles;

export const TRAFFIC_MODELS: Record<TrafficModelId, TrafficModel> = {
  hatch: {
    about: 'Merrowby Dunlin, a compact hatchback', drives: 'car', length: 4.4, width: 1.8, height: 1.45, ahead: 2.2, axles: half(1.35, -1.35), track: [1.54, 1.56], wheel: { radius: 0.317, width: 0.205 },
    clearance: 0.14, head: { up: 0.7, out: 0.66 }, tail: { up: 0.92, out: 0.68 },
  },
  sedan2: {
    about: 'Tarnwick Godwit, a fastback sedan', drives: 'car', length: 4.72, width: 1.81, height: 1.42, ahead: 2.3, axles: half(1.37, -1.37), track: [1.55, 1.57], wheel: { radius: 0.324, width: 0.215 },
    clearance: 0.14, head: { up: 0.68, out: 0.66 }, tail: { up: 0.9, out: 0.66 },
  },
  convertible: {
    about: 'Dovemont Sanderling, an open two-door car with two people in it', drives: 'car', length: 4.81, width: 1.91, height: 1.39, ahead: 2.27, axles: half(1.36, -1.36), track: [1.58, 1.64],
    wheel: { radius: 0.345, width: 0.255 }, clearance: 0.13, head: { up: 0.72, out: 0.72 }, tail: { up: 0.88, out: 0.62 },
    paints: [[0x6b1110, 25], [WHITE, 20], [0x0a0b0d, 20], [0xc99a1e, 15], [0x1c3a5e, 20]],
  },
  suv: {
    about: 'Merrowby Turnstone, a compact SUV', drives: 'suv', length: 4.6, width: 1.85, height: 1.7, ahead: 2.26, axles: half(1.35, -1.35), track: [1.6, 1.61], wheel: { radius: 0.364, width: 0.225 },
    clearance: 0.21, head: { up: 0.9, out: 0.7 }, tail: { up: 1.02, out: 0.75 },
  },
  'suv-large': {
    about: 'Stavelock Merganser, a full-size SUV', drives: 'suv', length: 5.35, width: 2.05, height: 1.92, ahead: 2.52, axles: half(1.535, -1.535), track: [1.74, 1.74], wheel: { radius: 0.405, width: 0.275 },
    clearance: 0.2, head: { up: 1.02, out: 0.82 }, tail: { up: 1.12, out: 0.87 },
  },
  pickup: {
    about: 'Stavelock Gadwall, a pickup with four doors', drives: 'pickup', length: 5.89, width: 2.03, height: 1.96, ahead: 2.79, axles: half(1.845, -1.845), track: [1.72, 1.72],
    wheel: { radius: 0.407, width: 0.275 }, clearance: 0.24, head: { up: 1.05, out: 0.82 }, tail: { up: 1.15, out: 0.9 }, redSignals: true, tows: 'trailer-travel', hitch: { y: 0.5, z: -3.15 },
    paints: [[WHITE, 35], ...CAR_PAINTS.slice(2)],
  },
  van: {
    about: 'Tarnwick Gannet, a minivan', drives: 'van', length: 5.19, width: 1.99, height: 1.77, ahead: 2.5, axles: half(1.515, -1.515), track: [1.71, 1.71], wheel: { radius: 0.354, width: 0.235 },
    clearance: 0.16, head: { up: 0.85, out: 0.78 }, tail: { up: 1.12, out: 0.84 },
  },
  camper: {
    about: 'Merrowby Shearwater, a van with a high roof, made into a camper', drives: 'camper', length: 5.94, width: 2.02, height: 2.74, ahead: 2.83, axles: half(1.83, -1.83), track: [1.71, 1.73],
    wheel: { radius: 0.35, width: 0.235 }, clearance: 0.19, head: { up: 0.92, out: 0.76 }, tail: { up: 1.05, out: 0.9 }, paints: [[WHITE, 45], [SILVER, 20], [0x4a4e52, 20], [CREAM, 15]],
  },
  'rv-c': {
    about: 'Lindenmoor Nuthatch, a class C motorhome with a bed over the cab', drives: 'rvC', length: 7.35, width: 2.54, height: 3.35, ahead: 2.95, axles: half(2.005, -2.005), track: [1.77, 1.98],
    wheel: { radius: 0.375, width: 0.225 }, duals: [1], clearance: 0.2, head: { up: 0.9, out: 0.76 }, tail: { up: 1, out: 1.08 }, redSignals: true, paints: MOTORHOMES,
  },
  'rv-a': {
    about: 'Lindenmoor Phalarope, a class A motorhome', drives: 'rvA', length: 10.1, width: 2.56, height: 3.85, ahead: 3.95, axles: half(2.55, -2.55), track: [2.05, 1.86],
    wheel: { radius: 0.415, width: 0.245 }, duals: [1], clearance: 0.22, head: { up: 0.85, out: 0.98 }, tail: { up: 1.05, out: 1.1 }, redSignals: true, paints: MOTORHOMES,
  },
  motorcycle: {
    about: 'Tarnwick Dotterel, a cruiser with bags, and its rider', drives: 'motorcycle', length: 2.41, width: 0.95, height: 1.55, ahead: 1.17, axles: half(0.815, -0.815), track: [0, 0],
    wheel: { radius: 0.325, width: 0.15 }, clearance: 0.12, head: { up: 0.92, out: 0 }, tail: { up: 0.72, out: 0 }, paints: [[0x0a0b0d, 60], [0x6b1110, 15], [0x1c3a5e, 15], [WHITE, 10]],
  },
  'box-truck': {
    about: 'Stavelock Grebe, a truck with a box of 19 feet', drives: 'boxTruck', length: 7.8, width: 2.44, height: 3.35, ahead: 3.05, axles: half(1.905, -1.905), track: [1.67, 1.65],
    wheel: { radius: 0.395, width: 0.215 }, duals: [1], clearance: 0.2, head: { up: 0.8, out: 0.8 }, tail: { up: 0.8, out: 1 }, redSignals: true, paints: DELIVERY,
  },
  'dump-truck': {
    about: 'Stavelock Bufflehead, a dump truck with three axles', drives: 'dumpTruck', length: 8.4, width: 2.5, height: 3.2, ahead: 4.0, axles: [2.975, -1.625, -2.975], track: [2.05, 1.86],
    wheel: { radius: 0.52, width: 0.3 }, duals: [1, 2], clearance: 0.3, head: { up: 1.1, out: 0.92 }, tail: { up: 1.05, out: 0.95 }, redSignals: true,
    paints: [[WHITE, 40], [0xc05a1c, 30], [0x6b1110, 15], [0xc99a1e, 15]],
  },
  bus: {
    about: 'Harraven Curlew, a tour bus of 39 feet', drives: 'bus', length: 12, width: 2.55, height: 3.65, ahead: 6.6, axles: [4.025, -2.775, -4.025], track: [2.08, 1.86],
    wheel: { radius: 0.51, width: 0.315 }, duals: [1], clearance: 0.22, head: { up: 0.8, out: 1 }, tail: { up: 1.15, out: 1.15 }, paints: [[WHITE, 50], [0x1c3a5e, 20], [SILVER, 30]],
  },
  semi: {
    about: 'A sleeper-cab tractor, made from the one that the player drives', drives: 'semi', length: 8.65, width: 2.58, height: 3.98, ahead: 4.555, axles: [3.275, -1.955, -3.275], track: [2.04, 1.86],
    wheel: { radius: 0.51, width: 0.29 }, duals: [1, 2], clearance: 0.24, head: { up: 0.95, out: 0.9 }, tail: { up: 0.95, out: 0.45 }, redSignals: true, tows: 'trailer-semi', hitch: { y: 1.19, z: -2.335 },
    paints: [[WHITE, 40], [0x1c3a5e, 20], [0x6b1110, 20], [0x0a0b0d, 20]],
  },
  'trailer-travel': {
    about: 'Lindenmoor Dowitcher, a travel trailer', drives: null, length: 6.3, width: 2.44, height: 2.95, ahead: 3.3, axles: half(0.41, -0.41), track: [2.05, 2.05], wheel: { radius: 0.355, width: 0.225 },
    clearance: 0.38, head: { up: 1, out: 1 }, tail: { up: 0.95, out: 1 }, redSignals: true, hitch: { y: 0.5, z: 4.4 }, paints: MOTORHOMES,
  },
  'trailer-semi': {
    about: 'The 53 ft trailer that the player pulls', drives: null, length: 16.15, width: 2.6, height: 4.11, ahead: 12.484, axles: half(0.6225, -0.6225), track: [1.96, 1.96], wheel: { radius: 0.51, width: 0.29 },
    duals: [0, 1], clearance: 0.33, head: { up: 1, out: 1 }, tail: { up: 1, out: 1.1 }, redSignals: true, hitch: { y: 1.19, z: 11.57 }, paints: [[WHITE, 100]],
  },
};

/** Grey boxes on wheels, for when the models of the truck cannot be read. They stand on y = 0 under the kingpin. */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';
import { TRACTOR_WHEEL_NAMES, WHEEL_NAMES } from './CarModel';
import type { ModelPlan, WheelPlace } from './checkModel';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
const paint = new THREE.MeshStandardMaterial({ color: 0x9aa3a8 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x202224 });

function block(g: THREE.Group, width: number, y0: number, y1: number, z0: number, z1: number): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, y1 - y0, z1 - z0), paint);
  mesh.position.set(0, (y0 + y1) / 2, (z0 + z1) / 2);
  g.add(mesh);
}

/** The axles from front to back: where they are, metres ahead of the kingpin, and how far apart their wheels, or pairs of wheels, are. */
interface Axle { z: number; track: number; dual: boolean }
const tractorAxles = ({ wheelbase, tandem, track, fifthWheel }: typeof TRUCK): Axle[] => [
  { z: wheelbase - fifthWheel.ahead, track: track.front, dual: false },
  ...[1, -1].map((end) => ({ z: (end * tandem) / 2 - fifthWheel.ahead, track: track.rear, dual: true })),
];
const trailerAxles = ({ wheelbase, tandem, track }: typeof VAN): Axle[] => [1, -1].map((end) => ({ z: (end * tandem) / 2 - wheelbase, track, dual: true }));

const ORIGIN = 'on the ground, exactly under the kingpin';
const places = (axles: Axle[]): WheelPlace[] => axles.flatMap(({ z, track }) => [1, -1].map((side) => ({ x: (side * track) / 2, z, radius: TRUCK.wheels.radius })));

export const tractorPlan = (): ModelPlan => ({
  what: 'truck', key: 'truck', length: TRUCK.size.length, wheels: TRACTOR_WHEEL_NAMES, places: places(tractorAxles(TRUCK)), origin: ORIGIN,
  settings: 'wheelbase, tandem, track and fifthWheel under truck', eyes: TRUCK.views.driver,
});
export const trailerPlan = (): ModelPlan => ({
  what: 'trailer', key: 'trailer', length: VAN.size.length, wheels: WHEEL_NAMES, places: places(trailerAxles(VAN)), origin: ORIGIN,
  settings: 'wheelbase, tandem and track under trailer',
});

function wheels(g: THREE.Group, names: readonly string[], axles: Axle[]): void {
  const { radius, width, dual: apart } = TRUCK.wheels;
  names.forEach((name, i) => {
    const { z, track, dual } = axles[i >> 1]!;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, dual ? width + apart : width, 24).rotateZ(Math.PI / 2), rubber);
    wheel.name = `wheel_${name}`;
    wheel.position.set(((i % 2 ? -1 : 1) * track) / 2, radius, z);
    g.add(wheel);
  });
}

export function plainTractor(): THREE.Group {
  const { bodywork, size, wheelbase, fifthWheel } = TRUCK;
  const g = new THREE.Group();
  const axle = wheelbase - fifthWheel.ahead;
  const nose = axle + bodywork.nose;
  const back = axle - bodywork.cabBack;
  block(g, size.width * 0.8, bodywork.clearance, bodywork.hood, axle - bodywork.windshield, nose);
  block(g, size.width, 0.6, size.height, back, axle - bodywork.windshield);
  block(g, 0.86, 0.7, bodywork.frameTop, axle - bodywork.end, back);
  wheels(g, TRACTOR_WHEEL_NAMES, tractorAxles(TRUCK));
  return g;
}

export function plainTrailer(): THREE.Group {
  const { size, kingpin, floor, legs } = VAN;
  const g = new THREE.Group();
  block(g, size.width, floor, size.height, kingpin - size.length, kingpin);
  wheels(g, WHEEL_NAMES, trailerAxles(VAN));
  const gear = new THREE.Group();
  gear.name = 'landing_gear';
  for (const side of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, legs.raised, 0.12), rubber);
    leg.position.set(side * legs.aside, floor - legs.raised / 2, -legs.behind);
    gear.add(leg);
  }
  g.add(gear);
  return g;
}

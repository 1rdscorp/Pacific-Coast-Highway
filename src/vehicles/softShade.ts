/**
 * How much daylight a vehicle keeps from the ground under it, as a small picture seen from above.
 *
 * A car is simply dark under its whole body. A truck is worked out from its boxes: every level surface above a place hides a part of
 * the sky from it. Next to a tyre that is nearly everything, under the high floor of a trailer about three quarters, and there it
 * reaches a good metre past the sides.
 */
import * as THREE from 'three';
import { smoothstep } from '../core/math';
import type { VehicleBody } from './Vehicle';

/** The picture reaches this far past the body on every side: under a car, and under a body made of boxes. Metres. */
const SPREAD = { car: 0.45, boxes: 1.25 };
/** Places in the picture, across and along. */
const PLACES = { car: [32, 64], boxes: [64, 128] } as const;
/** What a round tyre looks like from the ground: plates one above the other, the lowest the shortest. Lengths as shares of its diameter. */
const TYRE = [{ length: 0.5, up: 0.05 }, { length: 0.9, up: 0.25 }, { length: 1, up: 0.6 }];
/** The sun gets in under the sides less easily than light from the sky. This makes everything darker but black and white. */
const SUN = 1.9;

/** A level surface as wide and long as this, `up` metres above the road. */
interface Plate { x: number; z: number; width: number; length: number; up: number }

/** The darkness in red, 0 to 1, and the size of the ground that it covers, metres. Its middle is the middle of the body. */
export function shadePicture(body: VehicleBody): { picture: THREE.DataTexture; width: number; length: number } {
  const kind = body.parts ? 'boxes' : 'car';
  const spread = SPREAD[kind];
  const [across, along] = PLACES[kind];
  const [width, length] = [body.width + 2 * spread, body.length + 2 * spread];
  const dark = body.parts ? underBoxes(body, spread) : underCar(width, length, spread);
  const data = new Uint8Array(across * along);
  for (let j = 0; j < along; j++) {
    for (let i = 0; i < across; i++) {
      const [x, z] = [((i + 0.5) / across - 0.5) * width, ((j + 0.5) / along - 0.5) * length];
      const rim = i === 0 || j === 0 || i === across - 1 || j === along - 1; // whoever looks beyond it sees the rim
      data[j * across + i] = rim ? 0 : Math.round(255 * dark(x, z));
    }
  }
  const picture = new THREE.DataTexture(data, across, along, THREE.RedFormat);
  picture.magFilter = picture.minFilter = THREE.LinearFilter;
  picture.needsUpdate = true;
  return { picture, width, length };
}

/** Dark under the body, fading over the last part to nothing at the edge. */
function underCar(width: number, length: number, spread: number): (x: number, z: number) => number {
  const fade = (inside: number) => smoothstep(0, 2.2 * spread, inside);
  return (x, z) => fade(width / 2 - Math.abs(x)) * fade(length / 2 - Math.abs(z));
}

function underBoxes({ parts = [], wheels = [], middle, restHeight, width, length }: VehicleBody, spread: number): (x: number, z: number) => number {
  const floors = parts.map((b): Plate => ({ x: b.x - middle.x, z: b.z - middle.z, width: b.width, length: b.length, up: restHeight + b.y - b.height / 2 }));
  const treads = wheels.flatMap((b) => TYRE.map((t): Plate => ({ x: b.x - middle.x, z: b.z - middle.z, width: b.width, length: t.length * b.length, up: t.up })));
  /** The boxes overlap, so the one that hides most counts. */
  const most = (plates: Plate[], x: number, z: number) => plates.reduce((sum, p) => Math.max(sum, hidden(p, x, z)), 0);
  return (x, z) => {
    const light = (1 - most(floors, x, z)) * (1 - most(treads, x, z));
    const past = Math.hypot(Math.max(0, Math.abs(x) - width / 2), Math.max(0, Math.abs(z) - length / 2));
    return (1 - light ** SUN) * smoothstep(spread, 0.3 * spread, past);
  };
}

/** Share of the light of an evenly bright sky that a plate keeps from a place on the road. */
function hidden({ x, z, width, length, up }: Plate, atX: number, atZ: number): number {
  const [x0, x1] = [(x - width / 2 - atX) / up, (x + width / 2 - atX) / up];
  const [z0, z1] = [(z - length / 2 - atZ) / up, (z + length / 2 - atZ) / up];
  return corner(x1, z1) - corner(x0, z1) - corner(x1, z0) + corner(x0, z0);
}

/** The same for a plate with one corner straight above, reaching a and b times its height to the sides (the "view factor" of heat engineers). */
function corner(a: number, b: number): number {
  const [p, q] = [Math.hypot(1, a), Math.hypot(1, b)];
  return ((a / p) * Math.atan(b / p) + (b / q) * Math.atan(a / q)) / (2 * Math.PI);
}

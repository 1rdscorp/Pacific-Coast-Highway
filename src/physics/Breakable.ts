/** Things beside the road that give way when a vehicle hits them, and what they are made of. */
import * as THREE from 'three';
import { PHYSICS } from '../config/physics';

/**
 * A sign or a post. Whoever draws it hands this to the physics, which decides when it falls and where it goes.
 *
 * Its own frame stands on the ground under its middle: +x runs across the plates, +y up and +z out of their printed side.
 */
export interface Breakable {
  /** A road sign, a postmile paddle on its thin steel post, a plastic marker post, which bends but never breaks, or a traffic cone, which only stands there. */
  kind: 'sign' | 'paddle' | 'marker' | 'cone';
  /** Map position, and three.js rotation.y. */
  x: number; y: number; z: number;
  yaw: number;
  /** Upright posts, `thick` metres square, that reach from the ground to `top`. */
  posts: readonly { x: number; z: number; top: number; thick: number }[];
  /** Flat plates. x, y, z is the middle. A diamond is measured from corner to corner. */
  plates: readonly { x: number; y: number; z: number; width: number; height: number; diamond: boolean }[];
  /** From further away than this it is not drawn, metres. */
  readonly visible: number;
  /** Cuts through the posts at these heights, one for each: from now on only what is above them moves, and stumps stay. */
  cut(heights: number[]): void;
  /** Shows it moved from where it stands by `motion`, which works on map coordinates. */
  move(motion: THREE.Matrix4): void;
  /** Shows it standing as if nothing had happened. */
  stand(): void;
  /** It has been knocked over. For whoever counts that. */
  struck?(): void;
}

/** One post or plate as a box with a weight. A diamond is a square box standing on its corner, measured from corner to corner. */
export interface Slab {
  shape: 'post' | 'plate' | 'diamond';
  x: number; y: number; z: number;
  width: number; height: number; depth: number;
  mass: number;
}

export interface Weight {
  mass: number;
  /** Centre of mass. */
  centre: THREE.Vector3;
  /** Turning resistance about the x, y and z axes through it, kg m^2. */
  inertia: THREE.Vector3;
}

/** Plates are really 3 mm thick. A thicker one lies a little above the ground, which is never drawn quite as it feels. */
const PLATE_DEPTH = 0.05;
/** Points on a post that can touch a vehicle are this far apart, metres. */
const SPACING = 0.3;
/** Plates wider than this get extra points along their edges, metres. */
const WIDE = 1.5;
/** Nothing turns more easily about one axis than this share of the slowest one. A bare post would spin like a needle. */
const STEADY = 0.03;

/** What is left of it above `heights`, one for each post. */
export function slabsOf(thing: Breakable, heights: number[]): Slab[] {
  const { post, plate } = thing.kind === 'marker' ? { post: 0, plate: 0 } : PHYSICS.scenery.breakaway[thing.kind];
  return [
    ...thing.posts.map((p, k): Slab => {
      const height = p.top - heights[k]!;
      return { shape: 'post', x: p.x, y: p.top - height / 2, z: p.z, width: p.thick, height, depth: p.thick, mass: height * post };
    }),
    ...thing.plates.map(({ x, y, z, width, height, diamond }): Slab => {
      const mass = width * height * (diamond ? 0.5 : 1) * plate;
      return { shape: diamond ? 'diamond' : 'plate', x, y, z, width, height, depth: PLATE_DEPTH, mass };
    }),
  ];
}

export function weigh(slabs: Slab[]): Weight {
  const mass = slabs.reduce((sum, s) => sum + s.mass, 0);
  const centre = new THREE.Vector3();
  for (const s of slabs) centre.addScaledVector(at.set(s.x, s.y, s.z), s.mass / mass);
  const inertia = new THREE.Vector3();
  for (const s of slabs) {
    const { x, y, z } = at.set(s.x, s.y, s.z).sub(centre);
    const spread = s.shape === 'diamond' ? 0.5 : 1; // its weight is nearer the middle
    const [w, h, d] = [spread * s.width ** 2, spread * s.height ** 2, s.depth ** 2];
    inertia.x += s.mass * ((h + d) / 12 + y * y + z * z);
    inertia.y += s.mass * ((w + d) / 12 + x * x + z * z);
    inertia.z += s.mass * ((w + h) / 12 + x * x + y * y);
  }
  const least = STEADY * Math.max(inertia.x, inertia.y, inertia.z);
  inertia.set(Math.max(inertia.x, least), Math.max(inertia.y, least), Math.max(inertia.z, least));
  return { mass, centre, inertia };
}

/** The places on it that a vehicle can touch, measured from `centre`. */
export function pointsOn(slabs: Slab[], centre: THREE.Vector3): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const add = (s: Slab, across: number, up: number): void => {
    out.push(new THREE.Vector3(s.x + (across * s.width) / 2, s.y + (up * s.height) / 2, s.z).sub(centre));
  };
  for (const s of slabs) {
    if (s.shape === 'post') {
      const steps = Math.max(1, Math.round(s.height / SPACING));
      for (let k = 0; k <= steps; k++) add(s, 0, (2 * k) / steps - 1);
    } else if (s.shape === 'diamond') {
      add(s, -1, 0);
      add(s, 1, 0);
      add(s, 0, -1);
      add(s, 0, 1);
    } else for (const across of s.width > WIDE ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1]) for (const up of [-1, 1]) add(s, across, up);
  }
  return out;
}

const at = new THREE.Vector3();

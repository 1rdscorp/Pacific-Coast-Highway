/**
 * The lamps on one rigid part of a vehicle: a car, a tractor or a trailer. They are found in its model by the names of their materials (docs/MODELS.md):
 * where their lenses are, which way they face and how large they are. The vehicle says whether it brakes, reverses or signals, and world/light/Lamps.ts asks once
 * per frame how bright each lamp is, lets the lenses glow, and lights the world with them.
 */
import * as THREE from 'three';
import type { Outside } from './Vehicle';

/** The turn signals of one side are one kind, in front, at the back and in between. */
export type SignalLamp = 'indicator_left' | 'indicator_right';
export type LampKind = 'headlight' | 'taillight' | 'markerlight' | 'brakelight' | 'reverselight' | SignalLamp;
const KINDS: readonly LampKind[] = ['headlight', 'taillight', 'markerlight', 'brakelight', 'reverselight', 'indicator_left', 'indicator_right'];
export const isSignal = (kind: LampKind): kind is SignalLamp => kind.startsWith('indicator');
/** The license plate, which has a small lamp above it. */
const PLATE = 'plate';

/**
 * What a real lamp of each kind gives, straight ahead: candela of one lamp, and candela per square metre of its lens. Tail and brake lamps and the turn signal at
 * the back were measured on a mid-size sedan of 2018 by the US government (NHTSA), the others are in the middle of what the rule FMVSS 108 allows. `seen` is as
 * bright as a lens is painted at night: more would lose its colour and the smooth edge around it. How bright it really is shows in its glare.
 */
const SIGNAL = { candela: 290, lens: 21_000, seen: 1.3 };
const LOOKS: Record<LampKind, { candela: number; lens: number; seen: number }> = {
  headlight: { candela: 1000, lens: 40_000, seen: 14 },
  taillight: { candela: 9, lens: 440, seen: 0.9 },
  markerlight: { candela: 2.5, lens: 400, seen: 1.6 },
  brakelight: { candela: 150, lens: 7300, seen: 4.5 },
  reverselight: { candela: 120, lens: 33_000, seen: 6 },
  indicator_left: SIGNAL,
  indicator_right: SIGNAL,
};
/**
 * Turn signals have to be seen beside a headlight: in front they give this many times as much as at the back. Those of two cars that NHTSA has measured gave 700 to
 * 980 candela. The small ones in the mirrors and on the sides are only for whoever is beside the vehicle.
 */
const SIGNALS = { ahead: 2.6, back: 1, aside: 0.05 };
/** Which way a turn signal shines. */
type Way = keyof typeof SIGNALS;
/**
 * The glass of a turn signal goes round the corner of the body, but the law wants its light straight ahead or straight back. So those that are no further than
 * this from the first or from the last lamp of a body shine that way, and what is in between shines to the side, metres.
 */
const ENDS = 0.6;
/**
 * Which way the law wants the light of the others, however their glass goes round the corner of the body: straight ahead or straight back. Marker lamps shine the
 * way that they face.
 */
const SHINES: Partial<Record<LampKind, 1 | -1>> = { headlight: 1, taillight: -1, brakelight: -1, reverselight: -1 };
/** What faces that way less than this is the edge of a lens, as the cosine of the angle. */
const EDGE = 0.4;
/**
 * A thin line of light across the nose glows, but nobody is dazzled by it. So close to the middle, metres, a headlight only counts as a lamp if there is none
 * further out, as on a motorcycle.
 */
const LINE = 0.45;
/** By day some lamps have to be brighter than they are to be noticed on a screen, units of the game. */
const BY_DAY: Partial<Record<LampKind, number>> = { headlight: 4, taillight: 0.3, brakelight: 0.6, reverselight: 5, indicator_left: 1.6, indicator_right: 1.6 };
/** Lamps that run by day give so much of the light of a headlight, as seen from in front. */
export const DAYTIME = 0.8;
/**
 * Pieces of a lens or a plate that are no further apart than this belong together, and a lamp that is longer than the second number is a row of several,
 * metres.
 */
const APART = 0.12;
const LONG = 0.4;
/** A lamp that is no further from the middle than this has no other one on the other side, metres. */
const MIDDLE = 0.05;
/** Lamps do not come on or go out in no time, seconds. */
const FADES = 0.05;
/**
 * Where headlights are on a model that has no lenses for them: this share of its width from the middle, so many metres above its lowest point and behind its
 * front end.
 */
const USUAL = { aside: 0.36, up: 0.7, behind: 0.3 };

/** One lamp, in the frame of the body that it is on. */
export interface Lens {
  kind: LampKind;
  /** Its middle, and the way it faces, one unit long. */
  at: THREE.Vector3;
  facing: THREE.Vector3;
  /** Square metres, half its largest size in metres, and how much of a lamp it is: a long one is a row of several. */
  area: number;
  half: number;
  share: number;
  /** Of a turn signal: which way it shines. */
  way?: Way;
}

export class BodyLamps {
  /** Set by the vehicle. A trailer that stands by itself has no current. */
  brake = false;
  reverse = false;
  current = true;
  /** The turn signals of this side are lit at this moment. */
  left = false;
  right = false;
  readonly lenses: readonly Lens[];
  /**
   * Where the two headlights are, left and right, and of each kind of lamp at the back the two largest: small round ones in the bumper are not what lights
   * the road. A lamp that has no other one on the other side is there twice.
   */
  readonly front: readonly [THREE.Vector3, THREE.Vector3];
  readonly back: Partial<Record<LampKind, readonly [THREE.Vector3, THREE.Vector3]>> = {};
  /** The largest turn signal of each side that shines ahead, and the largest that shines back. */
  readonly signals: Readonly<Record<'ahead' | 'back', Readonly<Partial<Record<SignalLamp, THREE.Vector3>>>>>;
  /** How far each kind is lit at this moment, 0 to 1. */
  readonly lit: Record<LampKind, number> = { headlight: 0, taillight: 0, markerlight: 0, brakelight: 0, reverselight: 0, indicator_left: 0, indicator_right: 0 };
  /** The upper edge of the license plate at the back, if there is one. */
  readonly plate: THREE.Vector3 | null;
  private readonly glass: Record<LampKind, THREE.MeshStandardMaterial[]> = {
    headlight: [], taillight: [], markerlight: [], brakelight: [], reverselight: [], indicator_left: [], indicator_right: [],
  };

  constructor(model: THREE.Object3D) {
    model.updateWorldMatrix(true, true);
    const toBody = new THREE.Matrix4().copy((model.parent ?? model).matrixWorld).invert();
    const pieces: Lens[] = [];
    const plates: THREE.Vector3[] = [];
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshStandardMaterial;
      const into = new THREE.Matrix4().multiplyMatrices(toBody, o.matrixWorld);
      if (material.name === PLATE) plates.push(...cornersAtTheBack(o, into));
      const kind = KINDS.find((name) => name === material.name);
      if (!kind) return;
      if (!this.glass[kind].includes(material)) this.glass[kind].push(material);
      pieces.push(...trianglesOf(o, kind, into));
    });
    const rear = Math.min(...plates.map(({ z }) => z));
    const box = new THREE.Box3().setFromPoints(plates.filter(({ z }) => z < rear + APART)); // the one in front may have a back, too
    this.plate = plates.length ? box.getCenter(new THREE.Vector3()).setY(box.max.y) : null;
    this.lenses = lampsOf(pieces);
    const pair = (kind: LampKind): readonly [THREE.Vector3, THREE.Vector3] | undefined => {
      const largest = (side: 1 | -1) => this.lenses.filter((l) => l.kind === kind && l.at.x * side > MIDDLE).sort((a, b) => b.area - a.area)[0];
      const [left, right] = [largest(1), largest(-1)];
      const [one, other] = [left ?? right, right ?? left];
      return one && other && [one.at, other.at];
    };
    for (const kind of KINDS) if (!isSignal(kind)) this.back[kind] = pair(kind);
    const signals = (way: Way) => Object.fromEntries((['indicator_left', 'indicator_right'] as const).flatMap((kind) => {
      const largest = this.lenses.filter((l) => l.kind === kind && l.way === way).sort((a, b) => b.area - a.area)[0];
      return largest ? [[kind, largest.at]] : [];
    }));
    this.signals = { ahead: signals('ahead'), back: signals('back') };
    const front = pair('headlight');
    this.front = front && !this.single('headlight') ? front : usualPlaces(model, toBody);
    for (const l of this.lenses) if (this.single(l.kind)) l.share /= 2;
  }

  /** Whether there is only one lamp of a kind at the back, as the reverse lamp of many trailers. */
  single(kind: LampKind): boolean {
    const places = this.back[kind];
    return !!places && places[0] === places[1];
  }

  /**
   * Once per frame. `lights` is how the headlights are switched, `daytime` whether the lamps that run by day are on. `unit` is what one candela per square
   * metre is in the units of the game.
   */
  shine(dt: number, lights: Outside['headlights'], daytime: boolean, unit: number): void {
    const { lit, current, left, right } = this;
    const on = current && lights !== 'off';
    const wanted: Record<LampKind, number> = {
      headlight: on ? 1 : current && daytime ? DAYTIME : 0,
      taillight: Number(on), markerlight: Number(on), brakelight: Number(current && this.brake), reverselight: Number(current && this.reverse),
      indicator_left: Number(current && left), indicator_right: Number(current && right),
    };
    for (const kind of KINDS) {
      lit[kind] += Math.sign(wanted[kind] - lit[kind]) * Math.min(Math.abs(wanted[kind] - lit[kind]), dt / FADES);
      const bright = lit[kind] * brightnessOf(kind, unit);
      for (const material of this.glass[kind]) material.emissiveIntensity = bright;
    }
  }
}

/** A model without a material called `headlight` lights the road all the same. */
function usualPlaces(model: THREE.Object3D, toBody: THREE.Matrix4): [THREE.Vector3, THREE.Vector3] {
  const { min, max } = new THREE.Box3().setFromObject(model).applyMatrix4(toBody);
  return [1, -1].map((side) => new THREE.Vector3((side * USUAL.aside * (max.x - min.x)), min.y + USUAL.up, max.z - USUAL.behind)) as [THREE.Vector3, THREE.Vector3];
}

/** How bright the lens of a lit lamp is painted. `unit` is what one candela per square metre is in the units of the game. */
export function brightnessOf(kind: LampKind, unit: number): number {
  const { lens, seen } = LOOKS[kind];
  return Math.min(seen, Math.max(lens * unit, BY_DAY[kind] ?? 0));
}
/** Candela of one lamp of a kind, straight ahead. For a turn signal that is one at the back. */
export const candelaOf = (kind: LampKind): number => LOOKS[kind].candela;
/** And of a turn signal that shines this way. */
export const signalCandela = (way: Way): number => SIGNAL.candela * SIGNALS[way];

/** The corners of all triangles that face backwards. */
function cornersAtTheBack(mesh: THREE.Mesh, into: THREE.Matrix4): THREE.Vector3[] {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const index = geometry.getIndex();
  const [at, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  const turn = new THREE.Matrix3().getNormalMatrix(into);
  const corners = Array.from({ length: (index ?? at).count }, (_, k) => (index ? index.getX(k) : k));
  return corners.filter((k) => normal && new THREE.Vector3().fromBufferAttribute(normal, k).applyMatrix3(turn).normalize().z < -0.5)
    .map((k) => new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
}

/** Every triangle as a tiny lens. */
function trianglesOf(mesh: THREE.Mesh, kind: LampKind, into: THREE.Matrix4): Lens[] {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const at = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const list: Lens[] = [];
  for (let k = 0; k < (index ?? at).count; k += 3) {
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(into);
    const [a, b, c] = [corner(k), corner(k + 1), corner(k + 2)];
    const facing = b.clone().sub(a).cross(c.clone().sub(a));
    const area = facing.length() / 2;
    if (area > 1e-9) list.push({ kind, at: a.add(b).add(c).divideScalar(3), facing: facing.normalize(), area, half: 0, share: 1 });
  }
  return list;
}

/** The side of cubes so small that all pieces in one of them belong together, metres, and the number of a cube: those around it differ from it by fixed steps. */
const SIDE = APART / Math.sqrt(3);
const cube = (x: number, y: number, z: number): number => x + 1e5 * (y + 1e5 * z);
const steps = (far: number): number[] => {
  const ways = Array.from({ length: 2 * far + 1 }, (_, k) => k - far);
  return ways.flatMap((x) => ways.flatMap((y) => ways.filter((z) => Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) === far).map((z) => cube(x, y, z))));
};
/** From a cube to those that touch it, and to those that a piece may still be close enough to. */
const [BESIDE, BEYOND] = [steps(1), steps(2)];

/**
 * Puts pieces together that lie close to one another. A lens may have ten thousand triangles, so not every one is compared with all the others: one pair that is
 * close enough joins two cubes, and what is joined already is not looked at again.
 */
function groups(pieces: Lens[]): Lens[][] {
  const left = new Map<number, Lens[]>();
  for (const piece of pieces) {
    const { x, y, z } = piece.at;
    const number = cube(Math.floor(x / SIDE), Math.floor(y / SIDE), Math.floor(z / SIDE));
    const there = left.get(number);
    if (there) there.push(piece);
    else left.set(number, [piece]);
  }
  const all: Lens[][] = [];
  for (const [first] of left) {
    const own: [cube: number, pieces: Lens[]][] = [];
    const take = (number: number): void => {
      own.push([number, left.get(number)!]);
      left.delete(number);
    };
    take(first);
    // the cubes that touch come first, because then there is hardly ever anything left beyond them
    for (let [touching, beyond] = [0, 0]; beyond < own.length;) {
      const [[number, mine], ways] = touching < own.length ? [own[touching++]!, BESIDE] : [own[beyond++]!, BEYOND];
      for (const way of ways) {
        if (left.get(number + way)?.some((p) => mine.some((q) => q.at.distanceToSquared(p.at) <= APART * APART))) take(number + way);
      }
    }
    all.push(own.flatMap(([, list]) => list));
  }
  return all;
}

/** All lamps of a body, made out of the triangles of their lenses. */
export function lampsOf(pieces: readonly Lens[]): Lens[] {
  const lenses = KINDS.flatMap((kind) => gathered(shining(kind, pieces.filter((p) => p.kind === kind))));
  for (const { kind, facing } of lenses) if (SHINES[kind]) facing.set(0, 0, SHINES[kind]);
  aim(lenses);
  return lenses;
}

/** The pieces of one kind from which its light comes: those that face the way it goes. If none of them does, all count. */
function shining(kind: LampKind, pieces: Lens[]): Lens[] {
  const way = SHINES[kind];
  if (!way) return pieces;
  const outer = kind === 'headlight' ? pieces.filter(({ at }) => Math.abs(at.x) > LINE) : [];
  const all = outer.length ? outer : pieces;
  const there = all.filter(({ facing }) => facing.z * way > EDGE);
  return there.length ? there : all;
}

/** Makes lamps out of their pieces. One that is longer than LONG becomes a row of several, all as long as each other: so both of its ends look the same. */
function gathered(pieces: Lens[]): Lens[] {
  const lenses: Lens[] = [];
  for (const own of groups(pieces)) {
    const { min: { x: from }, max: { x: to } } = new THREE.Box3().setFromPoints(own.map(({ at }) => at));
    const long = to - from;
    const parts = Math.max(1, Math.ceil(long / LONG));
    for (let k = 0; k < parts; k++) {
      const part = parts === 1 ? own : own.filter(({ at }) => Math.min(parts - 1, Math.floor(((at.x - from) / long) * parts)) === k);
      if (part.length) lenses.push(asOne(part));
    }
  }
  // what a kind of lamp gives is meant for one on the left and one on the right, however many pieces of glass there are; marker lamps count one by one
  const area = lenses.reduce((sum, l) => sum + l.area, 0);
  for (const l of lenses) l.share = l.kind === 'markerlight' ? 1 : (2 * l.area) / area;
  return lenses;
}

/** Finds out which way each turn signal shines, and how much of a lamp it is: on each side there is one in front, one at the back, and as many as there are in between. */
function aim(lenses: readonly Lens[]): void {
  const [first, last] = [Math.max(...lenses.map(({ at }) => at.z)), Math.min(...lenses.map(({ at }) => at.z))];
  const signals = lenses.filter(({ kind }) => isSignal(kind));
  for (const l of signals) {
    l.way = first - l.at.z < ENDS ? 'ahead' : l.at.z - last < ENDS ? 'back' : 'aside';
    if (l.way !== 'aside') l.facing.set(0, 0, l.way === 'ahead' ? 1 : -1);
  }
  for (const l of signals) {
    const together = signals.filter(({ kind, way }) => kind === l.kind && way === l.way).reduce((sum, { area }) => sum + area, 0);
    l.share = SIGNALS[l.way!] * (l.way === 'aside' ? 1 : l.area / together);
  }
}

function asOne(pieces: Lens[]): Lens {
  const area = pieces.reduce((sum, p) => sum + p.area, 0);
  const [at, facing] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const p of pieces) {
    at.addScaledVector(p.at, p.area / area);
    facing.addScaledVector(p.facing, p.area / area);
  }
  const half = pieces.reduce((most, p) => Math.max(most, p.at.distanceTo(at)), 0.01);
  return { kind: pieces[0]!.kind, at, facing: facing.normalize(), area, half, share: 1 };
}

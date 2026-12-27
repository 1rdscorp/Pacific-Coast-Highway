/** Finds the lamps in a model of traffic, once when it has arrived: where they are, which way they shine, and how much of a lamp each lens is. */
import * as THREE from 'three';
import { type LampKind, type Lens, lampsOf } from '../../vehicles/BodyLamps';
import { kindOfLamp, LAMP, type Shape, STEP } from './trafficShape';

/** One lamp, in the frame of the vehicle. */
export interface TrafficLens extends Lens {
  /** Whose number in the page tells how bright it is (LAMP in trafficShape.ts). */
  lamp: number;
}

/** What the player's vehicles call the same lamps, by their numbers. */
const KINDS: Record<number, LampKind> = {
  [LAMP.headlight]: 'headlight', [LAMP.taillight]: 'taillight', [LAMP.brakeLeft]: 'brakelight', [LAMP.brakeRight]: 'brakelight', [LAMP.brakeMiddle]: 'brakelight', [LAMP.reverselight]: 'reverselight',
  [LAMP.signalLeft]: 'indicator_left', [LAMP.signalRight]: 'indicator_right', [LAMP.markerlight]: 'markerlight',
};

/** A thin line of light across the nose glows, but nobody is dazzled by it. So close to the middle, metres, a headlight only counts as a lamp if there is none further out, as on a motorcycle. */
const LINE = 0.45;

/** Which way the law wants the light of each kind, however the glass goes round the corner of the body: straight ahead or straight back. The others shine the way that they face. */
const SHINES: Partial<Record<LampKind, 1 | -1>> = { headlight: 1, taillight: -1, brakelight: -1, reverselight: -1 };
/** What faces that way less than this is the side of a lens, as the cosine of the angle. */
const SIDE = 0.4;

export function lensesOf(shape: Shape): TrafficLens[] {
  const found = piecesOf(shape);
  const further = found.some(({ kind, at }) => kind === 'headlight' && Math.abs(at.x) > LINE);
  const all = further ? found.filter(({ kind, at }) => kind !== 'headlight' || Math.abs(at.x) > LINE) : found;
  // the light comes from the part of the glass that faces the way it goes; a lens that has no such part counts as it is
  const pieces = all.filter(({ kind, facing }) => {
    const way = SHINES[kind];
    return !way || facing.z * way > SIDE || !all.some((p) => p.kind === kind && p.facing.z * way > SIDE);
  });
  const lenses = lampsOf(pieces);
  for (const { kind, facing } of lenses) if (SHINES[kind]) facing.set(0, 0, SHINES[kind]);
  // the only one of its kind counts as one lamp, and not as two
  return lenses.map((l) => ({ ...l, lamp: kindOfLamp(l.kind, l.at.x), share: lenses.some((o) => o !== l && o.kind === l.kind) || l.way ? l.share : l.share / 2 }));
}

/** Every triangle of a lamp as a tiny lens. */
function piecesOf({ position, finish, index, own }: Shape): Lens[] {
  const pieces: Lens[] = [];
  const corner = (k: number) => new THREE.Vector3(position[4 * k]!, position[4 * k + 1]!, position[4 * k + 2]!).multiplyScalar(STEP);
  for (let k = 0; k < own; k += 3) {
    const kind = KINDS[finish[4 * index[k]! + 3]!];
    if (!kind) continue;
    const [a, b, c] = [corner(index[k]!), corner(index[k + 1]!), corner(index[k + 2]!)];
    const facing = b.clone().sub(a).cross(c.clone().sub(a));
    const area = facing.length() / 2;
    if (area > 1e-9) pieces.push({ kind, at: a.add(b).add(c).divideScalar(3), facing: facing.normalize(), area, half: 0, share: 1 });
  }
  return pieces;
}

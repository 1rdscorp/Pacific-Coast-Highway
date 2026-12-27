/**
 * Bakes a model of a vehicle into one shape that wears a single material. Colour, finish and meaning of every material go into the corners of the triangles, and so does the wheel that a corner belongs to.
 * So whatever is made in Blender with plain materials is drawn together with all other vehicles in one go. How a model has to look is told in docs/MODELS.md.
 *
 *   position  half millimetres, so 16 bits reach 16 metres
 *   color     square root of the colour, because dark ones need finer steps, and how much of it is the paint of the single vehicle. For glass: how much it hides
 *   finish    roughness, metal, clear coat, and the kind of thing (KIND). On a license plate the first two are the place on it instead, and on rims and spokes the third is how bright both
 *             of them look together when they turn too fast to be told apart
 *   hub       the middle of the wheel that a corner belongs to, half millimetres; and 0 bodywork, 1 a wheel, 2 one that steers, 3 a person, 4 a kickstand
 *
 * All of traffic is drawn from outside only. What Blender shows from both sides, as it does if nobody tells it otherwise, gets every triangle a second time, turned over: so faces that look inward by mistake
 * leave no holes, just as on the player's vehicle.
 */
import * as THREE from 'three';
import { isGlass, nameInBlender, plainName } from '../../assets/fromBlender';

/** Metres for one step of a place. */
export const STEP = 0.0005;
/** Lamps, by the place of their brightness in the page (trafficPage.ts). */
export const LAMP = { headlight: 1, taillight: 2, brakeLeft: 3, brakeRight: 4, brakeMiddle: 5, reverselight: 6, signalLeft: 7, signalRight: 8, markerlight: 9 } as const;
export type LampName = keyof typeof LAMP;
const KIND = { ...LAMP, plain: 0, plate: 12, reflector: 13, spoke: 14, rim: 15, stripe: 16, words: 17 } as const;
export const { plate: PLATE, reflector: REFLECTOR, spoke: SPOKE, rim: RIM, stripe: STRIPE, words: WORDS } = KIND;
/** What `hub` says in its fourth number. */
export const PART = { body: 0, wheel: 1, steered: 2, person: 3, stand: 4 } as const;

/** A brake lamp that is no further from the middle than this is the high one at the rear window, metres. */
const MIDDLE = 0.35;
/** Share of a rim that is spokes: so much of their colour the disc takes on when they turn too fast to be seen. */
const SPOKES = 0.42;
/** Names of wheels, those of them that steer, of whoever sits in the vehicle, and of what a motorcycle leans on while nobody does. */
const WHEEL = /^wheel_/;
const STEERED = /^wheel_f/;
const PERSON = /^(people|person|driver|passenger|rider)/;
const STAND = /^kickstand/;

/** A shape as the graphics card gets it. */
export interface Corners {
  position: Int16Array;
  normal: Int8Array;
  color: Uint8Array;
  finish: Uint8Array;
  hub: Int16Array;
  index: Uint32Array;
}
/** With how many of the numbers in `index` are the triangles of the model itself, which come first. Behind them are their second sides. */
export interface Shape extends Corners { own: number }
/** `glass` are the windows that one looks through, which are drawn after everything solid. */
export interface Baked { solid: Shape; glass: Shape | null }

/** A mesh of the model with what counts for all of its corners. */
interface Piece {
  mesh: THREE.Mesh;
  look: THREE.MeshPhysicalMaterial;
  /** To the frame of the vehicle. */
  into: THREE.Matrix4;
  part: number;
  /** Middle of its wheel, or where it shrinks to when it is not there, metres. */
  hub: THREE.Vector3;
}

/** Of one level of detail in a model, or of the whole model. `root` is what the origin of the vehicle belongs to. */
export function bake(level: THREE.Object3D, root: THREE.Object3D): Baked {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const pieces = piecesOf(level, toRoot);
  const [solid, glass] = [pieces.filter(({ look }) => !isGlass(look)), pieces.filter(({ look }) => isGlass(look))];
  return { solid: together(solid, spokesOf(solid)), glass: glass.length ? together(glass, 0) : null };
}

/** The same with windows through which nobody can see, as one solid shape. Its solid parts come first. */
export function shut({ solid, glass }: Baked): Corners {
  if (!glass) return solid;
  const corners = solid.position.length / 4;
  const dark = glass.color.map((v, k) => (k % 4 === 3 ? 0 : v)); // what tells how much a window hides is the share of the paint elsewhere
  const both = <T extends Int16Array | Int8Array | Uint8Array | Uint32Array>(a: T, b: ArrayLike<number>): T => {
    const out = new (a.constructor as new (size: number) => T)(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  };
  return {
    position: both(solid.position, glass.position), normal: both(solid.normal, glass.normal), color: both(solid.color, dark), finish: both(solid.finish, glass.finish), hub: both(solid.hub, glass.hub),
    index: both(solid.index, glass.index.map((k) => k + corners)),
  };
}

function piecesOf(level: THREE.Object3D, toRoot: THREE.Matrix4): Piece[] {
  const pieces: Piece[] = [];
  const middles = new Map<THREE.Object3D, THREE.Vector3>();
  level.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const wheel = above(mesh, WHEEL);
    if (wheel && !middles.has(wheel)) middles.set(wheel, new THREE.Box3().setFromObject(wheel).applyMatrix4(toRoot).getCenter(new THREE.Vector3()));
    const part = wheel ? (STEERED.test(calledAs(wheel)) ? PART.steered : PART.wheel) : above(mesh, PERSON) ? PART.person : above(mesh, STAND) ? PART.stand : PART.body;
    pieces.push({
      mesh, look: mesh.material as THREE.MeshPhysicalMaterial, into: new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld), part, hub: wheel ? middles.get(wheel)! : new THREE.Vector3(),
    });
  });
  // somebody shrinks to one point when nobody is in the vehicle, and a kickstand when somebody is: that has to be inside of them
  for (const comes of [PART.person, PART.stand]) {
    const box = new THREE.Box3();
    for (const { mesh, part } of pieces) if (part === comes) box.expandByObject(mesh);
    const middle = box.isEmpty() ? null : box.applyMatrix4(toRoot).getCenter(new THREE.Vector3());
    if (middle) for (const piece of pieces) if (piece.part === comes) piece.hub = middle;
  }
  return pieces;
}

/** What an object is called, however it is spelled: in the second level of detail Blender calls a wheel `wheel_fl.001`. */
export const calledAs = (o: THREE.Object3D): string => plainName(nameInBlender(o) ?? o.name);
/** The object itself, or the first one that it hangs on, with such a name. */
function above(o: THREE.Object3D | null, name: RegExp): THREE.Object3D | null {
  while (o && !name.test(calledAs(o))) o = o.parent;
  return o;
}

/** How bright the spokes make the disc behind them when they cannot be seen any more, 0 to 1. */
function spokesOf(pieces: Piece[]): number {
  let [sum, count] = [0, 0];
  for (const { mesh, look } of pieces) {
    if (look.name !== 'spoke') continue;
    const own = mesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const many = mesh.geometry.getAttribute('position').count;
    for (let k = 0; k < many; k++) sum += look.color.g * (own ? own.getY(k) : 1);
    count += many;
  }
  return count ? (SPOKES * sum) / count : 0;
}

const cornersIn = (pieces: readonly Piece[]): number => pieces.reduce((sum, { mesh }) => sum + mesh.geometry.getAttribute('position').count, 0);
const numbersIn = (pieces: readonly Piece[]): number => pieces.reduce((sum, { mesh: { geometry } }) => sum + (geometry.getIndex() ?? geometry.getAttribute('position')).count, 0);

function together(pieces: Piece[], spokes: number): Shape {
  const seenFromBoth = pieces.filter(({ look }) => look.side === THREE.DoubleSide);
  const [own, corners, numbers] = [numbersIn(pieces), cornersIn(pieces) + cornersIn(seenFromBoth), numbersIn(pieces) + numbersIn(seenFromBoth)];
  const out: Shape = {
    position: new Int16Array(4 * corners), normal: new Int8Array(4 * corners), color: new Uint8Array(4 * corners), finish: new Uint8Array(4 * corners), hub: new Int16Array(4 * corners),
    index: new Uint32Array(numbers), own,
  };
  let [corner, number] = [0, 0];
  for (const [n, piece] of [...pieces, ...seenFromBoth].entries()) {
    const over = n >= pieces.length; // the second side of one that has had its turn
    const { geometry } = piece.mesh;
    const { count } = geometry.getAttribute('position');
    put(piece, out, corner, spokes, over ? -1 : 1);
    if (piece.look.name === 'plate') layOut(out, corner, count);
    const index = geometry.getIndex();
    const many = (index ?? geometry.getAttribute('position')).count;
    // a mirror image shows its triangles from behind
    const [second, third] = piece.into.determinant() < 0 !== over ? [2, 1] : [1, 2];
    for (let k = 0; k + 2 < many; k += 3) {
      out.index[number + k] = corner + (index ? index.getX(k) : k);
      out.index[number + k + 1] = corner + (index ? index.getX(k + second) : k + second);
      out.index[number + k + 2] = corner + (index ? index.getX(k + third) : k + third);
    }
    corner += count;
    number += many;
  }
  return out;
}

const byte = (share: number): number => Math.round(255 * Math.min(1, Math.max(0, share)));
const step = (metres: number): number => Math.max(-32767, Math.min(32767, Math.round(metres / STEP)));

/** The corners of one piece, from this one on. `side` is -1 for its second side. */
function put({ mesh: { geometry }, look, into, part, hub }: Piece, out: Corners, from: number, spokes: number, side: 1 | -1): void {
  const [position, normal, own] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getAttribute('color') as THREE.BufferAttribute | undefined];
  const turn = new THREE.Matrix3().getNormalMatrix(into);
  const painted = look.name === 'paint';
  const glass = isGlass(look);
  const { r, g, b } = painted ? WHITE : look.color;
  const plain = KIND[look.name as keyof typeof KIND] ?? KIND.plain;
  const [rough, metal, coat] = [byte(look.roughness), byte(look.metalness), byte(plain === RIM || plain === SPOKE ? Math.sqrt(spokes) : look.clearcoat ?? 0)];
  for (let k = 0, o = 4 * from; k < position.count; k++, o += 4) {
    at.fromBufferAttribute(position, k).applyMatrix4(into);
    out.position[o] = step(at.x);
    out.position[o + 1] = step(at.y);
    out.position[o + 2] = step(at.z);
    if (normal) way.fromBufferAttribute(normal, k).applyMatrix3(turn).normalize();
    else way.set(0, 1, 0);
    out.normal[o] = Math.round(127 * side * way.x);
    out.normal[o + 1] = Math.round(127 * side * way.y);
    out.normal[o + 2] = Math.round(127 * side * way.z);
    out.color[o] = byte(Math.sqrt(r * (own ? own.getX(k) : 1)));
    out.color[o + 1] = byte(Math.sqrt(g * (own ? own.getY(k) : 1)));
    out.color[o + 2] = byte(Math.sqrt(b * (own ? own.getZ(k) : 1)));
    out.color[o + 3] = glass ? byte(look.opacity * (own?.itemSize === 4 ? own.getW(k) : 1)) : painted ? 255 : 0;
    out.finish[o] = rough;
    out.finish[o + 1] = metal;
    out.finish[o + 2] = coat;
    out.finish[o + 3] = plain || kindOfLamp(look.name, at.x);
    if (part === PART.body) continue;
    out.hub[o] = step(hub.x);
    out.hub[o + 1] = step(hub.y);
    out.hub[o + 2] = step(hub.z);
    out.hub[o + 3] = part;
  }
}

/** Lamps of one name do different things on the left and on the right. */
export function kindOfLamp(name: string, x: number): number {
  if (name === 'brakelight') return Math.abs(x) < MIDDLE ? LAMP.brakeMiddle : x > 0 ? LAMP.brakeLeft : LAMP.brakeRight;
  if (name.startsWith('indicator')) return x > 0 ? LAMP.signalLeft : LAMP.signalRight;
  return LAMP[name as LampName] ?? KIND.plain;
}

/** Tells every corner of a plate where on it it is: across as one reads it, and up. There may be one ahead and one at the back in the same mesh. */
function layOut({ position, normal, finish }: Corners, from: number, count: number): void {
  for (const way of [1, -1]) {
    const own: number[] = [];
    const box = [Infinity, -Infinity, Infinity, -Infinity] as [number, number, number, number];
    for (let k = from; k < from + count; k++) {
      if ((normal[4 * k + 2]! < 0 ? -1 : 1) !== way) continue;
      own.push(k);
      const [x, y] = [way * position[4 * k]!, position[4 * k + 1]!];
      box[0] = Math.min(box[0], x);
      box[1] = Math.max(box[1], x);
      box[2] = Math.min(box[2], y);
      box[3] = Math.max(box[3], y);
    }
    for (const k of own) {
      finish[4 * k] = byte((way * position[4 * k]! - box[0]) / Math.max(1, box[1] - box[0]));
      finish[4 * k + 1] = byte((position[4 * k + 1]! - box[2]) / Math.max(1, box[3] - box[2]));
    }
  }
}

const WHITE = new THREE.Color(1, 1, 1);
const at = new THREE.Vector3();
const way = new THREE.Vector3();

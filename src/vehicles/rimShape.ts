/**
 * Takes a rim apart into what is round and what is not, and works out what the rest looks like when it turns too fast to be seen: a thin round sheet that is, at each
 * distance from the axle, as dense as the spokes are there. It goes by the triangles alone, so it does for any wheel, whether it has spokes, holes or nuts.
 */
import * as THREE from 'three';

/** The attribute that tells how much one sees of a corner: `x + y * blur`, where the blur is 0 at a standstill and 1 at speed. */
export const SHOWN = 'rimShown';
const STAYS = [1, 0] as const;
const GOES = [1, -1] as const;

/** To find out what is round, the wheel is cut into rings and layers of this size, metres, into sectors, and by so many shades of its colours. It is looked at in points this far apart. */
const CUT = { size: 0.005, sectors: 60, shades: 6, apart: 0.009 };
/**
 * Round is where there is something of the same shade in this share of the sectors: dark nuts between bright spokes are not. A triangle belongs to what is not if more than the second
 * share of it is elsewhere, or if more than the third share lies where such triangles reach, so that nothing stays of a ring with holes. That may be too many: where the sheet is as
 * dense as can be, it looks just like something round.
 */
const ROUND = { sectors: 0.9, apart: 0.15, beside: 0.5 };
/** With less than this share of its triangles out of round, or less than this from the innermost to the outermost place of those, metres, a wheel looks the same at any speed. */
const TRIFLE = { share: 0.02, wide: 0.01 };
/** Nothing that reaches further from its hub than this is a wheel, metres. Perhaps somebody has modelled it in centimetres. */
const LARGEST = 1;
/**
 * The spokes are looked at from outside in so many sectors, and in so many narrow rings for each ring of the sheet, in points this far apart, metres. What is seen from there more
 * edge on than the last number, a cosine, does not count.
 */
const LOOK = { sectors: 180, narrow: 3, apart: 0.005, facing: 0.15 };
/** The sheet has so many rings, and corners round the axle. It lies this far in front of the spokes, metres, and where it is thinner than the last number there is none. */
const SHEET = { rings: 20, corners: 32, lift: 0.001, least: 0.03 };

type Triangle = readonly [number, number, number];
/** What was found at one place of the spokes: how far out it is, on which triangle, and how much each of its corners counts there. */
interface Spot { out: number; angle: number; triangle: Triangle; share: Triangle }
/** The sheet at one distance from the axle: how far out it lies, how dense it is, and what it is made of. */
interface Ring { radius: number; out: number; dense: number; spots: readonly Spot[] }

/**
 * The rim once more, with the attribute SHOWN and with the sheet; or null if all of it is round. `toHub` leads from its own frame to one whose x is the axle. `side` is 1
 * if the outside of the wheel is where x is positive there, and -1 if not.
 */
export function withSheet(rim: THREE.BufferGeometry, toHub: THREE.Matrix4, side: 1 | -1): THREE.BufferGeometry | null {
  const position = rim.getAttribute('position');
  const index = rim.getIndex();
  const places = Array.from({ length: position.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(position, k).applyMatrix4(toHub));
  if (!places.every((p) => p.length() < LARGEST)) return null;
  const all = Array.from({ length: Math.floor((index ?? position).count / 3) }, (_, k) => [0, 1, 2].map((c) => (index ? index.getX(3 * k + c) : 3 * k + c)) as unknown as Triangle);
  const spokes = outOfRound(all, places, side, rim.getAttribute('color'));
  if (spokes.size < TRIFLE.share * all.length) return null;
  const rings = ringsOf(all, spokes, places, side, Math.sign(toHub.determinant()));
  return rings && together(rim, all, spokes, rings, toHub, side);
}

/** Goes over a triangle in even steps. Tells of each place how far out it is, how far from the axle, in which direction from that, 0 to 1 for a full turn, and the shares of its corners. */
function walk(triangle: Triangle, places: readonly THREE.Vector3[], side: number, apart: number, look: (out: number, radius: number, angle: number, u: number, v: number, w: number) => void): void {
  const [a, b, c] = triangle.map((i) => places[i]!) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const steps = Math.min(60, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / apart));
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < 2 * (steps - i) - 1; j++) { // the small triangles of a row point up and down in turns
      const third = (j % 2 ? 2 : 1) / 3;
      const u = (i + third) / steps;
      const v = ((j >> 1) + third) / steps;
      const w = 1 - u - v;
      const y = a.y * u + b.y * v + c.y * w;
      const z = a.z * u + b.z * v + c.z * w;
      look((a.x * u + b.x * v + c.x * w) * side, Math.hypot(y, z), Math.atan2(z, y) / (2 * Math.PI) + 0.5, u, v, w);
    }
  }
}

/** The triangles that are not part of something round. */
function outOfRound(all: readonly Triangle[], places: readonly THREE.Vector3[], side: number, colours?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Set<Triangle> {
  const reach = (what: (p: THREE.Vector3) => number) => Math.ceil(places.reduce((most, p) => Math.max(most, what(p)), 0) / CUT.size) + 2;
  const [middle, wide] = [reach((p) => Math.abs(p.x)), reach((p) => Math.hypot(p.y, p.z))];
  const layers = 2 * middle * wide;
  const there = new Uint8Array(layers * CUT.shades * CUT.sectors);
  /** As eyes tell shades apart. Without colours of its own all of the rim has the same. */
  const shades = Float32Array.from(places, (_, i) => (colours ? Math.sqrt(Math.max(colours.getX(i), colours.getY(i), colours.getZ(i))) : 0));
  const cells = all.map((triangle) => {
    const own: number[] = [];
    const [a, b, c] = triangle.map((i) => shades[i]! * CUT.shades) as [number, number, number];
    walk(triangle, places, side, CUT.apart, (out, radius, angle, u, v, w) => {
      const shade = Math.min(CUT.shades - 1, Math.floor(a * u + b * v + c * w));
      const at = shade * layers + (Math.floor(out / CUT.size) + middle) * wide + Math.floor(radius / CUT.size);
      there[at * CUT.sectors + (Math.floor(angle * CUT.sectors) % CUT.sectors)] = 1;
      own.push(at);
    });
    return own;
  });
  const known = new Map<number, boolean>();
  const isRound = (at: number): boolean => {
    if (known.has(at)) return known.get(at)!;
    let sectors = 0;
    for (let s = 0; s < CUT.sectors; s++) {
      // round parts are made of flat pieces, whose middles lie in the next ring: so the neighbours count too
      let found = 0;
      for (let layer = -wide; layer <= wide; layer += wide) for (let ring = -1; ring <= 1; ring++) found |= there[(at + layer + ring) * CUT.sectors + s] ?? 0;
      sectors += found;
    }
    known.set(at, sectors >= ROUND.sectors * CUT.sectors);
    return known.get(at)!;
  };
  const apart = cells.map((own) => own.filter((at) => !isRound(at)).length > ROUND.apart * own.length);
  const reached = new Set(cells.flatMap((own, k) => (apart[k] ? own : [])));
  return new Set(all.filter((_, k) => apart[k] || cells[k]!.filter((at) => reached.has(at)).length > ROUND.beside * cells[k]!.length));
}

/** Looks at the spokes from outside, straight along the axle. Null if nothing of them shows there. `turned` is -1 if `places` are those of a mirrored wheel, and else 1. */
function ringsOf(all: readonly Triangle[], spokes: Set<Triangle>, places: readonly THREE.Vector3[], side: number, turned: number): Ring[] | null {
  const outside = all.filter((triangle) => {
    const [a, b, c] = triangle.map((i) => places[i]!) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    return edge.subVectors(b, a).cross(spot.subVectors(c, a)).normalize().x * side * turned > LOOK.facing;
  });
  const facing = outside.filter((triangle) => spokes.has(triangle));
  if (!facing.length) return null;
  const radii = facing.flatMap((triangle) => triangle.map((i) => Math.hypot(places[i]!.y, places[i]!.z)));
  const [from, to] = [radii.reduce((a, b) => Math.min(a, b)), radii.reduce((a, b) => Math.max(a, b))];
  if (to - from < TRIFLE.wide) return null;
  const { sectors, narrow } = LOOK;
  /** What lies on top, for each narrow ring and sector. */
  const seen = Array.from({ length: SHEET.rings }, () => new Map<number, Spot>());
  /** How far out anything reaches there. The sheet lies in front of it all. */
  const furthest = new Array<number>(SHEET.rings).fill(-Infinity);
  for (const triangle of outside) {
    const own = spokes.has(triangle);
    walk(triangle, places, side, LOOK.apart, (out, radius, angle, u, v, w) => {
      const at = Math.min(SHEET.rings * narrow - 1, Math.floor(((radius - from) / (to - from)) * SHEET.rings * narrow));
      if (at < 0 || radius > to) return; // the middle of a flat piece may be nearer to the axle than its ends
      const k = Math.floor(at / narrow);
      furthest[k] = Math.max(furthest[k]!, out);
      if (!own) return;
      const ring = seen[k]!;
      const cell = (at % narrow) * sectors + (Math.floor(angle * sectors) % sectors);
      if (out > (ring.get(cell)?.out ?? -Infinity)) ring.set(cell, { out, angle, triangle, share: [u, v, w] });
    });
  }
  const rings: Ring[] = [];
  seen.forEach((ring, k) => {
    const spots = [...ring.values()];
    const radius = from + ((k ? (k === SHEET.rings - 1 ? k + 1 : k + 0.5) : 0) / SHEET.rings) * (to - from);
    if (spots.length) rings.push({ radius, out: furthest[k]! + SHEET.lift, dense: spots.length / (narrow * sectors), spots });
    else if (rings.length) rings.push({ ...rings.at(-1)!, radius, dense: 0 }); // only round things here
  });
  return rings;
}

/** One geometry of what stays, the spokes, and the sheet. They are painted in this order, so each shows through the next one. */
function together(rim: THREE.BufferGeometry, all: readonly Triangle[], spokes: Set<Triangle>, rings: readonly Ring[], toHub: THREE.Matrix4, side: number): THREE.BufferGeometry {
  const { count } = rim.getAttribute('position');
  const { corners } = SHEET;
  const first = 2 * count; // each corner of the rim is there twice, because some belong to both parts
  const total = first + rings.length * corners;
  const made = new THREE.BufferGeometry();
  const normal = rim.getAttribute('normal');
  const [fromHub, turnToHub] = [toHub.clone().invert(), new THREE.Matrix3().getNormalMatrix(toHub)];
  const turnBack = new THREE.Matrix3().getNormalMatrix(fromHub);
  /** The average over a ring. */
  const mean = ({ spots }: Ring, what: (s: Spot) => number) => spots.reduce((sum, s) => sum + what(s), 0) / spots.length;
  const at = ({ triangle, share }: Spot, of: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, c: number) => triangle.reduce((sum, i, k) => sum + share[k]! * of.getComponent(i, c), 0);

  for (const [name, source] of Object.entries(rim.attributes)) {
    const size = source.itemSize;
    const values = new Float32Array(total * size);
    for (let k = 0; k < count; k++) for (let c = 0; c < size; c++) values[k * size + c] = values[(count + k) * size + c] = source.getComponent(k, c);
    rings.forEach((ring, r) => {
      // colours are those of all spokes together, and places in a picture those of a single one
      const plain = Array.from({ length: size }, (_, c) => (name === 'color' ? mean(ring, (s) => at(s, source, c)) : at(ring.spots[0]!, source, c)));
      const lean = [0, 0]; // of the normals: along the axle, and away from it
      if (name === 'normal') {
        for (const s of ring.spots) {
          edge.set(at(s, source, 0), at(s, source, 1), at(s, source, 2)).applyMatrix3(turnToHub).normalize();
          const angle = (s.angle - 0.5) * 2 * Math.PI;
          lean[0]! += edge.x;
          lean[1]! += edge.y * Math.cos(angle) + edge.z * Math.sin(angle);
        }
      }
      for (let k = 0; k < corners; k++) {
        const [cos, sin] = [Math.cos((k / corners) * 2 * Math.PI), Math.sin((k / corners) * 2 * Math.PI)];
        if (name === 'position') edge.set(ring.out * side, ring.radius * cos, ring.radius * sin).applyMatrix4(fromHub).toArray(plain);
        else if (name === 'normal') edge.set(lean[0]!, lean[1]! * cos, lean[1]! * sin).applyMatrix3(turnBack).normalize().toArray(plain);
        values.set(plain, (first + r * corners + k) * size);
      }
    });
    made.setAttribute(name, new THREE.BufferAttribute(values, size));
  }
  if (!normal) made.computeVertexNormals();

  const shown = new Float32Array(total * 2);
  for (let k = 0; k < count; k++) {
    shown.set(STAYS, 2 * k);
    shown.set(GOES, 2 * (count + k));
  }
  rings.forEach(({ dense }, r) => { for (let k = 0; k < corners; k++) shown.set([0, dense], 2 * (first + r * corners + k)); });
  made.setAttribute(SHOWN, new THREE.BufferAttribute(shown, 2));

  const order = [...all.filter((t) => !spokes.has(t)).flat(), ...all.filter((t) => spokes.has(t)).flat().map((i) => i + count)];
  const outwards = side * toHub.determinant() > 0;
  for (let r = 1; r < rings.length; r++) {
    if (Math.max(rings[r - 1]!.dense, rings[r]!.dense) < SHEET.least) continue;
    for (let k = 0; k < corners; k++) {
      const next = (k + 1) % corners;
      const [a, b, c, d] = [(r - 1) * corners + k, r * corners + k, r * corners + next, (r - 1) * corners + next].map((i) => first + i) as [number, number, number, number];
      order.push(...(outwards ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
    }
  }
  made.setIndex(order);
  return made;
}

const edge = new THREE.Vector3();
const spot = new THREE.Vector3();

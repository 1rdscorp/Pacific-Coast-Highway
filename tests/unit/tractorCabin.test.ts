/** The inside of the truck: what the game looks for there, and what the driver has to see from his seat. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Matrix4, Quaternion, Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Gauge, type Needle } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';

const models = resolve(__dirname, '../../public/models');
const file = readFileSync(resolve(models, 'vehicles/tractor.glb'));
const list = JSON.parse(readFileSync(resolve(models, 'models.json'), 'utf8')) as { models: Record<string, { made?: string }> };
/** A model of your own may have another cabin, or none. */
const placeholder = list.models['tractor']?.made === createHash('sha256').update(file).digest('hex').slice(0, 16);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(new Uint8Array(file))).getRoot();
const find = (name: string): Node | undefined => root.listNodes().find((n) => n.getName() === name);
const node = (name: string): Node => find(name)!;
const under = (top: Node): Node[] => [top, ...top.listChildren().flatMap(under)];

const EYE = new Vector3(...(PHYSICS.truck.views.driver as [number, number, number]));
const NEEDLES = Object.entries(GAUGES.truck) as [Needle, Gauge][];
/** The readings that have a number on their dial. */
const NUMBERS: Record<Needle, number[]> = {
  needle_speed: [0, 10, 20, 30, 40, 50, 60, 70, 80], needle_revs: [0, 500, 1000, 1500, 2000, 2500], needle_fuel: [0, 0.5, 1], needle_coolant: [100, 175, 250],
  needle_oil: [0, 50, 100], needle_boost: [0, 20, 40], needle_air_front: [0, 50, 100, 150], needle_air_rear: [0, 50, 100, 150], needle_braking: [0, 50, 100],
};

/** Corners of all triangles in the frame of the truck, three by three, with the material and the object of each triangle. */
interface Shape { at: Float64Array; uv: Float32Array | null; material: string; owner: string; balls: Float64Array }
/** So many triangles, one after the other, have a ball round them: a ray that misses the ball need not look at them. */
const FEW = 48;
function ballsRound(at: Float64Array): Float64Array {
  const balls = new Float64Array(Math.ceil(at.length / (9 * FEW)) * 4);
  for (let b = 0; b < balls.length / 4; b++) {
    const part = at.subarray(b * 9 * FEW, (b + 1) * 9 * FEW);
    const [low, high] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)];
    const v = new Vector3();
    for (let k = 0; k < part.length; k += 3) {
      v.fromArray(part, k);
      low.min(v);
      high.max(v);
    }
    low.add(high).multiplyScalar(0.5).toArray(balls, b * 4);
    balls[b * 4 + 3] = low.distanceTo(high);
  }
  return balls;
}
function shapes(nodes: Node[], turn = 0): Shape[] {
  return nodes.filter((n) => n.getMesh()).flatMap((n) => {
    const place = new Matrix4().fromArray(n.getWorldMatrix());
    if (turn && n.getName() === 'steering_wheel') place.multiply(new Matrix4().makeRotationZ(turn));
    return n.getMesh()!.listPrimitives().map((p) => {
      const [index, position, picture] = [p.getIndices()!, p.getAttribute('POSITION')!, p.getAttribute('TEXCOORD_0')];
      const count = index.getCount();
      const [at, uv, v, e] = [new Float64Array(count * 3), picture ? new Float32Array(count * 2) : null, new Vector3(), [] as number[]];
      for (let k = 0; k < count; k++) {
        v.fromArray(position.getElement(index.getScalar(k), e)).applyMatrix4(place).toArray(at, k * 3);
        if (uv) uv.set(picture!.getElement(index.getScalar(k), e).slice(0, 2), k * 2);
      }
      return { at, uv, material: p.getMaterial()!.getName(), owner: n.getName(), balls: ballsRound(at) };
    });
  });
}

/** How far along a ray from `o` over `d` (1 is its end) the triangle that begins at `t` lies, or Infinity. */
function meets(at: Float64Array, t: number, o: Vector3, d: Vector3): number {
  const [ax, ay, az] = [at[t]!, at[t + 1]!, at[t + 2]!];
  const [ux, uy, uz, vx, vy, vz] = [at[t + 3]! - ax, at[t + 4]! - ay, at[t + 5]! - az, at[t + 6]! - ax, at[t + 7]! - ay, at[t + 8]! - az];
  const [px, py, pz] = [d.y * vz - d.z * vy, d.z * vx - d.x * vz, d.x * vy - d.y * vx];
  const det = ux * px + uy * py + uz * pz;
  if (Math.abs(det) < 1e-14) return Infinity;
  const [sx, sy, sz] = [o.x - ax, o.y - ay, o.z - az];
  const u = (sx * px + sy * py + sz * pz) / det;
  if (u < 0 || u > 1) return Infinity;
  const [qx, qy, qz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux];
  const v = (d.x * qx + d.y * qy + d.z * qz) / det;
  if (v < 0 || u + v > 1) return Infinity;
  const far = (vx * qx + vy * qy + vz * qz) / det;
  return far > 1e-6 ? far : Infinity;
}

/** What is first in the way from the eye, or another place, over `d`, up to `reach` times as far. */
function first(from: Shape[], d: Vector3, reach = 1, eye = EYE): { far: number; shape: Shape | null } {
  let [far, shape]: [number, Shape | null] = [reach, null];
  const long = d.lengthSq();
  for (const s of from) for (let b = 0; b < s.balls.length; b += 4) {
    const [x, y, z, r] = [s.balls[b]! - eye.x, s.balls[b + 1]! - eye.y, s.balls[b + 2]! - eye.z, s.balls[b + 3]!];
    const along = Math.max(0, (x * d.x + y * d.y + z * d.z) / long);
    if ((x - along * d.x) ** 2 + (y - along * d.y) ** 2 + (z - along * d.z) ** 2 > r * r) continue;
    const end = Math.min(s.at.length, ((b / 4) + 1) * FEW * 9);
    for (let t = (b / 4) * FEW * 9; t < end; t += 9) {
      const hit = meets(s.at, t, eye, d);
      if (hit < far) [far, shape] = [hit, s];
    }
  }
  return { far, shape };
}

/** Whether a place is less than 2.5 cm away from one of these shapes. */
function beside(from: Shape[], p: Vector3): boolean {
  const [corner, near] = [[new Vector3(), new Vector3(), new Vector3()] as const, new Vector3()];
  return from.some(({ at }) => {
    for (let t = 0; t < at.length; t += 9) {
      corner.forEach((c, k) => c.fromArray(at, t + k * 3));
      if (new Triangle(...corner).closestPointToPoint(p, near).distanceTo(p) < 0.025) return true;
    }
    return false;
  });
}

/** Share of places that the driver sees, if only `walls` are in the way. */
const seen = (places: Vector3[], walls: Shape[]): number => places.filter((p) => !first(walls, p.clone().sub(EYE), 0.99).shape).length / places.length;

const cabin = find('cabin') ? under(node('cabin')) : [];
/** All that stands in the driver's way with the wheel turned like this: not the windows, not what he looks at. */
const walls = (turn: number, without: RegExp): Shape[] => (
  shapes([...under(node('body')), ...cabin], turn).filter((s) => s.material !== 'glass' && !without.test(s.owner) && !without.test(s.material)));

/** Middle and own axes of a needle: `axis` points away from the driver, `up` is straight up on the dial, `right` his right. */
function dial(name: Needle): { middle: Vector3; axis: Vector3; up: Vector3; right: Vector3; tip: Vector3 } {
  const n = node(name);
  const turn = new Quaternion(...n.getWorldRotation());
  const [axis, tip] = [new Vector3(0, 0, 1).applyQuaternion(turn), new Vector3(0, 1, 0).applyQuaternion(turn)];
  const up = new Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
  return { middle: new Vector3(...n.getWorldTranslation()), axis, up, right: axis.clone().cross(up), tip };
}
/** The place on a dial `r` metres from its middle, `angle` degrees clockwise from the top. */
const onDial = ({ middle, up, right }: ReturnType<typeof dial>, r: number, angle: number): Vector3 => (
  middle.clone().addScaledVector(up, r * Math.cos((angle * Math.PI) / 180)).addScaledVector(right, r * Math.sin((angle * Math.PI) / 180)));

/** Brightness, 0 to 255, at texture coordinates of a PNG file with 8 bits for each of red, green and blue. */
function reader(image: Uint8Array): (u: number, v: number) => number {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  const parts: Uint8Array[] = [];
  for (let at = 8; at < image.length;) {
    const size = view.getUint32(at);
    if (String.fromCharCode(...image.subarray(at + 4, at + 8)) === 'IDAT') parts.push(image.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const row = width * 3;
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let k = 0; k < row; k++) {
      const [a, b, c] = [k < 3 ? 0 : out[y * row + k - 3]!, y ? out[(y - 1) * row + k]! : 0, k < 3 || !y ? 0 : out[(y - 1) * row + k - 3]!];
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter!]!;
      out[y * row + k] = raw[y * (row + 1) + 1 + k]! + guess;
    }
  }
  return (u, v) => {
    const at = (Math.min(height - 1, Math.floor(v * height)) * width + Math.min(width - 1, Math.floor(u * width))) * 3;
    return (out[at]! + out[at + 1]! + out[at + 2]!) / 3;
  };
}

describe.runIf(placeholder)('the cabin of the placeholder tractor', () => {
  it('has everything the game looks for, in an object that it can leave out from far away', () => {
    const names = cabin.map((n) => n.getName());
    expect(names).toEqual(expect.arrayContaining(['steering_wheel', 'display', 'screen', ...NEEDLES.map(([name]) => name)]));
    expect(find('cabin_far')).toBeDefined();
    const materials = shapes(cabin).map((s) => s.material);
    expect(materials).toEqual(expect.arrayContaining(['interior', 'gauge', 'display', 'screen']));
    expect(materials.filter((name) => !/^(interior(_.*)?|gauge|display|screen)$/.test(name)), 'everything inside has the light of the cabin').toEqual([]);
    expect(shapes([node('body')]).some((s) => s.material.startsWith('interior')), 'what one sees from behind is no heavier for it').toBe(false);
  });

  it('has needles that turn about the axis of their dial and point to the beginning of the scale', () => {
    for (const [name, { turns }] of NEEDLES) {
      const { middle, axis, up, right, tip } = dial(name);
      expect(axis.dot(middle.clone().sub(EYE).normalize()), `${name} points away from the driver`).toBeGreaterThan(0.9);
      expect((Math.atan2(right.dot(tip), up.dot(tip)) * 180) / Math.PI, name).toBeCloseTo(-turns / 2, 1);
      const own = node(name).getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!;
      const [low, high] = [own.getMin([]), own.getMax([])];
      expect(high[1]!, `${name} is longest where it points`).toBeGreaterThan(-3 * low[1]!);
      expect(high[2]!, `${name} stands on its axis`).toBeLessThan(0.002);
    }
  });

  it('has faces with a mark where the needle points at every number', () => {
    const faces = shapes(cabin).find((s) => s.material === 'gauge' && !s.owner.startsWith('needle_'))!;
    const bright = reader(root.listMaterials().find((m) => m.getName() === 'gauge')!.getBaseColorTexture()!.getImage()!);
    const [a, b, c, flat] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    /** Brightness of the picture where the driver sees a place. */
    const look = (p: Vector3): number => {
      const d = p.clone().sub(EYE);
      let [far, t] = [1.1, -1];
      for (let k = 0; k < faces.at.length; k += 9) { const hit = meets(faces.at, k, EYE, d); if (hit > 0.9 && hit < far) [far, t] = [hit, k]; }
      if (t < 0) return -1;
      new Triangle(a.fromArray(faces.at, t), b.fromArray(faces.at, t + 3), c.fromArray(faces.at, t + 6)).getBarycoord(d.multiplyScalar(far).add(EYE), flat);
      const [u, v] = [0, 1].map((i) => flat.toArray().reduce((sum, share, corner) => sum + share * faces.uv![(t / 3 + corner) * 2 + i]!, 0));
      return bright(u!, v!);
    };
    for (const [name, { from, to, turns }] of NEEDLES) {
      const d = dial(name);
      const own = node(name).getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!.getMax([])[1]!;
      const onFace = { ...d, middle: d.middle.clone().addScaledVector(d.axis, 0.0025) }; // the needle floats over its face
      const angle = (v: number): number => ((v - from) / (to - from) - 0.5) * turns;
      const numbers = NUMBERS[name];
      const r = own * (name === 'needle_speed' || name === 'needle_revs' ? 1.05 : 1.1); // on the long marks, inside the coloured bands
      for (const v of numbers) expect(look(onDial(onFace, r, angle(v))), `${name}: a mark at ${v}`).toBeGreaterThan(150);
      for (let k = 1; k < numbers.length; k++) {
        const between = (numbers[k - 1]! * 0.42 + numbers[k]! * 0.58);
        expect(look(onDial(onFace, r, angle(between))), `${name}: none at ${between}`).toBeLessThan(90);
      }
    }
  });

  it('leaves the driver room for his head', () => {
    const [nearest, p] = [new Vector3(), new Triangle()];
    let [all, behind] = [Infinity, Infinity];
    for (const s of shapes(cabin)) for (let t = 0; t < s.at.length; t += 9) {
      [p.a, p.b, p.c].forEach((corner, k) => corner.fromArray(s.at, t + k * 3));
      p.closestPointToPoint(EYE, nearest).sub(EYE);
      const far = nearest.length();
      all = Math.min(all, far);
      if (nearest.z < -0.7 * far) behind = Math.min(behind, far);
    }
    expect(all).toBeGreaterThan(0.2);
    expect(behind, 'headrest').toBeGreaterThan(0.27);
  });

  it('shows him every dial, the display and the screen past the steering wheel', () => {
    const inTheWay = walls(0, /^needle_|^display$|^screen$|^gauge$/);
    const sizes: Partial<Record<Needle, number>> = { needle_speed: 0.057, needle_revs: 0.057 };
    for (const [name] of NEEDLES) {
      const r = sizes[name] ?? 0.026;
      const places = [0.45, 0.8, 1].flatMap((share) => Array.from({ length: 10 }, (_, k) => onDial(dial(name), r * share, k * 36)));
      expect(seen(places, inTheWay), name).toBeGreaterThan(0.9);
    }
    for (const name of ['display', 'screen']) {
      const { at } = shapes([node(name)])[0]!;
      const corners = [0, 3, 6, 9, 12, 15].map((k) => new Vector3().fromArray(at, k));
      const middle = corners.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(corners.length);
      const places = corners.flatMap((p) => [0.3, 0.65, 0.95].map((share) => middle.clone().lerp(p, share)));
      expect(seen(places, inTheWay), name).toBeGreaterThan(0.95);
    }
  });

  it('shows him most of the speedometer with the wheel turned by a quarter', () => {
    const places = [0.45, 0.8, 1].flatMap((share) => Array.from({ length: 10 }, (_, k) => onDial(dial('needle_speed'), 0.057 * share, k * 36)));
    for (const turn of [Math.PI / 2, -Math.PI / 2]) expect(seen(places, walls(turn, /^needle_|^gauge$/))).toBeGreaterThan(0.6);
  });

  it('shows him the glass of every mirror', () => {
    const inTheWay = walls(0, /^mirror_/);
    for (const { at, material } of shapes([node('body')]).filter((s) => s.material.startsWith('mirror_'))) {
      const corners = Array.from({ length: at.length / 3 }, (_, k) => new Vector3().fromArray(at, k * 3));
      const middle = corners.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(corners.length);
      const places = corners.flatMap((p) => [0.4, 0.9].map((share) => middle.clone().lerp(p, share)));
      expect(seen(places, inTheWay), material).toBeGreaterThan(0.8);
    }
  });

  it('is closed: he sees the world through the windows only', () => {
    const all = shapes([...under(node('body')), ...cabin]);
    const panes = all.filter((s) => s.material === 'glass');
    const holes: string[] = [];
    const count = 2500;
    for (let k = 0; k < count; k++) { // evenly over a ball
      const y = 1 - (2 * k + 1) / count;
      const a = k * Math.PI * (3 - Math.sqrt(5));
      const d = new Vector3(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a));
      const { shape, far } = first(all, d, 6);
      const seenThere = shape?.material ?? 'nothing';
      const rubber = seenThere === 'dull' && beside(panes, d.clone().multiplyScalar(far).add(EYE)); // the seal round a window
      if (rubber || /^(interior|gauge|display|screen|glass)/.test(seenThere)) continue;
      holes.push(`${d.toArray().map((v) => v.toFixed(2)).join(' ')}: ${seenThere}`);
    }
    expect(holes).toEqual([]);
  });

  it.each([['cabin', 37], ['cabin_far', 3]] as const)('does not show through the bodywork from outside: %s', (name, step) => {
    const body = shapes([node('body')]);
    const panes = body.filter((s) => s.material === 'glass');
    const places = Array.from({ length: 24 }, (_, k) => { // all round the cab, 12 m away, and some of them below the horizon
      const y = 1 - (0.78 * (2 * k + 1)) / 24;
      const a = k * Math.PI * (3 - Math.sqrt(5));
      return new Vector3(12 * Math.sqrt(1 - y * y) * Math.cos(a), 2.3 + 12 * y, 3.9 + 12 * Math.sqrt(1 - y * y) * Math.sin(a));
    });
    const bare = (p: Vector3, from: Vector3): boolean => !first(body, p.clone().sub(from), 0.9995, from).shape; // glass counts as bodywork
    const found: string[] = [];
    let k = 0;
    for (const { at } of shapes(under(node(name)))) for (let t = 0; t < at.length; t += 9 * step) {
      const p = [0, 3, 6].reduce((sum, corner) => sum.add(new Vector3().fromArray(at, t + corner)), new Vector3()).divideScalar(3);
      if (!bare(p, places[k++ % places.length]!)) continue;
      // what lies right behind a pane may be seen past its edge, and anything else through a crack from a single place
      if (places.filter((from) => bare(p, from)).length > 1 && !beside(panes, p)) found.push(p.toArray().map((v) => v.toFixed(2)).join(' '));
    }
    expect(k).toBeGreaterThan(800);
    expect(found.length, found.join(', ')).toBeLessThan(3);
  });

  it('keeps to its budget', () => {
    const triangles = shapes(cabin).reduce((sum, s) => sum + s.at.length / 9, 0);
    expect(triangles).toBeGreaterThan(40_000);
    expect(triangles).toBeLessThan(70_000);
    expect(shapes(cabin).filter((s) => !s.owner.startsWith('needle_')).length, 'draw calls without the needles').toBeLessThanOrEqual(5);
    expect(shapes([node('cabin_far')]).length, 'draw calls from afar').toBe(1);
    expect(shapes([...under(node('body')), node('cabin_far')]).reduce((sum, s) => sum + s.at.length / 9, 0), 'triangles from afar').toBeLessThan(50_000);
    expect(file.length).toBeLessThan(4 * 1024 * 1024);
  });
});

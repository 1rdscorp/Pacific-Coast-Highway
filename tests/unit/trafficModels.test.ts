/**
 * The vehicles of traffic in public/models/traffic. If you have replaced one of them, its numbers in src/config/trafficModels.ts have to fit it: the first test lists those that differ. The others are
 * about the models that came with the game.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Document, NodeIO, type Node, type Root } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { plainName } from '../../src/assets/fromBlender';
import { TRAFFIC_MODELS, type TrafficModel, type TrafficModelId } from '../../src/config/trafficModels';
import { PARKED } from '../../src/traffic/move';
import { readBytes } from './helpers';
import { Shapes } from './lookInside';
import { isPlaceholder, misfits } from './ownModel';

const FOLDER = `${__dirname}/../../public/models`;
const { models } = JSON.parse(readFileSync(`${FOLDER}/models.json`, 'utf8')) as { models: Record<string, { file: string }> };
const IDS = (Object.keys(TRAFFIC_MODELS) as TrafficModelId[]).filter((id) => models[`traffic-${id}`] && existsSync(`${FOLDER}/${models[`traffic-${id}`]!.file}`));
const fileOf = (id: TrafficModelId): string => `${FOLDER}/${models[`traffic-${id}`]!.file}`;

/** The most triangles that are drawn for one vehicle in each level, the kilobytes of its file, and those of all files together: as they are, and as a host sends them that compresses what it sends. */
const MOST = { triangles: [13_000, 2600, 800], file: 190, files: 3000, sent: 1400 };
/** Trucks and buses may have some more: they are larger, change to the plainer levels further away, and there are few of them. */
const LONG = { over: 7, more: 1.5 };
/** People in full view take 45 kilobytes more than a driver behind glass, and trucks have two kinds of wheels and more on them that one follows for miles. */
const LARGER: Partial<Record<TrafficModelId, number>> = { motorcycle: 205, convertible: 225, 'box-truck': 205, 'dump-truck': 220, bus: 220, semi: 235 };
/** Names of materials with a meaning (docs/MODELS.md), and those that are only looks. */
const MEANT = ['paint', 'glass', 'headlight', 'indicator', 'taillight', 'brakelight', 'reverselight', 'markerlight', 'reflector', 'plate', 'rim', 'spoke', 'stripe', 'words'];
const LOOKS = ['tinted', 'window', 'dull', 'satin', 'gloss', 'chrome', 'silver', 'mirror'];
/**
 * Square centimeters of each lamp on each side that whoever drives straight behind the vehicle, or comes toward it, has to see of its glass. Law in the United States asks for 50 of a brake lamp and of a turn signal
 * at the back of a car, and for less in front. On a screen it takes a little more, or by day nobody sees them flash. A motorcycle has less room.
 */
const SHOWS = { back: 65, front: 25, motorcycle: 40 };
/** Vehicles without windows round the people in them. */
const OPEN: TrafficModelId[] = ['motorcycle', 'convertible'];
/** Behind these wheels there is no bodywork, only a frame that one can look through: counted from the first axle. */
const BARE: Partial<Record<TrafficModelId, number>> = { motorcycle: 0, 'box-truck': 1, 'dump-truck': 1, semi: 1, 'trailer-semi': 0 };

/** One corner or triangle with whose it is. */
interface Triangle { corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3]; object: string; material: string }
/** What hangs on an object, and itself. */
const under = (node: Node): Node[] => [node, ...node.listChildren().flatMap(under)];
/** Names as the game sees them: a wheel in the second level may be called wheel_fl.001 in Blender. */
const nameOf = (node: Node): string => plainName(node.getName());

function trianglesOf(nodes: Node[]): Triangle[] {
  return nodes.flatMap((node) => {
    const place = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    return (node.getMesh()?.listPrimitives() ?? []).flatMap((p) => {
      const [at, index] = [p.getAttribute('POSITION')!, p.getIndices()!];
      const points = Array.from({ length: at.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
      return Array.from({ length: index.getCount() / 3 }, (_, k): Triangle => ({
        corners: [0, 1, 2].map((i) => points[index.getScalar(3 * k + i)]!) as Triangle['corners'], object: nameOf(node), material: plainName(p.getMaterial()?.getName() ?? ''),
      }));
    });
  });
}
const box = (list: Triangle[]): THREE.Box3 => new THREE.Box3().setFromPoints(list.flatMap(({ corners }) => corners));
/** Lamps that are not where the settings say. One that is missing is told by its name, because a word that is spelled wrong is the likeliest reason; but a vehicle may go without. */
function misplaced(triangles: Triangle[], size: TrafficModel): string[] {
  return (size.drives ? (['head', 'tail'] as const) : (['tail'] as const)).flatMap((end) => {
    const { up, out } = size[end];
    const lens = triangles.filter((t) => t.material === `${end}light`).map(middleOf).filter(({ x }) => x > -0.01);
    if (!lens.length) return [`${end}: no ${end}light found. There is no material of that name on the left side, and so no such lamp`];
    return misfits([[`${end}: meters to the nearest ${end}light`, Math.min(...lens.map(({ x, y }) => Math.hypot(x - out, y - up))), 0, 0.12]]);
  });
}
const middleOf = ({ corners }: Triangle): THREE.Vector3 => corners[0].clone().add(corners[1]).add(corners[2]).divideScalar(3);

/** Square centimeters of a lamp that one sees from straight behind (way -1) or from straight ahead (1), on the left (side 1), on the right (-1), or in the middle (0). One looks right through windows. */
function glassSeen(nodes: Node[], shapes: Shapes, lamp: string, way: 1 | -1, side: 1 | -1 | 0): number {
  const STEP = 0.008;
  const own = trianglesOf(nodes.filter((node) => !nameOf(node).startsWith('wheel_'))).filter((t) => t.material === lamp && (side ? middleOf(t).x * side > 0.15 : Math.abs(middleOf(t).x) < 0.15));
  if (!own.length) return 0;
  const { min, max } = box(own);
  let seen = 0;
  for (let x = min.x + STEP / 2; x < max.x; x += STEP) {
    for (let y = min.y + STEP / 2; y < max.y; y += STEP) {
      const [first] = shapes.through(new THREE.Vector3(x, y, way * 20), new THREE.Vector3(0, 0, -way)).filter((hit) => hit.material !== 'glass' && hit.front !== (hit.object === 'body_right'));
      if (first?.material === lamp) seen += STEP ** 2 * 1e4;
    }
  }
  return seen;
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const read = async (id: TrafficModelId) => {
  const root = (await io.readBinary(readBytes(fileOf(id)))).getRoot();
  const nodes = root.listScenes()[0]!.listChildren().flatMap(under);
  /** The objects of a level of detail. A model without levels is the same at every distance. */
  const level = (k: number): Node[] => {
    const own = nodes.find((node) => nameOf(node) === `lod${k}`);
    return own ? under(own) : k ? level(k - 1) : nodes;
  };
  return { root, nodes, level };
};

describe.each(IDS)('the %s of traffic', async (id) => {
  const size = TRAFFIC_MODELS[id];
  const { nodes, level } = await read(id);
  const near = trianglesOf(level(0));
  const body = near.filter(({ object }) => !object.startsWith('wheel_') && object !== 'kickstand');
  const own = !isPlaceholder(`traffic-${id}`);
  const letters = size.axles.length > 2 ? ['f', 'm', 'r'] : ['f', 'r'];
  /** The wheels that a vehicle of this kind has, and where each one belongs. */
  const wheels = size.axles.flatMap((z, k): [string, number, number][] => {
    const x = size.track[k ? 1 : 0] / 2;
    return x ? [[`wheel_${letters[k]}l`, x, z], [`wheel_${letters[k]}r`, -x, z]] : [[`wheel_${letters[k]}`, 0, z]];
  });

  it('fits the numbers in the settings', () => {
    // the mirrors of a car stick out beyond its width; they are always higher than the hood and near the front wheels
    const mirror = ({ x, y, z }: THREE.Vector3) => size.track[0] > 0 && Math.abs(x) > size.width / 2 && y > Math.min(size.height * 0.4, 1.2) && z > size.axles[0]! - 1.4;
    // so does the awning of a motorhome, just below its roof
    const awning = ({ x, y }: THREE.Vector3) => y > size.height * 0.78 && Math.abs(x) < size.width / 2 + 0.12;
    // and the drawbar of a trailer is ahead of its body
    const drawbar = ({ x, z }: THREE.Vector3) => !size.drives && z > size.ahead + 0.04 && Math.abs(x) < size.width * 0.35;
    const corners = body.flatMap((t) => t.corners).filter((p) => !drawbar(p));
    const { min, max } = new THREE.Box3().setFromPoints(corners);
    const wide = Math.max(...corners.filter((p) => !mirror(p) && !awning(p)).map(({ x }) => Math.abs(x)));
    expect([...misfits([
      ['length', max.z - min.z, size.length, 0.06],
      ['ahead', max.z, size.ahead, 0.04],
      ['width', 2 * wide, size.width, 0.05],
      ['height', max.y, size.height, 0.08],
      ['clearance', min.y, size.clearance, 0.05],
      ...wheels.flatMap(([name, x, z]): [string, number, number, number][] => {
        const at = box(near.filter(({ object }) => object === name));
        const [middle, long] = [at.getCenter(new THREE.Vector3()), at.getSize(new THREE.Vector3())];
        return [[`${name}, track`, 2 * middle.x, 2 * x, 0.04], [`${name}, axles`, middle.z, z, 0.02], [`${name}, wheel.radius`, long.y / 2, size.wheel.radius, 0.01], [`${name}, height of its middle`, middle.y, size.wheel.radius, 0.01]];
      }),
    ]), ...misplaced(near, size)]).toEqual([]);
  });

  it.skipIf(own)('has three levels of detail with a reasonable number of triangles, in a small file', () => {
    for (const k of [0, 1, 2]) {
      expect(nodes.map(nameOf), 'levels').toContain(`lod${k}`);
      const many = trianglesOf(level(k)).length;
      expect(many, `triangles in lod${k}`).toBeLessThan(MOST.triangles[k]! * (size.length > LONG.over ? LONG.more : 1));
      expect(many, `triangles in lod${k}`).toBeGreaterThan(100);
      for (const [name] of wheels) expect(level(k).map(nameOf), `lod${k}`).toContain(name);
    }
    expect(statSync(fileOf(id)).size / 1024, 'kilobytes').toBeLessThan(LARGER[id] ?? MOST.file);
  });

  it.skipIf(own)('has only materials that the game or a reader of the guide knows', () => {
    for (const material of new Set(near.map((t) => t.material))) expect([...MEANT, ...LOOKS]).toContain(material);
  });

  it.skipIf(own)('has its lamps on both sides, those in front in front and the others at the back', () => {
    const [front, back] = [size.ahead - size.length * 0.25, size.ahead - size.length * 0.75];
    const lit = (material: string, side: number, ahead: boolean) => near.some((t) => {
      const { x, z } = middleOf(t);
      return t.material === material && (size.track[0] ? x * side > 0.2 : true) && (ahead ? z > front : z < back);
    });
    for (const side of [1, -1]) {
      for (const lamp of ['taillight', 'brakelight', ...(size.redSignals ? [] : ['indicator'])]) expect(lit(lamp, side, false), `${lamp} at the back, side ${side}`).toBe(true);
      if (size.drives) for (const lamp of ['headlight', 'indicator']) expect(lit(lamp, side, true), `${lamp} in front, side ${side}`).toBe(true);
    }
    expect(near.some((t) => t.material === 'plate' && middleOf(t).z < back), 'a license plate at the back').toBe(true);
  });

  it.skipIf(own)('shows its brake lamps and turn signals to whoever is straight behind it, and its turn signals to whoever comes toward it, near by and further away', () => {
    const [sides, least] = size.track[0] ? [[1, -1] as const, SHOWS] : [[1, -1] as const, { back: SHOWS.motorcycle, front: SHOWS.motorcycle }];
    const behind = [...(size.redSignals ? [] : ['indicator']), ...(size.track[0] ? ['brakelight'] : [])];
    for (const k of [0, 1]) {
      const nodes = level(k);
      const shapes = new Shapes({ listNodes: () => nodes } as unknown as Root, () => true);
      for (const side of sides) {
        for (const lamp of behind) expect(glassSeen(nodes, shapes, lamp, -1, side), `${lamp} from behind, side ${side}, lod${k}`).toBeGreaterThan(least.back);
        if (size.drives) expect(glassSeen(nodes, shapes, 'indicator', 1, side), `indicator from ahead, side ${side}, lod${k}`).toBeGreaterThan(least.front);
      }
      if (!size.track[0]) expect(glassSeen(nodes, shapes, 'brakelight', -1, 0), `brakelight from behind, lod${k}`).toBeGreaterThan(least.back);
    }
  });

  it.skipIf(own || !size.drives)('has somebody in it who can get out: objects called people near by and in the middle level', () => {
    for (const k of [0, 1]) expect(level(k).map(nameOf), `lod${k}`).toContain('people');
    expect(level(2).map(nameOf)).not.toContain('people');
  });

  // through a hole in the bodywork one sees the seats without a window in front of them, or the other side from inside, which is not drawn: right through the vehicle
  it.skipIf(own)('has no holes: from all sides one sees the outside of things', () => {
    for (const k of [0, 1, 2]) {
      const objects = level(k).filter((node) => !/^wheel_/.test(nameOf(node)));
      const shapes = new Shapes({ listNodes: () => objects } as unknown as Root, () => true);
      const bodywork = trianglesOf(objects).filter((t) => t.material === 'paint');
      const { min, max } = box(bodywork);
      const [across, up, along] = [0, 1, 2].map((axis) => [min.getComponent(axis), max.getComponent(axis)] as const) as [readonly [number, number], readonly [number, number], readonly [number, number]];
      const places = ([from, to]: readonly [number, number], step: number) => Array.from({ length: Math.floor((to - from) / step) }, (_, i) => from + (i + 0.5) * step);
      const rays: [THREE.Vector3, THREE.Vector3][] = [];
      const atWheel = (y: number, z: number) => size.axles.some((axle) => Math.hypot(z - axle, y - size.wheel.radius) < size.wheel.radius * 1.4); // open, and dark inside
      for (const z of places(along, 0.043)) {
        for (const y of places(up, 0.031)) for (const side of atWheel(y, z) ? [] : [1, -1]) rays.push([new THREE.Vector3(side * 3, y, z), new THREE.Vector3(-side, 0, 0)]);
        for (const x of [0.0007, ...places([0, across[1]], 0.047)]) rays.push([new THREE.Vector3(x, 6, z), new THREE.Vector3(0, -1, 0)]);
      }
      for (const x of [0.0007, ...places([0, across[1]], 0.047)]) for (const y of places(up, 0.031)) for (const way of [1, -1]) rays.push([new THREE.Vector3(x, y, way * 15), new THREE.Vector3(0, 0, -way)]);
      const wrong = rays.flatMap(([from, to]) => {
        const hits = shapes.through(from, to);
        const [first] = hits;
        // a pane that can be seen from both sides is two in one place; and a mirror image has its triangles turned over
        const front = first && hits.some((hit) => hit.far < first.far + 0.0005 && hit.front !== (hit.object === 'body_right'));
        return first && (!front || (['inside', 'people'].includes(first.object) && !OPEN.includes(id))) ? [from.clone().addScaledVector(to, first.far)] : [];
      });
      expect(wrong.length / rays.length, `lod${k}: ${wrong.length} of ${rays.length}, such as ${wrong.slice(0, 5).map((p) => p.toArray().map((v) => v.toFixed(2)).join(' ')).join(', ')}`).toBeLessThan((id === 'semi' ? [0.005, 0.01, 0.02] : [0.001, 0.004, 0.02])[k]!); // the semi is made out of a finished model, sheet by sheet, which leaves slivers
    }
  });

  it.skipIf(own)('lets nobody look over its wheels right through it, also from a little ahead or behind', () => {
    for (const k of [0, 1]) {
      const objects = level(k).filter((node) => !/^wheel_/.test(nameOf(node)));
      const shapes = new Shapes({ listNodes: () => objects } as unknown as Root, () => true);
      const { radius, width } = size.wheel;
      for (const [n, axle] of size.axles.slice(0, BARE[id]).entries()) {
        const outside = size.track[n ? 1 : 0] / 2 + width / 2 + 0.06;
        const gone: string[] = [];
        let all = 0;
        for (const side of [1, -1]) for (const slant of [-20, -12, 12, 20]) for (let a = 0.2; a < Math.PI - 0.2; a += 0.12) for (let r = radius + 0.012; r < radius + 0.075; r += 0.012) {
          const from = new THREE.Vector3(side * outside, radius + r * Math.sin(a), axle + r * Math.cos(a));
          if (from.y < size.clearance + 0.2) continue; // below the bodywork
          const way = new THREE.Vector3(-side, -0.07, Math.tan((slant * Math.PI) / 180)).normalize();
          all++;
          const met = shapes.through(from.clone().addScaledVector(way, -0.12), way, outside + 0.12).some((hit) => hit.front !== (hit.object === 'body_right'));
          if (!met) gone.push(`${from.y.toFixed(2)} ${from.z.toFixed(2)}`);
        }
        expect(all).toBeGreaterThan(300);
        expect(gone.length / all, `lod${k}, axle ${n + 1}: ${gone.length} of ${all}, such as ${gone.slice(0, 4).join(', ')}`).toBeLessThan(k ? 0.015 : 0.002);
      }
    }
  });

  it.skipIf(own)('has nothing in front of its wheels, and nothing on one side that hides a lamp at the back', () => {
    const { radius, width } = size.wheel;
    const shapes = new Shapes({ listNodes: () => level(0) } as unknown as Root, () => true);
    for (const [n, axle] of size.axles.entries()) {
      const wheel = wheels.filter(([, , z]) => z === axle).map(([name]) => name);
      const outside = size.track[n ? 1 : 0] / 2 + width / 2;
      const hidden: string[] = [];
      let all = 0;
      for (const side of size.track[0] ? [1, -1] : []) for (let a = 0; a < 2 * Math.PI; a += 0.2) for (let r = 0.04; r < radius - 0.01; r += 0.03) {
        const [y, z] = [radius + r * Math.sin(a), axle + r * Math.cos(a)];
        const [first] = shapes.through(new THREE.Vector3(side * 3, y, z), new THREE.Vector3(-side, 0, 0));
        all++;
        // between the spokes one sees what is behind them
        if (first && 3 - first.far > outside - 0.02 && !wheel.includes(plainName(first.object))) hidden.push(`${first.object} ${first.material} at ${y.toFixed(2)} ${z.toFixed(2)}`);
      }
      expect(hidden.length / Math.max(1, all), `axle ${n + 1}: ${hidden.length} of ${all}, such as ${hidden.slice(0, 3).join('; ')}`).toBeLessThan(0.01);
    }
    for (const lamp of ['taillight', 'brakelight']) {
      const seen = [1, -1].map((side) => near.filter((t) => t.material === lamp && middleOf(t).x * side > 0.25 && middleOf(t).z < size.ahead - 0.8 * size.length).reduce((sum, t) => {
        const [a, b, c] = t.corners;
        const facing = b.clone().sub(a).cross(c.clone().sub(a));
        const at = middleOf(t);
        const [first] = shapes.through(new THREE.Vector3(at.x, at.y, -20), new THREE.Vector3(0, 0, 1));
        return first && first.material === lamp && Math.abs(first.far - 20 - at.z) < 0.02 ? sum + Math.abs(facing.z) / 2 : sum;
      }, 0));
      if (size.track[0]) expect(Math.min(...seen), `${lamp}: square meters seen from behind, left and right: ${seen.map((v) => v.toFixed(4)).join(', ')}`).toBeGreaterThanOrEqual(0.93 * Math.max(...seen));
    }
  });

  it.skipIf(own)('has its side windows below the edge of the roof, and no brake lamp that shines through the windshield', () => {
    const facing = ({ corners: [a, b, c] }: Triangle) => b.clone().sub(a).cross(c.clone().sub(a));
    for (const k of [0, 1]) {
      const all = trianglesOf(level(k)).map((t) => ({ ...t, area: facing(t).length() / 2, way: facing(t).normalize() }));
      const onTop = all.filter(({ material, way: { x, y, z } }) => material === 'glass' && size.track[0] > 0 && y > 0.7 && Math.abs(x) > Math.abs(z));
      const where = onTop.map((t) => middleOf(t).toArray().map((v) => v.toFixed(2)).join(' ')).slice(0, 4).join(', ');
      expect(onTop.reduce((sum, { area }) => sum + area, 0), `lod${k}: square meters of side windows that face up, such as at ${where}`).toBeLessThan(k ? 0.005 : 0.003); // slivers
      const ahead = all.filter((t) => t.material === 'brakelight' && t.way.z > 0.3 && Math.abs(middleOf(t).x) < 0.35 && middleOf(t).y > size.height * 0.75);
      expect(ahead.length, `lod${k}: high brake lamps that face the front`).toBe(0);
    }
  });

  it.skipIf(own)('has two halves that meet in the middle', () => {
    for (const k of [0, 1, 2]) {
      const half = level(k).find((node) => nameOf(node) === 'body_left');
      if (!half) continue; // drawn in one piece
      expect(Math.abs(box(trianglesOf([half])).min.x), `lod${k}`).toBeLessThan(0.0005);
    }
  });
});

it.skipIf(!isPlaceholder('traffic-motorcycle'))('the motorcycle has a kickstand near by and in the middle level, whose foot is on the road when it leans on it', async () => {
  const { level } = await read('motorcycle');
  for (const k of [0, 1]) {
    const leaning = new THREE.Matrix4().makeRotationZ(PARKED);
    const low = trianglesOf(level(k)).filter((t) => t.object === 'kickstand').flatMap((t) => t.corners.map((p) => p.clone().applyMatrix4(leaning)));
    expect(low.length, `lod${k}`).toBeGreaterThan(0);
    expect(Math.min(...low.map(({ y }) => y)), `lod${k}`).toBeCloseTo(0, 2);
    expect(low.every(({ x }) => x > 0), 'on the left').toBe(true);
  }
});

it('reads the names of materials as the game does, and says which lamp is missing', () => {
  const doc = new Document();
  const lens = (name: string, up: number, z: number) => {
    const numbers = new Float32Array([0.6, up, z, 0.7, up, z, 0.65, up + 0.05, z]);
    const p = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(numbers)).setIndices(doc.createAccessor().setArray(new Uint16Array([0, 1, 2])));
    return doc.createNode(name).setMesh(doc.createMesh().addPrimitive(name ? p.setMaterial(doc.createMaterial(name)) : p));
  };
  const { suv } = TRAFFIC_MODELS;
  const [head, tail, nameless] = [lens('Headlight', suv.head.up, 2.2), lens('Taillight.001', suv.tail.up, -2.2), lens('', 1, 0)];
  expect(misplaced(trianglesOf([head, tail, nameless]), suv)).toEqual([]);
  expect(misplaced(trianglesOf([tail]), suv)).toEqual([expect.stringMatching(/^head: no headlight found/)]);
  expect(misplaced(trianglesOf([lens('headlight', 0.2, 2.2), tail]), suv)).toEqual([expect.stringMatching(/^head: meters to the nearest headlight: 0\.\d+ in the model/)]);
});

it('there is a model of every vehicle in the settings', () => {
  expect(IDS).toEqual(Object.keys(TRAFFIC_MODELS));
});

it('the vehicles of traffic together are a small download', () => {
  const files = IDS.filter((id) => isPlaceholder(`traffic-${id}`)).map((id) => readFileSync(fileOf(id)));
  const kilobytes = (list: Buffer[]) => list.reduce((sum, { length }) => sum + length / 1024, 0);
  expect(kilobytes(files), 'as they are').toBeLessThan(MOST.files);
  expect(kilobytes(files.map((file) => gzipSync(file))), 'compressed').toBeLessThan(MOST.sent);
});

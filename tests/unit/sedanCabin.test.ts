/** The inside of the sedan that comes with the game, as the driver sees it. */
import { createHash } from 'node:crypto';
import { NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import { readBytes } from './helpers';
import { brightness, named, Shapes, under } from './lookInside';
import { comingOut, holesFrom, litFrom, most } from './modelPictures';

const MODELS = `${__dirname}/../../public/models`;
const file = readBytes(`${MODELS}/vehicles/sedan.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
const { made } = JSON.parse(new TextDecoder().decode(readBytes(`${MODELS}/models.json`))).models.sedan;
/** A car of your own need not look like this one inside. */
const placeholder = createHash('sha256').update(file).digest('hex').slice(0, 16) === made;

const EYE = new THREE.Vector3(...(PHYSICS.sedan.views.driver as [number, number, number]));
const needles = Object.keys(GAUGES.car) as Needle[];
const world = (name: string) => new THREE.Matrix4().fromArray(named(root, name).getWorldMatrix());
/** The parts of an object, or of all that hangs under it, that have a material. */
const partsWith = (material: string): { part: Primitive; place: THREE.Matrix4 }[] => root.listNodes().flatMap((n) => (
  (n.getMesh()?.listPrimitives() ?? []).filter((p) => p.getMaterial()!.getName() === material)
    .map((part) => ({ part, place: new THREE.Matrix4().fromArray(n.getWorldMatrix()) }))));
const pointsOf = ({ part, place }: { part: Primitive; place: THREE.Matrix4 }) => {
  const at = part.getAttribute('POSITION')!;
  return Array.from({ length: at.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
};
const partsOf = (names: string[]) => names.flatMap((n) => named(root, n).getMesh()?.listPrimitives() ?? []);
const triangles = (names: string[]) => partsOf(names).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);

/** A place on a dial: `far` from its axle in the direction in which the needle points at a reading. */
function onDial(name: Needle, reading: number, far: number): THREE.Vector3 {
  const { from, to, turns } = GAUGES.car[name]!;
  const turn = new THREE.Matrix4().makeRotationZ((((reading - from) / (to - from)) * turns * Math.PI) / 180);
  return new THREE.Vector3(0, far, 0).applyMatrix4(world(name).multiply(turn));
}

/**
 * Share of some places that the driver can see, with the steering wheel turned by so many degrees. What is less than `slack` metres in front of a place does not
 * hide it.
 */
function seen(places: THREE.Vector3[], degrees = 0, slack = 0.006): number {
  const wheel = named(root, 'steering_wheel');
  const straight = wheel.getRotation();
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (degrees * Math.PI) / 180);
  wheel.setRotation(new THREE.Quaternion(...straight).multiply(turn).toArray() as [number, number, number, number]);
  const shapes = new Shapes(root, (name) => name !== 'cabin_far' && !name.startsWith('needle_') && !/^(wheel|caliper)_/.test(name));
  wheel.setRotation(straight);
  const free = places.filter((p) => {
    const way = p.clone().sub(EYE);
    const far = way.length();
    return shapes.through(EYE, way.normalize(), far - slack).every(({ material, front }) => material === 'glass' || !front);
  });
  return free.length / places.length;
}
/** Points spread over a flat part. */
function spread(material: string): THREE.Vector3[] {
  const [flat] = partsWith(material);
  const points = pointsOf(flat!);
  const middle = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length);
  return points.flatMap((p) => [0.3, 0.6, 0.9].map((t) => middle.clone().lerp(p, t)));
}

describe.runIf(placeholder)('the cabin of the sedan', () => {
  it('has every part that the game moves, draws on or shows a picture on, by its name', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    expect(cabin).toEqual(expect.arrayContaining(['cabin', 'steering_wheel', ...needles]));
    expect(cabin).not.toContain('cabin_far');
    for (const name of ['display', 'screen', 'mirror_inside', 'mirror_left', 'mirror_right']) {
      const parts = partsWith(name);
      expect(parts.length, name).toBe(1);
      // flat, and with its face to the driver
      const points = pointsOf(parts[0]!);
      const normals = parts[0]!.part.getAttribute('NORMAL')!;
      const n = new THREE.Vector3().fromArray(normals.getElement(0, [])).transformDirection(parts[0]!.place);
      for (const p of points) expect(Math.abs(p.clone().sub(points[0]!).dot(n)), name).toBeLessThan(0.0012);
      expect(n.dot(EYE.clone().sub(points[0]!).normalize()), name).toBeGreaterThan(0.7);
    }
  });

  it('has nothing inside that is lit as if it stood outside', () => {
    for (const node of under(named(root, 'cabin'))) {
      for (const p of partsOf([node.getName()])) expect(p.getMaterial()!.getName()).toMatch(/^(interior(_\w+)?|gauge|display|screen|mirror_inside)$/);
    }
  });

  it('has needles that turn about the axis of their dial and point at the beginning of its scale', () => {
    for (const name of needles) {
      const place = world(name);
      const axis = new THREE.Vector3(0, 0, 1).transformDirection(place);
      expect(axis.z, `${name} looks away from the driver`).toBeGreaterThan(0.9);
      expect(axis.y).toBeLessThan(-0.2); // down, as the panel leans back
      const [part] = named(root, name).getMesh()!.listPrimitives();
      const points = pointsOf({ part: part!, place: new THREE.Matrix4() });
      const tip = points.reduce((best, p) => (p.length() > best.length() ? p : best));
      expect(Math.abs(tip.x), 'straight up in its own frame').toBeLessThan(0.001);
      expect(tip.y).toBeGreaterThan(name === 'needle_speed' || name === 'needle_revs' ? 0.038 : 0.018);
      // seen by the driver, whose right hand is towards -x: so many degrees to the left of straight up
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
      const right = new THREE.Vector3(-1, 0, 0);
      const points_ = new THREE.Vector3(0, 1, 0).transformDirection(place);
      const degrees = (Math.atan2(points_.dot(right), points_.dot(up)) * 180) / Math.PI;
      expect(degrees, name).toBeCloseTo(-GAUGES.car[name]!.turns / 2, 1);
    }
  });

  it('has faces with marks where the needles point, on the scales of the game', () => {
    const face = partsWith('gauge').find(({ part }) => part.getAttribute('POSITION')!.getCount() < 100)!; // the panel is flat, the needles are not
    const picture = brightness(face.part.getMaterial()!.getBaseColorTexture()!.getImage()!);
    // from a place on the panel to a pixel, by three of its corners
    const [places, uv] = [pointsOf(face), face.part.getAttribute('TEXCOORD_0')!];
    const far = (k: number) => places[k]!.distanceTo(places[0]!);
    const one = places.reduce((best, _, k) => (far(k) > far(best) ? k : best), 0);
    const line = new THREE.Line3(places[0]!, places[one]!);
    const off = (k: number) => line.closestPointToPoint(places[k]!, false, new THREE.Vector3()).distanceTo(places[k]!);
    const other = places.reduce((best, _, k) => (off(k) > off(best) ? k : best), 0);
    const at = [0, one, other].map((k) => new THREE.Vector2().fromArray(uv.getElement(k, [])));
    const [a, b] = [places[one]!.clone().sub(places[0]!), places[other]!.clone().sub(places[0]!)];
    const [aa, ab, bb] = [a.dot(a), a.dot(b), b.dot(b)];
    const light = (p: THREE.Vector3) => {
      const d = p.clone().sub(places[0]!);
      const [da, db] = [d.dot(a), d.dot(b)];
      const [s, t] = [(da * bb - db * ab) / (aa * bb - ab * ab), (db * aa - da * ab) / (aa * bb - ab * ab)];
      const q = at[0]!.clone().addScaledVector(at[1]!.clone().sub(at[0]!), s).addScaledVector(at[2]!.clone().sub(at[0]!), t);
      return picture.at(q.x * picture.width, q.y * picture.height);
    };
    const MARKS: [Needle, readings: number[], rim: number][] = [
      ['needle_speed', [0, 20, 40, 60, 80, 100, 120, 140], 0.048], ['needle_revs', [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000], 0.048],
      ['needle_fuel', [0, 0.25, 0.5, 0.75, 1], 0.0238], ['needle_coolant', [120, 157.5, 195, 232.5, 270], 0.0238],
    ];
    for (const [name, readings, rim] of MARKS) {
      for (const reading of readings) expect(light(onDial(name, reading, rim)), `${name} at ${reading}`).toBeGreaterThan(130);
      const { from, to } = GAUGES.car[name]!;
      const step = readings[1]! - readings[0]!;
      const between = readings.slice(1).map((r) => r - step * 0.13).filter((r) => r > from && r < to * 0.8);
      for (const reading of between) expect(light(onDial(name, reading, rim - 0.002)), `${name} beside a mark, at ${reading}`).toBeLessThan(110);
    }
  });

  it('leaves room round the head: nothing but window glass is close to the eyes', () => {
    const shapes = new Shapes(root, (name) => name !== 'cabin_far');
    const { far, object, material } = shapes.nearest(EYE);
    expect(far, `${object}, ${material}`).toBeGreaterThan(0.2);
  });

  it('is closed: wherever the driver looks he sees something of the cabin, or out through a window', () => {
    const shapes = new Shapes(root, (name) => name !== 'cabin_far' && !/^(wheel|caliper)_/.test(name));
    for (const by of [[0, 0, 0], [0.06, 0.03, 0.05], [-0.07, -0.03, -0.03], [-0.30, 0.02, 0.06]]) { // the last one looks back between the seats
      const eye = EYE.clone().add(new THREE.Vector3().fromArray(by));
      const holes = holesFrom(shapes, eye, (name) => name !== 'body');
      // a few of three million lines of sight slip through seams as thin as a hair
      expect(holes.length, `from ${eye.toArray().map((v) => v.toFixed(2)).join(', ')}: ${most(holes)}`).toBeLessThanOrEqual(5);
    }
  });

  it('stays inside: from all round, from near and far, above and below, both insides are only seen through the windows', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    for (const [inside, other] of [[cabin, ['cabin_far']], [['cabin_far'], cabin]] as const) {
      const out = comingOut(new Shapes(root, (name) => !(other as string[]).includes(name)), (name) => (inside as string[]).includes(name));
      expect(out.length, most(out)).toBeLessThanOrEqual(40); // of 24 million lines of sight
    }
  });

  it('lets no streaks of sun out of the hollows in the front pillars, into which some gets at the edge of the windshield', () => {
    const shapes = new Shapes(root, (name) => name !== 'cabin_far' && !/^(wheel|caliper)_/.test(name));
    const hollows = [1, -1].flatMap((side) => (
      [[0.74, 1.08, 0.46], [0.76, 1.04, 0.52], [0.78, 1.02, 0.56]].map(([x, y, z]) => new THREE.Vector3(side * x!, y, z))));
    const lit = hollows.flatMap((hollow) => litFrom(shapes, hollow, (name) => name !== 'body', 200));
    expect(seen(lit, 0, 0.001) * lit.length, `places that the driver sees, of ${lit.length}`).toBeLessThan(200);
  });

  it('shows the driver all dials, the display and the screen past the steering wheel, and enough of the speed while he turns it', () => {
    const sweep = (name: Needle, far: number) => {
      const { from, to } = GAUGES.car[name]!;
      return Array.from({ length: 13 }, (_, k) => onDial(name, from + ((to - from) * k) / 12, far));
    };
    for (const name of needles) expect(seen(sweep(name, name === 'needle_speed' || name === 'needle_revs' ? 0.048 : 0.022)), name).toBeGreaterThan(0.95);
    expect(seen(spread('display')), 'display').toBeGreaterThan(0.95);
    expect(seen(spread('screen')), 'screen').toBe(1);
    for (const degrees of [-90, 90, 180]) expect(seen(sweep('needle_speed', 0.040), degrees), `speed with the wheel turned by ${degrees}`).toBeGreaterThan(0.6);
  });

  it('has letters beside the gear selector that are print and no lamps: only the display tells the gear', () => {
    const round = new THREE.Box3(new THREE.Vector3(-0.12, 0.60, 0.20), new THREE.Vector3(0.12, 0.80, 0.45));
    const { corners, owner } = new Shapes(root, (name) => name === 'cabin_still');
    const there = owner.filter((_, t) => round.containsPoint(new THREE.Vector3().fromArray(corners, t * 9)));
    expect(there.filter(({ colour }) => Math.min(...colour) > 0.5).length, 'letters').toBeGreaterThan(100);
    for (const { colour: [red, green] } of there) expect(red).toBeLessThan(2 * green!);
  });

  it('shows him all three mirrors', () => {
    expect(seen(spread('mirror_inside')), 'inside').toBe(1);
    expect(seen(spread('mirror_left')), 'left').toBeGreaterThan(0.93);
    expect(seen(spread('mirror_right')), 'right').toBeGreaterThan(0.85); // the edge of its housing hides a little of it, as in real cars
  });

  it('is cheap from afar, and near by costs no more than it may', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    const others = root.listNodes().map((n) => n.getName()).filter((n) => !cabin.includes(n) && !/^(wheel|caliper|wiper)_/.test(n));
    const wipers = ['wiper_left', 'wiper_right']; // the game makes one draw of them (Wipers.ts), and they need corners all along to bend with the glass
    expect(triangles(wipers), 'wipers').toBeLessThanOrEqual(700);
    expect(partsOf(wipers).length, 'materials of the wipers').toBe(2);
    expect(triangles(others), 'body and plain inside').toBeLessThanOrEqual(40_200);
    expect(triangles(cabin), 'cabin').toBeLessThanOrEqual(70_000);
    expect(partsOf(others).length, 'draws').toBeLessThanOrEqual(13);
    expect(partsOf([...cabin, 'body']).length, 'draws from the seat').toBeLessThanOrEqual(22);
    expect(file.length).toBeLessThanOrEqual(3_500_000);
  });
});

/** What the picture of the traffic decides in every frame: where everybody is, in how much detail they are drawn, how one level of detail gives way to the next, and whose lamps light the road. */
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import { GRAPHICS, type QualityName } from '../../src/config/graphics';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { LostDownload } from '../../src/core/files';
import { FloatingOrigin } from '../../src/core/origin';
import { NONE, type TrafficBatch } from '../../src/traffic/draw/TrafficBatch';
import { TrafficModels } from '../../src/traffic/draw/TrafficModels';
import { AT, ROWS, trafficUniforms, WIDE } from '../../src/traffic/draw/trafficPage';
import { TrafficView } from '../../src/traffic/draw/TrafficView';
import { MOST_VEHICLES, type TrafficVehicle } from '../../src/traffic/types';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import type { SeenLamp } from '../../src/world/light/LampList';
import type { HeadlightPair } from '../../src/world/light/Lamps';

/** A model with three levels of detail, which can be told apart by how many boxes they are. With `windows` the first two have a pane that one looks through. */
function model(windows = false): THREE.Group {
  const group = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const level = Object.assign(new THREE.Group(), { name: `lod${k}` });
    for (let n = 3; n > k; n--) level.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 1, 4).translate(0, 1, 0), new THREE.MeshPhysicalMaterial({ name: 'paint' })));
    for (const x of [0.7, -0.7]) level.add(new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1).translate(x, 0.9, 2.1), new THREE.MeshPhysicalMaterial({ name: 'headlight' })));
    for (const x of [0.7, -0.7]) level.add(new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1).rotateY(Math.PI).translate(x, 0.9, -2.1), new THREE.MeshPhysicalMaterial({ name: 'brakelight' })));
    if (windows && k < 2) level.add(new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5).translate(0, 1.4, 2.1), new THREE.MeshPhysicalMaterial({ name: 'glass', color: 0x0c1012, transparent: true, opacity: 0.6 })));
    group.add(level);
  }
  return group;
}
/** A library that has these models. */
const library = (has: Record<string, () => Promise<THREE.Group>>) => ({
  knows: vi.fn(async (id: string) => id in has), get: vi.fn((id: string) => has[id]!()), complain: vi.fn(), refuse: vi.fn(),
});
const soon = () => new Promise((r) => { setTimeout(r, 0); });
/** Brings all models that there are. */
async function bring(models: TrafficModels): Promise<void> {
  for (let k = 0; k < 200 && !models.complete; k++) {
    models.bringMore();
    await soon();
  }
}

let origin: FloatingOrigin;
let seen: SeenLamp[], pairs: HeadlightPair[];
function world(quality: QualityName, dark = 1): WorldContext {
  [seen, pairs] = [[], []];
  const lamps = { dark, shining: dark > 0, see: (l: SeenLamp) => seen.push(l), addPair: (p: HeadlightPair) => pairs.push(p), addGlow: () => {} };
  return { scene: new THREE.Scene(), origin, graphics: GRAPHICS[quality], lamps, atmosphere: { units: () => 1e-4 }, conditions: { loss: () => 0 }, gl: { extensions: { has: () => true } } } as unknown as WorldContext;
}
const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 5000);
const look = (dt = 1 / 60): ViewInfo => {
  camera.updateMatrixWorld();
  return { camera, dt } as unknown as ViewInfo;
};
/** Somebody so many metres in front of the camera, which looks along -z. */
let id = 0;
const vehicle = (far: number, more: Partial<TrafficVehicle> = {}): TrafficVehicle => ({
  id: ++id, model: 'suv' as TrafficModelId, paint: 0x336699, plate: 5, pulledBy: null, occupied: true, position: new THREE.Vector3(origin.x, 0, origin.z - far), quaternion: new THREE.Quaternion(),
  velocity: new THREE.Vector3(), speed: 0, spin: 0, steer: 0, roll: 0, pitch: 0, twist: 0, brake: false, reverse: false, signal: 'off', flash: false, lights: 'low', horn: false, rpm: 0, load: 0, presence: 1, ...more,
});
const page = () => (trafficUniforms.trafficPage.value!.image.data as unknown as Float32Array);
const row = (k: number) => page().subarray(k * WIDE, (k + 1) * WIDE);
const solidOf = (ctx: WorldContext) => ctx.scene.getObjectByName('traffic') as TrafficBatch;

beforeEach(() => { origin = new FloatingOrigin(); });

describe('the picture of the traffic', () => {
  async function show(vehicles: TrafficVehicle[], quality: QualityName = 'medium', dark = 1) {
    const models = new TrafficModels(library({ 'traffic-suv': async () => model() }) as unknown as ModelLibrary);
    await bring(models);
    const ctx = world(quality, dark);
    const view = new TrafficView(ctx, models, () => vehicles, () => true);
    return { view, ctx, models, solid: solidOf(ctx), look: models.look('suv') };
  }

  it('draws a vehicle the plainer the further away it is, and never the finest model into a mirror or a shadow', async () => {
    const { near, middle } = GRAPHICS.medium.traffic;
    const all = [near * 0.7, near * 1.6, middle * 1.6].map((far) => vehicle(far));
    const { view, solid, look: { solid: [fine, plain, far] } } = await show(all);
    view.update(look());
    expect(solid.rows, 'nobody who has just come goes over from another level').toBe(3);
    const shows = (picture: 'main' | 'mirror' | 'shadow') => [...solid.shows[picture].subarray(0, 3)];
    expect(shows('main')).toEqual([fine, plain, far]);
    expect(shows('mirror')).toEqual([plain, far, far]);
    expect(shows('shadow')).toEqual([plain, plain, NONE]); // beyond the reach of the shadows
  });

  it('has windows in the mirrors that nobody can look through, where there is no other draw for them', async () => {
    const models = new TrafficModels(library({ 'traffic-suv': async () => model(true) }) as unknown as ModelLibrary);
    await bring(models);
    const { solid, glass, inMirrors } = models.look('suv');
    const { shapes, geometry } = models.solid;
    const [plain, shut] = [shapes[solid[1]!]!, shapes[inMirrors]!];
    expect([shut.start, shut.count]).toEqual([plain.start, plain.count + 6]); // the pane is two triangles behind the others
    const [color, index] = [geometry.getAttribute('color'), geometry.getIndex()!];
    const pane = Array.from({ length: 6 }, (_, k) => index.getX(shut.start + plain.count + k));
    for (const corner of pane) expect([color.getX(corner) < 0.3, color.getW(corner)], 'dark, and without the paint of the vehicle').toEqual([true, 0]);
    const ctx = world('medium');
    new TrafficView(ctx, models, () => [vehicle(12), vehicle(100)], () => true).update(look());
    const [outside, windows] = [solidOf(ctx), ctx.scene.getObjectByName('windows of traffic') as TrafficBatch];
    expect([...outside.shows.mirror.subarray(0, 2)]).toEqual([inMirrors, solid[2]]);
    expect([outside.shows.main[0], windows.shows.main[0], windows.shows.mirror[0]]).toEqual([solid[0], glass[0], NONE]);
  });

  it('lets one level of detail give way to the next one softly, by the clock, and does not go back and forth where they meet', async () => {
    const { near } = GRAPHICS.medium.traffic;
    const v = vehicle(near * 3);
    const { view, solid, look: { solid: [fine, plain] } } = await show([v]);
    for (let k = 0; k < 40; k++) view.update(look());
    expect(solid.shows.main[0]).toBe(plain);
    v.position.setZ(origin.z - near * 0.8);
    view.update(look());
    expect(row(2)[AT.there], 'in the first frame, too, the old one is there: a graphics card knows no -0').toBeLessThan(0);
    view.update(look());
    expect(solid.rows).toBe(3);
    expect([...solid.shows.main.subarray(0, 3)]).toEqual([NONE, fine, plain]);
    expect([...solid.shows.shadow.subarray(0, 3)], 'the shadow stays as it is').toEqual([plain, NONE, NONE]);
    const [coming, going] = [row(1)[AT.there]!, row(2)[AT.there]!];
    expect(coming).toBeGreaterThan(0);
    expect(coming, 'both together have every pixel once').toBeCloseTo(-going, 6);
    expect(row(0)[AT.there]).toBe(1);
    for (let k = 0; k < 30; k++) view.update(look());
    expect([solid.rows, solid.shows.main[0]]).toEqual([1, fine]);
    // where the change begins, with a driver who does not keep the distance to the inch
    v.position.setZ(origin.z - near * 1.1);
    for (let k = 0; k < 30; k++) view.update(look());
    let changes = 0;
    for (let k = 0, last = solid.shows.main[0]; k < 400; k++) {
      v.position.setZ(origin.z - near * (1 + 0.025 * Math.sin(k / 8)));
      view.update(look());
      if (solid.rows === 1 && solid.shows.main[0] !== last) changes++;
      if (solid.rows === 1) last = solid.shows.main[0];
    }
    expect(changes).toBeLessThan(2);
  });

  it('draws everybody that there can be, also when all of them go over to another level of detail at once', async () => {
    const { near } = GRAPHICS.medium.traffic;
    const all = Array.from({ length: MOST_VEHICLES }, () => vehicle(near * 3));
    const { view, solid, look: { solid: [fine] } } = await show(all);
    for (let k = 0; k < 40; k++) view.update(look());
    for (const v of all) v.position.setZ(origin.z - near * 0.8);
    for (let k = 0; k < 40; k++) {
      view.update(look());
      const drawn = [...solid.shows.main.subarray(0, solid.rows)].filter((shape) => shape !== NONE);
      expect(drawn.length).toBeGreaterThanOrEqual(all.length);
      expect(solid.rows).toBeLessThanOrEqual(ROWS);
    }
    expect([...solid.shows.main.subarray(0, solid.rows)]).toEqual(all.map(() => fine));
  });

  it('lays the shade below the middle of the body, which is not the middle between the axles, whoever stands in for the vehicle', async () => {
    const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
    // there is no model of either: the trailer is a plain box, and the large SUV is a small one that has been stretched
    const all = (['trailer-semi', 'suv-large', 'suv'] as const).map((model) => vehicle(40, { model, quaternion: turned }));
    const { view, models } = await show(all, 'low');
    expect(models.look('suv-large').forward).not.toBeCloseTo(0, 2);
    view.update(look());
    for (const [k, { model, position, quaternion }] of all.entries()) {
      const { ahead, length } = TRAFFIC_MODELS[model];
      const own = row(k);
      const along = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
      const middle = new THREE.Vector3(own[3], own[7], own[11]).addScaledVector(along, own[AT.shadeAhead]!);
      expect(middle.toArray(), model).toEqual(position.clone().addScaledVector(along, ahead - length / 2).toArray().map((x, axis) => expect.closeTo(x - [origin.x, 0, origin.z][axis]!, 3)));
      expect([own[AT.shade + 1], own[AT.shade + 2]! > 0.5], model).toEqual([expect.closeTo(length, 4), true]);
    }
  });

  it('does not notice when the origin of the scene moves', async () => {
    const v = vehicle(20, { quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, 0.7, 0.02)) });
    const { view } = await show([v]);
    const place = () => {
      const m = new THREE.Matrix4().fromArray([...row(0).subarray(0, 12), 0, 0, 0, 1]).transpose();
      return new THREE.Vector3(1, 2, 3).applyMatrix4(m).add(new THREE.Vector3(origin.x, 0, origin.z)).toArray();
    };
    view.update(look());
    const before = place();
    expect(before).toEqual(new THREE.Vector3(1, 2, 3).applyQuaternion(v.quaternion).add(v.position).toArray().map((x) => expect.closeTo(x, 4)));
    expect(origin.focus(9000, -5000)).toBe(true);
    camera.position.set(-origin.x, 0, -origin.z);
    view.update(look());
    expect(place()).toEqual(before.map((x) => expect.closeTo(x, 2)));
    camera.position.set(0, 0, 0);
  });

  it('hands in the lamps that face the eye, and the headlights of the nearest for the light on the road, who take turns softly', async () => {
    const back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    const all = Array.from({ length: 6 }, (_, k) => vehicle(20 + 15 * k, k === 0 ? { quaternion: back } : {}));
    const { view } = await show(all, 'medium');
    for (let k = 0; k < 60; k++) {
      [seen.length, pairs.length] = [0, 0];
      view.update(look());
    }
    expect(seen.length, 'both headlights of all but the one that drives away').toBe(10);
    expect(pairs.length).toBe(GRAPHICS.medium.traffic.beams);
    expect(pairs.every(({ lit }) => lit === 1)).toBe(true);
    expect(pairs[0]!.middle.z).toBeLessThan(-20); // it drives away, so its headlights are on the other side
    expect(pairs[0]!.ahead.z).toBeCloseTo(-1, 5);
    all[5]!.position.setZ(origin.z - 10);
    pairs.length = 0;
    view.update(look());
    pairs.length = 0;
    view.update(look());
    const lit = pairs.map((p) => p.lit).sort((a, b) => a - b);
    expect(lit.length).toBe(GRAPHICS.medium.traffic.beams + 1);
    expect([lit[0]! < 0.1, lit[1]! > 0.9 && lit[1]! < 1]).toEqual([true, true]);
  });

  it('lets the light of somebody who appears far away come with him, and not all at once', async () => {
    const v = vehicle(1300, { presence: 0.1 });
    const { view } = await show([v]);
    const light = () => {
      seen.length = 0;
      view.update(look());
      return seen.reduce((sum, { candela }) => sum + candela, 0);
    };
    const first = light();
    Object.assign(v, { presence: 1 });
    expect(first / light()).toBeCloseTo(0.1, 5);
  });

  it('shows as much light of a vehicle with four headlights beyond 400 m, where they are one point in its middle, as before', async () => {
    const [near, far] = [vehicle(380), vehicle(410)];
    const { view, look: { lenses } } = await show([near, far]);
    const two = lenses.filter(({ kind }) => kind === 'headlight');
    const four = two.flatMap((lens) => [{ ...lens, share: lens.share * 0.7 }, { ...lens, share: lens.share * 0.3, at: lens.at.clone().setX(lens.at.x * 0.6) }]);
    (lenses as unknown[]).splice(0, lenses.length, ...four);
    view.update(look());
    const [several, one] = [seen.filter(({ at }) => at.z > -400), seen.filter(({ at }) => at.z < -400)];
    expect([several.length, one.length]).toEqual([4, 1]);
    expect(one[0]!.at.x).toBeCloseTo(0, 5);
    expect(one[0]!.candela / several.reduce((sum, { candela }) => sum + candela, 0)).toBeCloseTo(1, 1);
  });

  it('shows brake lamps and turn signals by day on every quality, and nothing else there where the setting has no glare by day', async () => {
    const back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    for (const [quality, others] of [['low', 0], ['medium', 2]] as const) {
      const all = [vehicle(30, { lights: 'day' }), vehicle(90, { quaternion: back, brake: true }), vehicle(400, { quaternion: back, brake: true })];
      const { view } = await show(all, quality, 0);
      view.update(look());
      const near = seen.filter(({ at }) => at.z > -60).length;
      expect([near, seen.length - near], quality).toEqual([others, 2]); // both headlights that run by day, and both brake lamps of the nearer one that brakes
    }
  });

  it('shows headlights that are lit by day because of fog or rain from afar on every quality, and by day it does not hold their light back as at night', async () => {
    for (const quality of ['low', 'medium'] as const) {
      const v = vehicle(150);
      const { view } = await show([v], quality, 0);
      view.update(look());
      expect(seen.length, quality).toBe(2);
      const light = seen[0]!.candela;
      Object.assign(v, { lights: 'day' });
      for (let k = 0; k < 10; k++) view.update(look());
      seen.length = 0;
      view.update(look());
      expect(seen.length, `${quality}: lamps that run on every clear day do not dot the whole road`).toBe(0);
      const night = await show([vehicle(150)], quality, 1);
      night.view.update(look());
      expect(light / seen[0]!.candela, quality).toBeGreaterThan(5);
    }
  });

  it('does not let somebody near by turn into another vehicle when his own model has come, only further away', async () => {
    let arrive = (_: THREE.Group) => {};
    const models = new TrafficModels(library({ 'traffic-suv': async () => model(), 'traffic-pickup': () => new Promise((r) => { arrive = r; }) }) as unknown as ModelLibrary);
    const bringSome = async () => { for (let k = 0; k < 40; k++) { models.bringMore(); await soon(); } };
    await bringSome();
    const v = vehicle(20, { model: 'pickup' });
    const ctx = world('medium');
    const view = new TrafficView(ctx, models, () => [v], () => true);
    view.update(look());
    const [suv, solid] = [models.look('suv').solid, solidOf(ctx)];
    expect(solid.shows.main[0]).toBe(suv[0]);
    arrive(model());
    await bringSome();
    const pickup = models.look('pickup').solid;
    expect(pickup).not.toEqual(suv);
    for (let k = 0; k < 60; k++) view.update(look());
    expect([solid.rows, solid.shows.main[0]]).toEqual([1, suv[0]]);
    v.position.setZ(origin.z - 2 * GRAPHICS.medium.traffic.middle);
    for (let k = 0; k < 60; k++) view.update(look());
    expect(solid.shows.main[0]).toBe(pickup[2]);
    v.position.setZ(origin.z - 20);
    for (let k = 0; k < 60; k++) view.update(look());
    expect(solid.shows.main[0], 'and he stays so when he comes back').toBe(pickup[0]);
  });

  it('leaves out who is not there, forgets who has gone, and needs nothing that it does not have when nobody is on the road', async () => {
    const all = [vehicle(20, { presence: 0 }), vehicle(30, { presence: 0.4 })];
    const { view, solid } = await show(all);
    view.update(look());
    expect([solid.rows, row(0)[AT.there]]).toEqual([1, expect.closeTo(0.4, 5)]);
    const before = [...row(0).subarray(AT.paint, AT.paint + 4)];
    Object.assign(all[1]!, { id: 999, paint: 0x112233, plate: 77 });
    view.update(look());
    expect([...row(0).subarray(AT.paint, AT.paint + 4)], 'somebody else in the same place has a paint and a plate of his own').not.toEqual(before);
    // those who come along together have numbers in a row, and so bands, words and clothes of their own: nobody follows twins
    Object.assign(all[0]!, { id: 998, presence: 1 });
    view.update(look());
    const [one, other] = [row(0)[AT.look]!, row(1)[AT.look]!];
    for (const many of [3, 4, 7]) expect(one % many, `one of ${many}`).not.toBe(other % many);
    all.length = 0;
    for (let k = 0; k < 5; k++) view.update(look());
    expect([solid.visible, (view as unknown as { shown: Map<unknown, unknown> }).shown.size]).toEqual([false, 0]);
  });
});

describe('the models of the traffic', () => {
  it('come one after the other, the commonest first, and others stand in for those that are missing or on their way', async () => {
    const asked: string[] = [];
    const get = (id: string) => async () => { asked.push(id); return model(); };
    const own = library({ 'traffic-hatch': get('hatch'), 'traffic-suv': get('suv'), 'traffic-bus': get('bus') });
    const models = new TrafficModels(own as unknown as ModelLibrary);
    const box = models.look('suv');
    expect(box.solid.every((shape) => shape > 0), 'a plain box to begin with').toBe(true);
    await bring(models);
    expect(asked).toEqual(['suv', 'hatch', 'bus']);
    expect(models.look('suv')).not.toBe(box);
    expect([models.look('sedan2').solid, models.look('rv-a').solid]).toEqual([models.look('hatch').solid, models.look('bus').solid]);
    expect(models.look('sedan2').stretch[2], 'as long as it should be').toBeCloseTo(4.72 / 4.4, 5);
    expect(models.look('motorcycle').solid, 'which is like nothing else').not.toEqual(models.look('suv').solid);
    expect(own.complain, 'a model without wheels').toHaveBeenCalledTimes(3);
  });

  it('that have nothing in them are not shown, and the player is told what to do in Blender', async () => {
    const empty = new THREE.Group().add(Object.assign(new THREE.Group(), { name: 'Empty' }));
    const loose = model();
    loose.getObjectByName('lod0')!.clear(); // its parts have been forgotten
    const late = model();
    late.getObjectByName('lod0')!.removeFromParent();
    const own = library({ 'traffic-hatch': async () => model(), 'traffic-camper': async () => empty, 'traffic-van': async () => loose, 'traffic-suv': async () => late });
    const models = new TrafficModels(own as unknown as ModelLibrary);
    await bring(models);
    const said = own.complain.mock.calls.map(([text]) => text as string).filter((text) => text.includes('nothing'));
    expect(said.map((text) => /traffic-\w+/.exec(text)![0]).sort()).toEqual(['traffic-camper', 'traffic-van']);
    expect(said.every((text) => text.includes('Blender')) && !own.refuse.mock.calls.length).toBe(true);
    expect([models.look('camper').solid, models.look('van').solid], 'the next best').toEqual([models.look('suv').solid, models.look('suv').solid]);
    expect(models.look('suv').solid[0], 'one without its first level begins with the next one').toBeGreaterThan(0);
  });

  it('are given up when they are broken, and asked for again when the connection was lost', async () => {
    let tries = 0;
    const models = new TrafficModels(library({
      'traffic-suv': async () => { throw new Error('no GLB'); }, 'traffic-hatch': async () => { if (tries++ < 2) throw new LostDownload('gone'); return model(); },
    }) as unknown as ModelLibrary);
    for (let k = 0; k < 40; k++) { models.bringMore(); await soon(); }
    expect([tries, models.complete], 'once more when all others have had their turn, and then there is a pause').toEqual([2, false]);
    const now = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 60_000);
    await bring(models);
    now.mockRestore();
    expect([tries, models.complete]).toEqual([3, true]);
    expect(models.look('suv').solid, 'the next best').toEqual(models.look('hatch').solid);
  });

  it('all come but one that is lost each time, and nobody has to hear of it', async () => {
    const own = library({ ...Object.fromEntries(Object.keys(TRAFFIC_MODELS).map((id) => [`traffic-${id}`, async () => model()])), 'traffic-suv': async () => { throw new LostDownload('gone'); } });
    const models = new TrafficModels(own as unknown as ModelLibrary);
    for (let k = 0; k < 100; k++) { models.bringMore(); await soon(); }
    expect(own.get.mock.calls.filter(([id]) => id === 'traffic-suv').length).toBeLessThan(4);
    expect(Object.keys(TRAFFIC_MODELS).filter((id) => !models.ready(id as TrafficModelId))).toEqual([]);
    expect(own.complain.mock.calls.flat().filter((text) => /internet/.test(text as string))).toEqual([]);
  });

  it('are missed only once when none of them arrives', async () => {
    const own = library(Object.fromEntries(Object.keys(TRAFFIC_MODELS).map((id) => [`traffic-${id}`, async () => { throw new LostDownload('gone'); }])));
    const models = new TrafficModels(own as unknown as ModelLibrary);
    const now = vi.spyOn(performance, 'now');
    for (let minute = 0; minute < 5; minute++) {
      now.mockReturnValue(60_000 * (minute + 1));
      for (let k = 0; k < 30; k++) { models.bringMore(); await soon(); }
    }
    now.mockRestore();
    expect(own.get.mock.calls.length).toBe(5 * Object.keys(TRAFFIC_MODELS).length);
    expect(own.complain.mock.calls).toEqual([['The other vehicles could not be loaded. Check your internet connection.']]);
  });

  it('are ready when nobody has to be a plain box, unless there will never be anything better', async () => {
    const waiting = new Map<string, (how: THREE.Group | Error) => void>();
    const own = library(Object.fromEntries(Object.keys(TRAFFIC_MODELS).map((id) => [`traffic-${id}`, () => new Promise<THREE.Group>((come, fail) => {
      waiting.set(id, (how) => { if (how instanceof Error) fail(how); else come(how); });
    })])));
    const models = new TrafficModels(own as unknown as ModelLibrary);
    const ready = () => Object.keys(TRAFFIC_MODELS).filter((id) => models.ready(id as TrafficModelId));
    const next = async (id: string, how: THREE.Group | Error = model()) => {
      for (let k = 0; k < 20 && !waiting.has(id); k++) { models.bringMore(); await soon(); }
      waiting.get(id)!(how);
      await soon();
      models.bringMore();
    };
    expect(ready()).toEqual([]);
    await next('suv', new Error('no GLB'));
    expect(ready(), 'something like it may still come').toEqual([]);
    await next('sedan2');
    expect(ready()).toEqual(['hatch', 'sedan2', 'convertible']);
    for (const id of ['pickup', 'trailer-travel', 'hatch']) await next(id);
    expect(ready(), 'a hatchback for the SUV that never came').toEqual(['hatch', 'sedan2', 'convertible', 'suv', 'pickup', 'trailer-travel']);
    for (const id of ['suv-large', 'van']) await next(id);
    expect(ready(), 'no van that is half as high again').not.toContain('camper');
    await next('camper', new Error('no GLB'));
    expect(ready(), 'but one like that is better than a box').toContain('camper');
    expect(ready()).not.toContain('motorcycle');
    await next('motorcycle', new Error('no GLB'));
    expect(ready(), 'which is like nothing else: a plain one').toContain('motorcycle');
  });
});

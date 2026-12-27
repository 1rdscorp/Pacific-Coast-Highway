/** Every vehicle of the traffic is solid where one sees it, weighs what the settings say, and stands level on its wheels. */
import { existsSync, readFileSync } from 'node:fs';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Matrix4, Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { trafficShape } from '../../src/physics/trafficShapes';

const IDS = Object.keys(TRAFFIC_MODELS) as TrafficModelId[];
const FOLDER = `${__dirname}/../../public/models`;
const { models } = JSON.parse(readFileSync(`${FOLDER}/models.json`, 'utf8')) as { models: Record<string, { file: string }> };
const MODELLED = IDS.filter((id) => models[`traffic-${id}`] && existsSync(`${FOLDER}/${models[`traffic-${id}`]!.file}`));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
/**
 * The rig has the solid parts of the player's. Those leave out what swings past each other in bends, the fairings behind the sleeper, and the legs and the bumper bar of the trailer. A motorcycle would lie
 * on the lower edges of its bags as if it leaned into a bend. Metres, for most corners and for all.
 */
const LESS: Partial<Record<TrafficModelId, [most: number, all: number]>> = { semi: [0.35, 0.6], 'trailer-semi': [0.35, 0.75], motorcycle: [0.12, 0.35] };

/** All corners of the bodywork of a model: everything but its wheels. */
async function bodywork(id: TrafficModelId): Promise<Vector3[]> {
  const root = (await io.read(`${FOLDER}/${models[`traffic-${id}`]!.file}`)).getRoot();
  const all = (node: Node): Node[] => (/^(wheel|lod[12])/.test(node.getName()) ? [] : [node, ...node.listChildren().flatMap(all)]);
  return root.listScenes()[0]!.listChildren().flatMap(all).flatMap((node) => {
    const place = new Matrix4().fromArray(node.getWorldMatrix());
    return (node.getMesh()?.listPrimitives() ?? []).flatMap((p) => {
      const at = p.getAttribute('POSITION')!;
      return Array.from({ length: at.getCount() }, (_, k) => new Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
    });
  });
}
/** The least and the most of one coordinate of all corners: 0 is across, 1 up, 2 along. */
const range = (shells: readonly Float32Array[], axis: number): [number, number] => {
  const all = shells.flatMap((s) => [...s].filter((_, k) => k % 3 === axis));
  return [Math.min(...all), Math.max(...all)];
};

describe('the solid shape of a vehicle of the traffic', () => {
  it.each(IDS)('%s is as large as its model', (id) => {
    const { width, height, length, ahead, clearance } = TRAFFIC_MODELS[id];
    const { shells } = trafficShape(id);
    const [[left, right], [low, high], [back, front]] = [range(shells, 0), range(shells, 1), range(shells, 2)] as const;
    expect(right).toBeCloseTo(-left, 6);
    expect(Math.abs(2 * right - width)).toBeLessThan(0.15); // the player's tractor has panels that stand out a little
    expect(Math.abs(high - height)).toBeLessThan(0.05);
    expect(Math.abs(front - ahead)).toBeLessThan(0.05);
    expect(Math.abs(back - (ahead - length))).toBeLessThan(0.05);
    if (id === 'motorcycle') return expect(low).toBeCloseTo(0, 1); // it falls over its tires, and has to lie on them
    expect(low).toBeGreaterThanOrEqual(clearance - 0.03);
    expect(low).toBeLessThan(0.46); // or a car drives in under it
  });

  it.each(MODELLED)('%s is solid where its model is', async (id) => {
    const hulls = trafficShape(id).shells.map((s) => new ConvexHull().setFromPoints(Array.from({ length: s.length / 3 }, (_, k) => new Vector3().fromArray(s, 3 * k))));
    /** How far a point is outside of all parts, metres: below 0 inside. */
    const outside = (p: Vector3) => Math.min(...hulls.map(({ faces }) => Math.max(...faces.map(({ normal, constant }) => normal.dot(p) - constant))));
    const { clearance, ahead, drives } = TRAFFIC_MODELS[id];
    // what hangs lower stays out of it on purpose, and so does the drawbar of a trailer, which lies within the vehicle that pulls it
    const far = (await bodywork(id)).filter(({ y, z }) => y > clearance + 0.12 && (drives || z < ahead + 0.04)).map(outside).sort((a, b) => a - b);
    expect(far.length).toBeGreaterThan(100);
    const [most, all] = LESS[id] ?? [0.05, 0.35]; // mirrors stand out further, those of a motorhome by a foot
    expect(far[Math.floor(far.length * 0.95)]).toBeLessThan(most);
    expect(far.at(-1)).toBeLessThan(all);
  });

  it.each(IDS)('%s has its weight on its wheels, so that it neither nods nor leans when it is let go', (id) => {
    const { mass, centre, wheels, inertia } = trafficShape(id);
    expect(mass).toBe(PHYSICS.traffic.vehicles[id].mass);
    for (const v of Object.values(inertia)) expect(v).toBeGreaterThan(0);
    expect(inertia.pitch + inertia.roll).toBeGreaterThan(inertia.yaw); // as in every real body
    if (id === 'motorcycle') return expect(wheels).toHaveLength(0);
    const { drives, hitch } = TRAFFIC_MODELS[id];
    const { front } = PHYSICS.traffic.vehicles[id];
    const hangs = drives ? 0 : front;
    expect(wheels.reduce((sum, w) => sum + w.share, hangs)).toBeCloseTo(1, 6);
    expect(wheels.reduce((sum, w) => sum + w.share * w.x, 0)).toBeCloseTo(0, 6);
    expect(wheels.reduce((sum, w) => sum + w.share * w.z, hangs * (hitch?.z ?? 0))).toBeCloseTo(centre.z, 6);
  });

  it.each(IDS.filter((id) => TRAFFIC_MODELS[id].tows))('%s carries the front of its trailer as well', (id) => {
    const { tows, hitch } = TRAFFIC_MODELS[id];
    const { mass, wheels, centre } = trafficShape(id, tows);
    const { mass: behind, front } = PHYSICS.traffic.vehicles[tows!];
    expect(wheels.reduce((sum, w) => sum + w.share * mass, 0)).toBeCloseTo(mass + behind * front, 3);
    // the moments about the road balance
    expect(wheels.reduce((sum, w) => sum + w.share * mass * w.z, 0)).toBeCloseTo(mass * centre.z + behind * front * hitch!.z, 1);
  });
});

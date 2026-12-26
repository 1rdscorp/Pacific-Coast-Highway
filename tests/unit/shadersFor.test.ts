/** Asking for shaders before they are needed (src/render/stages.ts), and things that arrive while one is driving: they are shown when their shaders are there. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FogGlow } from '../../src/render/FogGlow';
import { Glare } from '../../src/render/Glare';
import { Newcomers, shadersFor, shadersOf, stages } from '../../src/render/stages';
import { PaintedOnce, Painter } from '../../src/world/ocean/Painter';
import { LightStation } from '../../src/world/structures/RoadsideLightStation';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { features } from './helpers';

/**
 * A graphics card that takes its time: `ready()` says that it is done. It has a shader for every material. If the browser does not make them `beside` the page, it calls each of them ready at once, but
 * the page stands still for all that have been asked for since the last question: `waits` are their numbers.
 */
function slowCard(beside = true) {
  let target: THREE.WebGLRenderTarget | null = null, done = false, open = 0;
  const asked: { thing: THREE.Object3D; scene: THREE.Scene; picture: boolean }[] = [];
  const waits: number[] = [];
  const known = new Set<unknown>();
  const programs: { isReady(): boolean; getUniforms(): void }[] = [{ isReady: () => true, getUniforms: () => {} }];
  const gl = {
    info: { programs }, extensions: { has: () => beside }, getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    compile: (things: THREE.Object3D, _: THREE.Camera, scene: THREE.Scene) => things.traverse((thing) => {
      if (!(thing instanceof THREE.Mesh)) return;
      asked.push({ thing, scene, picture: target !== null });
      if (known.has(thing.material)) return;
      known.add(thing.material);
      open++;
      programs.push({ isReady: () => !beside || done, getUniforms: () => { if (open) waits.push(open); open = 0; } });
    }),
  };
  return { gl: gl as unknown as THREE.WebGLRenderer, asked, waits, ready: () => { done = true; } };
}
const soon = () => new Promise((done) => { setTimeout(done, 40); });

const mesh = (looks: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(), looks);
const three = (): THREE.Material[] => [0, 1, 2].map(() => new THREE.MeshBasicMaterial());

it('asks for the shaders of whole scenes in steps, one new shader in each, and leaves nothing out', () => {
  const { gl, asked } = slowCard();
  const [a, b, c] = three() as [THREE.Material, THREE.Material, THREE.Material];
  const [first, second] = [new THREE.Scene(), new THREE.Scene()];
  const all = [mesh(a), mesh(b), mesh(a), mesh(b), mesh(c), mesh(a)];
  first.add(...all.slice(0, 4));
  second.add(...all.slice(4));
  const shares: number[] = [];
  for (const share of shadersOf(gl, [first, second].map((scene) => ({ things: scene.children, scene })), new THREE.Camera())) {
    shares.push(share);
    expect(gl.info.programs!.length, 'known, and new ones').toBeLessThanOrEqual(1 + shares.length);
  }
  expect(gl.info.programs!.length).toBe(4);
  expect(new Set(asked.map(({ thing }) => thing))).toEqual(new Set(all));
  for (const { thing, scene } of asked) expect(scene, 'in its own light').toBe(thing.parent);
  expect(shares).toEqual([...shares].sort((x, y) => x - y));
  expect(shares.at(-1)).toBe(1);
});

it('looks out for things whose shaders nobody has asked for: one of each kind that wears a material, and again when something about it changes', () => {
  const [a, b] = three() as [THREE.Material, THREE.Material];
  const plain = [mesh(a), mesh(a)] as const, other = mesh(b), many = [new THREE.InstancedMesh(new THREE.BoxGeometry(), a, 2), new THREE.InstancedMesh(new THREE.BoxGeometry(), a, 9)] as const;
  const bare = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), a);
  const scene = new THREE.Scene().add(new THREE.PointLight(), new THREE.Group().add(...plain, other), ...many, bare);
  const newcomers = new Newcomers();
  expect(newcomers.in(scene)).toEqual({ scene, things: [plain[0], other, many[0], bare] });
  expect(newcomers.in(scene).things).toEqual([]);
  plain[1].castShadow = true;
  many[1].setColorAt(0, new THREE.Color());
  const [late, own] = [mesh(new THREE.MeshBasicMaterial()), Object.assign(mesh(a), { customDepthMaterial: new THREE.MeshDepthMaterial() })];
  scene.add(late, own);
  expect(newcomers.in(scene).things).toEqual([plain[1], many[1], late, own]);
  b.needsUpdate = true;
  expect(newcomers.in(scene).things).toEqual([other]);
  newcomers.forget();
  expect(newcomers.in(scene).things).toHaveLength(8); // of the nine only the last one that is like another one is missing
});

it('takes the needles on a dial for something else than the dial, which wears the same material: three.js paints a batch with a shader of its own', () => {
  const looks = new THREE.MeshBasicMaterial();
  const [dial, needles] = [mesh(looks), new THREE.BatchedMesh(1, 24, 36, looks)];
  needles.addGeometry(new THREE.BoxGeometry());
  expect(Object.keys(needles.geometry.attributes)).toEqual(Object.keys(dial.geometry.attributes));
  expect(new Newcomers().in(new THREE.Scene().add(dial, mesh(looks), needles)).things).toEqual([dial, needles]);
});

it('knows the painter of a texture that is painted only once from the start, and until it has done its work', () => {
  const [gl, target, others] = [{} as THREE.WebGLRenderer, new THREE.WebGLRenderTarget(1, 1), stages.size];
  let painted = 0;
  const spots = new PaintedOnce(new Painter('Spots', {}, 'void main() {}'), () => { painted++; return target; });
  expect(stages.size).toBe(others + 1);
  for (let k = 0; k < 2; k++) expect(spots.texture(gl)).toBe(target.texture);
  expect([painted, stages.size]).toEqual([1, others]);
});

it('gives the lamps in the glare and in fog the shape of a list of lamps from the start, or three.js would make other shaders for them later', () => {
  const others = new Set(stages);
  const [glare, fog] = [new Glare({}), new FogGlow({})];
  const shapes: string[] = [];
  for (const scene of stages) if (!others.has(scene)) scene.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry instanceof THREE.InstancedBufferGeometry) shapes.push(Object.keys(o.geometry.attributes).join()); });
  expect(shapes).toEqual(['position,aPlace,aFacing,aLight', 'position,aPlace,aFacing,aLight']);
  expect([glare.kept, fog.share]).toEqual([1, 0]);
});

describe('the shaders of something that arrives late', () => {
  it('are made one after the other where the page has to stand still for them', async () => {
    const { gl, waits } = slowCard(false);
    await shadersFor(new THREE.Group().add(...three().map(mesh)), { gl, scene: new THREE.Scene() });
    expect(waits).toEqual([1, 1, 1]);
  });

  it('are asked for as for a picture, in the light of the scene, and the target of the renderer stays what it was', async () => {
    const { gl, asked, ready } = slowCard();
    const [scene, thing, own] = [new THREE.Scene(), mesh(new THREE.MeshBasicMaterial()), new THREE.WebGLRenderTarget(4, 4)];
    gl.setRenderTarget(own);
    let done = false;
    void shadersFor(thing, { gl, scene }).then(() => { done = true; });
    expect(asked).toEqual([{ thing, scene, picture: true }]);
    expect(gl.getRenderTarget()).toBe(own);
    await soon();
    expect(done).toBe(false);
    ready();
    await soon();
    expect(done).toBe(true);
  });

  /** The light station of Point Sur, asked for by somebody who is near enough to see it. */
  const station = async () => {
    const card = slowCard();
    const freed: string[] = [];
    const model = () => {
      const [shape, looks] = [new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()];
      shape.addEventListener('dispose', () => freed.push('shape'));
      return new THREE.Group().add(new THREE.Mesh(shape, looks));
    };
    const root = new THREE.Group(), known = features();
    const ctx = { gl: card.gl, scene: new THREE.Scene(), root, section: { features: known }, models: { get: async () => model() }, graphics: { anisotropy: 1 } } as unknown as WorldContext;
    const part = new LightStation(ctx);
    const tower = known.buildings.find((b) => b.kind === 'lighthouse')!;
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(tower.x + 1200, 60, tower.z);
    const view = { camera, x: camera.position.x, z: camera.position.z, y: 60, time: 0 } as unknown as ViewInfo;
    Object.assign(ctx, { conditions: { lux: () => 1e5 } });
    part.update(view);
    await soon();
    const shown = () => {
      let meshes = 0;
      root.traverse((o) => { if (o instanceof THREE.Mesh) meshes++; });
      return meshes;
    };
    return { part, card, freed, shown };
  };

  it('are waited for by the light station, so that it does not hold up the drive', async () => {
    const { card, shown } = await station();
    expect(card.asked.length).toBe(2);
    expect(shown()).toBe(0);
    card.ready();
    await soon();
    expect(shown()).toBe(2);
  });

  it('do not bring it back when the drive has ended meanwhile', async () => {
    const { part, card, freed, shown } = await station();
    part.dispose();
    card.ready();
    await soon();
    expect([shown(), freed.length]).toEqual([0, 2]);
  });
});

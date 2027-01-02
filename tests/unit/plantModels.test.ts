import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { random } from '../../src/core/math';
import { LampShadows } from '../../src/world/light/LampShadows';
import { FLOWERS, GRASS } from '../../src/world/plants/habitats';
import { leafMips } from '../../src/world/plants/leafMips';
import { plantLevels } from '../../src/world/plants/PlantModel';
import { PlantField } from '../../src/world/plants/PlantField';
import { SHOWN_GLSL, shows } from '../../src/world/plants/PlantMaterial';
import { LAYERS, NAMES, SPECIES, type SpeciesName } from '../../src/world/plants/species';
import { furthest } from '../../src/world/rocks/farShadows';
import { numberOf } from './numberOf';
import { functionsOf } from './runShader';

const MODELS = resolve(import.meta.dirname, '../../public/models');
const PAGES = resolve(import.meta.dirname, '../../tools/plants/pages');

beforeAll(() => {
  globalThis.ImageData ??= class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} } as unknown as typeof ImageData;
});

/** A flat piece of two triangles, `x` metres to the side, that wears the topmost of so many rows of its picture. */
function card(x: number, material: THREE.Material, rows = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), material);
  const uv = mesh.geometry.attributes.uv!;
  for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) / rows);
  mesh.position.x = x;
  return mesh;
}

describe('the model of a plant', () => {
  const map = new THREE.Texture();
  const leaves = new THREE.MeshStandardMaterial({ map, name: 'leaves' });
  const petals = new THREE.MeshStandardMaterial({ map, name: 'petals' });
  const bark = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), name: 'bark' });
  const model = new THREE.Group();
  const lod = (n: number, ...meshes: THREE.Mesh[]) => {
    const node = Object.assign(new THREE.Group(), { name: `lod${n}` });
    node.add(...meshes);
    model.add(node);
  };
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1, 8), bark);
  lod(0, card(3, petals, 3), card(0, leaves, 3), card(1, leaves, 3), trunk);
  lod(1, card(0, leaves, 3));
  lod(2, card(0, leaves, 3), card(0, petals, 3));
  const levels = plantLevels(model, 3);
  const part = (level: number, at = 0) => levels[level]![at]!.geometry.attributes.aPart!;

  it('is drawn in one piece for each picture that it wears', () => {
    expect(levels.map((l) => l.length)).toEqual([2, 1, 1]);
    expect(levels[0]![0]!.geometry.index!.count).toBe(3 * 6);
    // moved to where its object stands, and the flower after the leaves, so that it shows where both share a place
    const { position, aPart } = levels[0]![0]!.geometry.attributes;
    const last = levels[0]![0]!.geometry.index!.getX(3 * 6 - 1);
    expect(position!.getX(last)).toBeGreaterThan(2.7);
    expect(aPart!.getY(last)).toBe(1);
  });

  it('wears the topmost of the plants on its picture, whose number species.ts tells, but all of a picture that shows a single one', () => {
    const rows = (parts: { rows: number }[]) => parts.map((p) => p.rows);
    expect(levels.map(rows)).toEqual([[3, 1], [3], [3]]); // the bark has a picture of its own
    expect(rows(plantLevels(model)[0]!)).toEqual([1, 1]);
    expect(rows(plantLevels(model, 4)[0]!), 'a row is only so high').toEqual([1, 1]);
    // what the shader is told, for a tuft that comes from Blender with nothing but its shape and its picture
    const worn = (piece: THREE.Mesh) => {
      const tuft = new PlantField('grass', new THREE.Group().add(piece), {
        species: SPECIES.grass, reach: 90, detail: SPECIES.grass.detail, layer: LAYERS.grass, shared: { uEye: { value: new THREE.Vector3() }, uClear: { value: 0 }, uStands: { value: 0 } }, shadowReach: 160, wind: true, softEdges: true, anisotropy: 1,
        smallPictures: false,
      }, 0, 0);
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
      ((tuft.group.children[0] as THREE.Mesh).material as THREE.Material).onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null!);
      return numberOf(shader, 'uRows')[0];
    };
    expect(worn(card(0, leaves, 4))).toBe(4);
    expect(worn(card(0, leaves))).toBe(1);
  });

  it('knows its twigs, which a plant may leave out: one number for all corners of one, but none for a trunk or for the picture of a whole plant', () => {
    const own = new Set<number>();
    for (let k = 0; k < 4; k++) own.add(part(0).getX(k));
    expect(own.size).toBe(1);
    expect(part(0).getX(4)).not.toBe(part(0).getX(0));
    expect(part(0).getZ(0)).toBe(1);
    expect(part(0, 1).getZ(0)).toBe(0);
    expect(part(2).getZ(0)).toBe(0);
    expect(part(2).getZ(4)).toBe(1); // but flowers come and go at every distance
    expect([part(0).getW(0), part(0, 1).getW(0), part(2).getW(0)], 'a picture of the whole plant, which gives way to a car').toEqual([0, 0, 1]);
  });
});

describe('one level of detail and the next', () => {
  const detail = SPECIES.coffeeberry.detail;

  it('wear the same material, but each is told its own distances', () => {
    const leaves = new THREE.MeshStandardMaterial({ name: 'leaves' });
    const model = new THREE.Group();
    for (const l of [0, 1, 2]) model.add(Object.assign(new THREE.Group().add(card(0, leaves)), { name: `lod${l}` }));
    const field = new PlantField('coffeeberry', model, {
      species: SPECIES.coffeeberry, reach: 380, detail, layer: LAYERS.scrub, shared: { uEye: { value: new THREE.Vector3() }, uClear: { value: 0 }, uStands: { value: 0 } }, shadowReach: 160, wind: true, softEdges: true, anisotropy: 1,
      smallPictures: false,
    }, 0, 1);
    const meshes = field.group.children as THREE.Mesh[];
    expect(meshes.length).toBe(3);
    expect(new Set(meshes.map((m) => m.material)).size).toBe(1); // every material costs the script as much as a thing to draw
    meshes.forEach((m, level) => {
      const shown = m.geometry.attributes.aShow as THREE.InstancedBufferAttribute;
      const last = shown.meshPerAttribute * shown.count - 1;
      expect(last, 'enough for all plants of a mesh').toBeGreaterThan(1e6);
      for (const plant of [0, last]) {
        const k = Math.floor(plant / shown.meshPerAttribute);
        expect([shown.getX(k), shown.getY(k), shown.getZ(k), shown.getW(k)]).toEqual(shows(detail, level).toArray().map(Math.fround));
      }
    });
  });

  /** What is there of each level at a distance, while the camera moves (0) or stands (1). */
  const there = (away: number, uStands: number): number[] => (
    [0, 1, 2].map((level) => functionsOf(SHOWN_GLSL, { aShow: shows(detail, level).toArray(), uStands }).shownAt!(away) as number));
  const distances = Array.from({ length: 400 }, (_, k) => 0.11 + k * 0.237);

  it('take turns so that one of them is always all there: nobody can see through a plant that changes', () => {
    for (const stands of [0, 0.4, 1]) for (const away of distances) expect(Math.max(...there(away, stands)), `${away.toFixed(1)} m, standing ${stands}`).toBeGreaterThan(0.999);
    const halves = distances.filter((away) => there(away, 0).some((share) => share > 0.02 && share < 0.98));
    expect(halves.length).toBeGreaterThan(20); // and while one drives, they do so bit by bit
  });

  it('do not stay half way when the camera stands', () => {
    const halves = distances.filter((away) => there(away, 1).some((share) => share > 0.001 && share < 0.999));
    expect(halves.length).toBeLessThanOrEqual(2);
    for (const away of distances) if (!halves.includes(away)) expect(there(away, 1).reduce((a, b) => a + b), `${away.toFixed(1)} m`).toBeCloseTo(1, 3);
  });
});

describe('the shadows of plants', () => {
  /** What the sun sees of a piece of land, so many metres from side to side. */
  const picture = (across: number) => new THREE.Frustum().setFromProjectionMatrix(new THREE.OrthographicCamera(-across / 2, across / 2, across / 2, -across / 2, 1, 500).projectionMatrix);
  const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 4000);
  const thrown = (name: SpeciesName, look: THREE.Frustum) => {
    const model = new THREE.Group();
    for (const l of [0, 1, 2]) model.add(Object.assign(new THREE.Group().add(card(0, new THREE.MeshStandardMaterial({ name: 'leaves' }))), { name: `lod${l}` }));
    const species = SPECIES[name];
    const field = new PlantField(name, model, {
      species, reach: 380, detail: species.detail, layer: LAYERS[species.layer], shared: { uEye: { value: new THREE.Vector3() }, uClear: { value: 0 }, uStands: { value: 0 } }, shadowReach: 160, wind: true, softEdges: true, anisotropy: 1,
      smallPictures: false,
    }, 0, species.shadows);
    return (field.group.children as THREE.Mesh[]).filter((m) => m.castShadow && (!m.frustumCulled || m.intersectsFrustum(look))).length; // as three.js asks
  };

  it('are drawn for bushes close by, but not into the coarse picture of the land far away; trees are in all of them, but not on a night when only headlights throw shadows', () => {
    const [close, far, view] = [picture(140), picture(420), new THREE.Frustum().setFromProjectionMatrix(eye.projectionMatrix)];
    furthest.add(far);
    const shadows = new LampShadows(64, 100);
    shadows.autoUpdate = false; // no sun and no moon
    const looks = [close, far, shadows.getFrustum(0), view];
    expect(looks.map((look) => thrown('coyoteBrush', look))).toEqual([1, 0, 0, 1]);
    expect(looks.map((look) => thrown('cypress', look))).toEqual([2, 2, 0, 2]);
  });
});

describe('the shadow of a plant', () => {
  it('knows nothing of the camera that makes room for itself or comes to a stand: on the road one would see it shrink', () => {
    const species = SPECIES.coyoteBrush;
    const field = new PlantField('coyoteBrush', new THREE.Group().add(card(0, new THREE.MeshStandardMaterial({ name: 'leaves' }))), {
      species, reach: 380, detail: species.detail, layer: LAYERS[species.layer], shared: { uEye: { value: new THREE.Vector3() }, uClear: { value: 1 }, uStands: { value: 1 } }, shadowReach: 160, wind: true, softEdges: true,
      anisotropy: 1, smallPictures: false,
    }, 0, 1);
    const { vertexShader, fragmentShader } = THREE.ShaderLib.depth;
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader };
    (field.group.children[0] as THREE.Mesh).customDepthMaterial!.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null!);
    expect([shader.uniforms.uClear!.value, shader.uniforms.uStands!.value]).toEqual([0, 0]);
  });
});

describe('a plant of which none is in view', () => {
  it('is drawn once with no size, so that its picture is on the graphics card, and then no more', () => {
    const model = new THREE.Group().add(Object.assign(new THREE.Group().add(card(0, new THREE.MeshStandardMaterial({ name: 'leaves' }))), { name: 'lod0' }));
    const species = SPECIES.pampas;
    const field = new PlantField('pampas', model, {
      species, reach: 380, detail: species.detail, layer: LAYERS[species.layer], shared: { uEye: { value: new THREE.Vector3() }, uClear: { value: 0 }, uStands: { value: 0 } }, shadowReach: 160, wind: true, softEdges: true, anisotropy: 1,
      smallPictures: false,
    }, 0, 0);
    const meshes = field.group.children as THREE.Mesh<THREE.InstancedBufferGeometry>[];
    const round = () => { field.begin(0, 1, 0); field.finish(); };
    round();
    for (const m of meshes) {
      expect(m.visible).toBe(true);
      expect(m.geometry.instanceCount).toBe(1);
      expect([...m.geometry.attributes.aPlace!.array.slice(0, 4)]).toEqual([0, 0, 0, 0]);
      m.onAfterRender(null!, null!, null!, null!, null!, null!); // as three.js does
      expect(m.visible).toBe(false);
    }
    round();
    expect(meshes.some((m) => m.visible)).toBe(false);
  });
});

describe('small copies of a leaf picture', () => {
  /** Blades of grass that are hardly two pixels wide, stand here and there, and lean a little. */
  const rnd = random(5);
  const blades = { width: 128, height: 128, data: new Uint8ClampedArray(128 * 128 * 4).fill(90) };
  for (let k = 3; k < blades.data.length; k += 4) blades.data[k] = 0;
  for (let n = 0; n < 11; n++) {
    const [foot, lean] = [rnd() * 128, (rnd() - 0.5) * 0.4];
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const k = (y * 128 + x) * 4 + 3;
      blades.data[k] = Math.max(blades.data[k]!, 255 * Math.min(1, Math.max(0, 1.4 - Math.abs(x - foot - lean * y))));
    }
  }
  const drawn = (p: { data: Uint8ClampedArray }) => {
    let n = 0;
    for (let k = 3; k < p.data.length; k += 4) if (p.data[k]! >= 128) n++;
    return n / (p.data.length / 4);
  };

  it('keep thin blades, which would vanish in ordinary ones', () => {
    const copies = leafMips(blades);
    expect(copies.map((c) => c.width)).toEqual([128, 64, 32, 16, 8, 4, 2, 1]);
    for (const c of copies.slice(1, 5)) {
      expect(drawn(c), `${c.width} pixels`).toBeGreaterThan(0.7 * drawn(blades));
      expect(drawn(c), `${c.width} pixels`).toBeLessThan(1.4 * drawn(blades));
    }
  });

  it('do not change what is solid or empty', () => {
    const full = (alpha: number) => leafMips({ width: 16, height: 16, data: Uint8ClampedArray.from({ length: 16 * 16 * 4 }, (_, k) => (k % 4 === 3 ? alpha : 60)) });
    expect(full(255).every((c) => drawn(c) === 1)).toBe(true);
    expect(full(0).every((c) => drawn(c) === 0)).toBe(true);
  });
});

describe('the plants in public/models', () => {
  const list = JSON.parse(readFileSync(resolve(MODELS, 'models.json'), 'utf8')).models as Record<string, { file: string; custom?: boolean }>;
  const files = new Map<string, Document>();
  beforeAll(async () => {
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    for (const name of NAMES) files.set(name, await io.read(resolve(MODELS, list[SPECIES[name].model]!.file)));
  });

  it('wear one row of a picture with several plants, of which there are as many as species.ts says and as the game has kinds', () => {
    expect([SPECIES.grass.rows, SPECIES.wildflowers.rows]).toEqual([Object.keys(GRASS).length, Object.keys(FLOWERS).length]);
    const several = NAMES.filter((name) => SPECIES[name].rows && !list[SPECIES[name].model]!.custom);
    expect(several.length).toBeGreaterThan(0);
    for (const name of several) {
      const corners = files.get(name)!.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives()).map((p) => p.getAttribute('TEXCOORD_0')!);
      const lowest = Math.max(...corners.flatMap((uv) => Array.from({ length: uv.getCount() }, (_, k) => uv.getElement(k, [])[1]!)));
      expect(lowest * SPECIES[name].rows!, name).toBeGreaterThan(0.9);
      expect(lowest * SPECIES[name].rows!, name).toBeLessThan(1);
    }
  });

  it('the ice plant has flowers of the size of real ones, 8 to 10 cm, in the same places from close by and from afar', () => {
    if (list[SPECIES.icePlant.model]!.custom) return;
    /** Sheets with three by three flowers: the middle of each on the map of the plant, and how far it is along one side, metres. */
    const sheets = (node: string) => {
      const petals = files.get('icePlant')!.getRoot().listNodes().find((n) => n.getName() === node)!.getMesh()!.listPrimitives().find((p) => /^petal/i.test(p.getMaterial()!.getName()))!;
      const [at, index] = [petals.getAttribute('POSITION')!, petals.getIndices()!];
      const corner = (k: number) => new THREE.Vector3().fromArray(at.getElement(index.getScalar(k), []));
      return Array.from({ length: index.getCount() / 6 }, (_, n) => {
        const all = Array.from({ length: 6 }, (_, k) => corner(n * 6 + k));
        const box = new THREE.Box3().setFromPoints(all);
        const longest = Math.max(...all.flatMap((a) => all.map((b) => a.distanceTo(b)))); // from corner to corner
        return { middle: box.getCenter(new THREE.Vector3()), side: longest / Math.SQRT2 };
      });
    };
    const [near, far] = [sheets('lod0'), sheets('lod1')];
    // on average a plant is as large as its model on High, and a third larger on Low, where flowers would be the first thing to look wrong
    for (const { side } of [...near, ...far]) {
      expect((side / 3) * 0.9, 'width of a flower').toBeGreaterThan(0.065);
      expect((side / 3) * 1.35, 'width of a flower on Low').toBeLessThan(0.12);
    }
    expect(far.length).toBe(near.length);
    for (const { middle } of far) expect(Math.min(...near.map((one) => Math.hypot(one.middle.x - middle.x, one.middle.z - middle.z)))).toBeLessThan(0.01);
  });

  it('trees far away stand on a trunk of their own, because the one on their picture is lost in its small copies: it is as thick as in life and reaches from deep in the ground up to the leaves', () => {
    type Box = { at: [x: number, y: number, w: number, h: number] };
    const pages = JSON.parse(readFileSync(resolve(PAGES, 'pages.json'), 'utf8')) as Record<string, { size: [number, number]; cells: Record<string, Box> }>;
    for (const name of NAMES.filter((n) => SPECIES[n].layer === 'trees')) {
      const { model, trunk } = SPECIES[name];
      if (list[model]!.custom) continue;
      const { size: [wide, tall], cells } = pages[model.replace('plant-', '')]!;
      /** The triangles of a level that show nothing but this cell of the picture. */
      const wearing = (level: string, cell: string): THREE.Vector3[][] => {
        const [left, top, w, h] = cells[cell]!.at;
        const p = files.get(name)!.getRoot().listNodes().find((n) => n.getName() === level)!.getMesh()!.listPrimitives()[0]!;
        const [at, uv, index] = [p.getAttribute('POSITION')!, p.getAttribute('TEXCOORD_0')!, p.getIndices()!];
        const on = (k: number): boolean => {
          const [u, v] = uv.getElement(k, [0, 0]) as [number, number];
          return u * wide >= left && u * wide <= left + w && v * tall >= top && v * tall <= top + h;
        };
        return Array.from({ length: index.getCount() / 3 }, (_, t) => [0, 1, 2].map((k) => index.getScalar(t * 3 + k))).filter((corners) => corners.every(on))
          .map((corners) => corners.map((k) => new THREE.Vector3().fromArray(at.getElement(k, []))));
      };
      const wood = wearing('lod2', 'bark'); // which has no holes
      /** How far it reaches from side to side at a height, seen from the front and from the side, metres. */
      const across = (y: number): number[] => (['x', 'z'] as const).map((axis) => {
        const cut = wood.flatMap((corners) => corners.flatMap((a, k) => {
          const b = corners[(k + 1) % 3]!;
          return (a.y - y) * (b.y - y) < 0 ? [a[axis] + ((b[axis] - a[axis]) * (y - a.y)) / (b.y - a.y)] : [];
        }));
        return cut.length ? Math.max(...cut) - Math.min(...cut) : 0;
      });
      // the lowest leaves of the finest model that are above this trunk, which may lean
      const ends = [Math.min, Math.max].map((most) => {
        const y = most(...wood.flat().map((corner) => corner.y));
        const there = wood.flat().filter((corner) => Math.abs(corner.y - y) < 0.3);
        return there.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(there.length);
      }) as [THREE.Vector3, THREE.Vector3];
      const lean = ends[1].clone().sub(ends[0]);
      const above = ['leaves0', 'leaves1'].flatMap((cell) => wearing('lod0', cell)).filter(([a, b, c]) => {
        const middle = a!.clone().add(b!).add(c!).divideScalar(3);
        return middle.distanceTo(ends[0].clone().addScaledVector(lean, (middle.y - ends[0].y) / lean.y)) < 1;
      });
      const crown = Math.min(...above.flat().map(({ y }) => y));
      expect(crown, name).toBeGreaterThan(1);
      for (let y = -2.9; y < crown; y += 0.4) expect(Math.min(...across(y)), `${name}, ${y.toFixed(1)} m above the ground`).toBeGreaterThan(0.9 * trunk!.radius);
      expect(Math.max(...wood.flat().map(({ y }) => y)), `${name}: no trunk in front of the leaves`).toBeLessThan(crown + 2.2);
    }
  });

  it('the plumes of pampas grass stay on their stalks in the small copies of its picture, down to the one that is seen 100 m away', async () => {
    if (list[SPECIES.pampas.model]!.custom) return;
    const { readPng } = await import(new URL('../../tools/models/shared/pictures.mjs', import.meta.url).href) as { readPng(file: Buffer): { width: number; height: number; values: Uint8Array } };
    const { width, height, values } = readPng(readFileSync(resolve(PAGES, 'pampas.png')));
    const copies = leafMips({ width, height, data: Uint8ClampedArray.from(values) });
    for (const { width: w, height: h, data } of copies.slice(1, 5)) {
      const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3]! >= 128;
      for (const row of [0, 1]) { // two plants, one below the other, each of them half the picture high
        const [top, foot] = [(row * h) / 2, ((row + 1) * h) / 2];
        const held = new Set<number>(); // what hangs together with the leaves in the lower third
        const next = Array.from({ length: Math.ceil((foot - top) / 3) }, (_, k) => [Math.round(w / 2), foot - 1 - k] as const);
        while (next.length) {
          const [x, y] = next.pop()!;
          if (y < top || y >= foot || held.has(y * w + x) || !solid(x, y)) continue;
          held.add(y * w + x);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) next.push([x + dx, y + dy]);
        }
        let all = 0; // of its upper half, where the plumes are
        let hanging = 0;
        for (let y = top; y < (top + foot) / 2; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { all++; if (!held.has(y * w + x)) hanging++; }
        expect(all, `${w} pixels`).toBeGreaterThan(0.02 * w * w);
        expect(hanging / all, `share of the plumes that hang in the air on the picture ${w} pixels wide`).toBeLessThan(0.12);
      }
    }
  });

  it('are light enough: simple from afar, one picture each, and as large as the game takes them to be', () => {
    let bytes = 0;
    for (const name of NAMES) {
      const { model, layer, radius, height } = SPECIES[name];
      if (list[model]!.custom) continue; // your own may be what it likes
      const root = files.get(name)!.getRoot();
      const triangles = (node: string) => root.listNodes().find((n) => n.getName() === node)?.getMesh()?.listPrimitives().reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);
      const [near, middle, far] = [triangles('lod0'), triangles('lod1'), triangles('lod2')];
      expect(near, `${name} close up`).toBeLessThanOrEqual(layer === 'trees' ? 1000 : layer === 'grass' ? 8 : 300);
      if (middle) expect(middle, `${name} at middle distance`).toBeLessThanOrEqual(layer === 'trees' ? 220 : layer === 'grass' ? 6 : 130);
      if (far) expect(far, `${name} far away`).toBeLessThanOrEqual(12);
      expect(root.listTextures().length, name).toBe(1);
      bytes += root.listTextures()[0]!.getImage()!.byteLength;
      // two plants next to one another reach over the road if the numbers in species.ts are too small
      let [wide, tall] = [0, 0];
      const at = [0, 0, 0];
      for (const p of root.listNodes().find((n) => n.getName() === 'lod0')!.getMesh()!.listPrimitives()) {
        const a = p.getAttribute('POSITION')!;
        for (let k = 0; k < a.getCount(); k++) {
          a.getElement(k, at);
          wide = Math.max(wide, Math.hypot(at[0]!, at[2]!));
          tall = Math.max(tall, at[1]!);
        }
      }
      expect(wide, `${name}: radius`).toBeLessThan(radius * 1.55);
      expect(tall, `${name}: height`).toBeLessThan(height * 1.45);
      expect(tall, `${name}: height`).toBeGreaterThan(height * 0.7);
    }
    expect(bytes / 1e6).toBeLessThan(2);
  });
});

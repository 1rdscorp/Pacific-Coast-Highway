import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FloatingOrigin } from '../../src/core/origin';
import { keep } from '../../src/world/plants/PlantMaterial';
import { firstToGo, type PlantGroup, type PlantSquare } from '../../src/world/plants/Planter';
import { PlantView } from '../../src/world/plants/PlantView';
import { LAYERS, NAMES, SPECIES, type LayerName, type SpeciesName } from '../../src/world/plants/species';

/** What the test wants to know about the plants that are handed to the graphics card. */
interface Inside {
  uniforms: { uStands: { value: number } };
  fields: Map<SpeciesName, { anchorX: number; anchorZ: number; levels: { count: number; place: Float32Array; meshes: THREE.Mesh[] }[] }>;
}

/** How far plants reach on High, metres. */
const REACH: Record<LayerName, number> = { scrub: 380, grass: 93, trees: 760 };
/** Plants of each species in one square: rare ones, and two that take a frame for themselves. */
const MANY: Partial<Record<SpeciesName, number>> = { grass: 90, coyoteBrush: 60 };
/** When the turn of plant `k` of so many comes to thin out, as the shader gets it. */
const turn = (layer: LayerName, k: number, count: number): number => Math.floor(((k + 0.5) / count) * firstToGo(layer) * 255) / 255;

/** Squares along a straight road, 400 m long and 60 m wide, with plants of every species in all of them. */
function land(layer: LayerName): PlantSquare[] {
  const { square } = LAYERS[layer];
  const out: PlantSquare[] = [];
  for (let x0 = -64; x0 < 64; x0 += square) for (let z0 = -256; z0 < 128; z0 += square) {
    const groups: PlantSquare['groups'] = {};
    for (const [n, name] of NAMES.entries()) {
      if (SPECIES[name].layer !== layer) continue;
      const count = MANY[name] ?? 6;
      const bytes = () => new Uint32Array(count);
      const g: PlantGroup = { count, place: new Float32Array(count * 4), look: bytes(), tint: bytes(), own: bytes(), skylineA: bytes(), skylineB: bytes() };
      for (let k = 0; k < count; k++) {
        g.place.set([((k * 0.618 + n * 0.21) % 1) * square, 0, ((k * 0.755 + n * 0.37) % 1) * square, 1], k * 4);
        g.tint[k] = (turn(layer, k, count) * 255) << 24;
      }
      groups[name] = g;
    }
    out.push({ x0, z0, size: square, low: 0, high: 1, groups });
  }
  return out;
}

describe('plants beside a moving car', () => {
  it('are always handed over for every level of detail that shows at their distance, at 60 and at 85 mph', () => {
    const squares = Object.fromEntries((Object.keys(LAYERS) as LayerName[]).map((l) => [l, land(l)])) as Record<LayerName, PlantSquare[]>;
    for (const mph of [60, 85]) {
      const view = new PlantView('plants', new FloatingOrigin(), (layer) => squares[layer], {
        reach: REACH, finest: 0, layer: 1, shared: false, shows: () => true, detail: (name) => SPECIES[name].detail, shadows: () => 0,
        shadowReach: 240, wind: false, softEdges: false, anisotropy: 1, smallPictures: false,
      });
      for (const name of NAMES) {
        const model = new THREE.Group();
        for (const l of [0, 1, 2]) {
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial());
          model.add(Object.assign(new THREE.Group().add(mesh), { name: `lod${l}` }));
        }
        view.add(name, model);
      }
      const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 4000); // looks towards -z, and drives there
      camera.position.set(0, 1.2, 0);
      const { fields } = view as unknown as Inside;
      let missing = 0;
      let looked = 0;
      for (let frame = 0; frame < 240; frame++) {
        camera.updateMatrixWorld(true);
        view.gather(camera, false);
        if (frame % 5 === 0) for (const name of ['coyoteBrush', 'grass', 'lupine', 'cypress'] as const) {
          const field = fields.get(name)!;
          field.levels.forEach((level, l) => {
            const [from, , , upTo] = shows(SPECIES[name].detail, l);
            const there = new Set<string>();
            for (let k = 0; k < level.count; k++) there.add(at(level.place[k * 4]! + field.anchorX, level.place[k * 4 + 2]! + field.anchorZ));
            for (const q of squares[SPECIES[name].layer]) {
              const g = q.groups[name]!;
              for (let k = 0; k < g.count; k++) {
                const [x, z] = [q.x0 + g.place[k * 4]!, q.z0 + g.place[k * 4 + 2]!];
                const ahead = camera.position.z - z;
                const distance = Math.hypot(x, z - camera.position.z, 1.2);
                if (ahead < Math.abs(x) || distance <= from! || distance >= upTo!) continue; // out of the picture, or not drawn on this level
                if (keep(distance, REACH[SPECIES[name].layer], LAYERS[SPECIES[name].layer]) <= turn(SPECIES[name].layer, k, g.count)) continue; // thinned out
                looked++;
                if (!there.has(at(x, z))) missing++;
              }
            }
          });
        }
        camera.position.z -= (mph * 0.44704) / 60;
      }
      expect(looked).toBeGreaterThan(10000);
      expect(missing, `${mph} mph`).toBe(0);
    }
  });
});

describe('changes from one level of detail to the next', () => {
  it('come to their end within a second when the camera stands, however much the cabin trembles, and go bit by bit again when it moves', () => {
    const origin = new FloatingOrigin();
    const view = new PlantView('plants', origin, () => [], {
      reach: REACH, finest: 0, layer: 1, shared: false, shows: () => true, detail: (name) => SPECIES[name].detail, shadows: () => 0, shadowReach: 240, wind: false, softEdges: false, anisotropy: 1, smallPictures: false,
    });
    const { uStands } = (view as unknown as Inside).uniforms;
    const camera = new THREE.PerspectiveCamera();
    const dt = 1 / 60;
    let time = 0;
    /** So many seconds at a speed in metres per second, in a cabin that trembles by a centimetre. */
    const go = (seconds: number, speed: number): number => {
      for (let k = 0; k < seconds * 60; k++) {
        time += dt;
        camera.position.z -= speed * dt;
        camera.position.y = 1.2 + 0.01 * Math.sin(time * 90);
        view.rest(camera, dt);
      }
      return uStands.value;
    };
    expect(go(2, 27)).toBe(0);
    expect(go(1, 0)).toBe(1);
    expect(go(20, 0)).toBe(1);
    const soon = go(0.1, 2);
    expect(soon).toBeGreaterThan(0.5); // not all at once
    expect(go(1, 2)).toBe(0);
    expect(go(1, 0)).toBe(1);
    view.rest(camera, 0); // the game is paused
    expect(uStands.value).toBe(1);
  });
});

const at = (x: number, z: number): string => `${x.toFixed(2)} ${z.toFixed(2)}`;

/** Where a level begins to show and where it is gone, metres: what the shader gets. */
function shows(detail: readonly [number, number], level: number): number[] {
  const [middle, far] = detail;
  const begins = [0, middle, far][level]! * 0.8;
  const ends = [middle, far, Infinity][level]!;
  return [begins, begins, ends, ends];
}

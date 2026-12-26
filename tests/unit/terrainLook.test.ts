import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeHeights, decodeMaterials, openPack, type PackFile, type TileBlock } from '../../src/map/decode';
import { bareBeside } from '../../src/map/roadEdge';
import { buildTileAttributes, gridLayout } from '../../src/map/tileMesh';
import { lattice, SCANS, LOOK, PATTERN_PERIOD } from '../../src/world/terrain/groundLook';
import { GROUND_RULES, GROUND_SHINE } from '../../src/world/terrain/groundRules';
import { LOW_GROUND } from '../../src/world/terrain/groundShaderLow';
import { LAND_TONE_GLSL, TONE } from '../../src/world/terrain/landTone';
import { Roadside } from '../../src/world/terrain/roadside';
import { scrub } from '../../src/world/terrain/scrubTexture';
import { makeGroundMaterial, makeTileUniforms, type SharedUniforms } from '../../src/world/terrain/TerrainMaterial';
import { halve, meetThinParent } from '../../src/world/terrain/tileShape';
import { loadRoad, manifest, readBuffer, SECTION_DIR } from './helpers';
import { functionsOf } from './runShader';

describe('ground look', () => {
  it('patterns repeat a whole number of times when the origin moves, and keep their size', () => {
    for (const s of Object.values(SCANS)) for (const [tile, turn] of [[s.tile, s.turn], [s.farTile, s.turn + 50]] as const) {
      const [a, b] = lattice(tile, turn);
      expect(Number.isInteger(a) && Number.isInteger(b)).toBe(true);
      const real = PATTERN_PERIOD / Math.hypot(a, b);
      expect(Math.abs(real / tile - 1), `tile ${tile} became ${real}`).toBeLessThan(0.03);
    }
    expect(LOOK.shore.wetSand).toBeLessThan(LOOK.shore.wetRock);
  });
});

describe('brightness of the land', () => {
  const { landTone } = functionsOf(LAND_TONE_GLSL);
  const brightness = ([r, g, b]: number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  /** What the shader makes of a grey of this brightness on the photo. */
  const tone = (photo: number) => brightness(landTone!([photo, photo, photo]) as number[]);

  it('is that of real scrub, straw, soil and rock, which the photo shows too bright', () => {
    // the middle one of all pixels of each kind on the aerial photo of Big Sur, and measured shares of light that such ground throws back
    for (const [name, photo, least, most] of [['scrub', 0.161, 0.04, 0.07], ['dry grass', 0.248, 0.09, 0.2], ['bare soil', 0.364, 0.14, 0.28], ['pale rock', 0.6, 0.2, 0.32]] as const) {
      expect(tone(photo), name).toBeGreaterThan(least);
      expect(tone(photo), name).toBeLessThan(most);
    }
    for (let v = 0.05; v < 1; v += 0.05) expect(tone(v + 0.05)).toBeGreaterThan(tone(v));
  });

  it('lifts the shadows of the photo, takes the blue out of them, and makes leaves less green', () => {
    expect(tone(0.01) / 0.01, 'deep shade').toBeGreaterThan(1.5);
    expect(tone(0.12) / 0.12, 'and no more than that').toBeLessThan(0.5);
    const seen = (...photo: number[]) => landTone!(photo) as number[];
    const [red, , blue] = seen(0.02, 0.022, 0.04);
    expect(blue).toBeLessThan(red!);
    /** How much greener than gray. */
    const green = (colour: number[]) => colour[1]! / brightness(colour) - 1;
    expect(green(seen(0.1, 0.16, 0.07)) / green([0.1, 0.16, 0.07]), 'leaves').toBeCloseTo(TONE.leaves, 2);
    expect(green(seen(0.16, 0.1, 0.07)) / green([0.16, 0.1, 0.07]), 'red soil').toBeCloseTo(1, 2);
  });

  it('bushes cover most of their pattern and leave gaps', () => {
    const { height, tone } = scrub();
    const bare = height.filter((h) => h === 0).length / height.length;
    expect(bare).toBeGreaterThan(0.1);
    expect(bare).toBeLessThan(0.5);
    expect(height.every((h) => h <= 1)).toBe(true);
    expect(new Set(tone).size).toBeGreaterThan(100); // each has a tone of its own
  });

  it('rock looked at from above repeats a whole number of times too', () => {
    // from above it uses the numbers of the side that runs from north to south, which must have no part across
    for (const { tile } of [SCANS.rock, SCANS.blocks, SCANS.crumble, LOOK.rockClose, LOOK.rockPatches]) expect(lattice(tile, 90)[0]).toBe(0);
  });
});

describe('ground between the eye and a low sun', () => {
  const { shineOf } = functionsOf(GROUND_RULES) as Record<string, (rock: number) => number>;
  /** Share of sunlight that level ground mirrors towards an eye that looks at it against the sun, 38 degrees high, and what it throws back in its own colour: three.js adds up light like this. */
  const against = (shine: number, colour: number, rough = 0.95) => {
    const [sun, eye] = [[Math.cos(0.66), Math.sin(0.66)], [-Math.cos(0.12), Math.sin(0.12)]] as const; // to the sun, and to the eye
    const half = [sun[0] + eye[0], sun[1] + eye[1]].map((v, _, h) => v / Math.hypot(...h)) as [number, number];
    const [towards, a2] = [eye[0] * half[0] + eye[1] * half[1], rough ** 4];
    const mirrors = 0.04 * shine + (shine - 0.04 * shine) * (1 - towards) ** 5;
    const facets = a2 / (Math.PI * (half[1] ** 2 * (a2 - 1) + 1) ** 2);
    const seen = 0.5 / (sun[1] * Math.sqrt(a2 + (1 - a2) * eye[1] ** 2) + eye[1] * Math.sqrt(a2 + (1 - a2) * sun[1] ** 2));
    return { sheen: facets * seen * mirrors, own: ((1 - mirrors) * colour) / Math.PI };
  };

  it('has the colour of its bushes, not the white sheen of a smooth surface', () => {
    const scrub = 0.06; // measured share of light that it throws back
    const [bushes, smooth] = [against(shineOf!(0), scrub), against(1, scrub)];
    expect(bushes.sheen / bushes.own).toBeLessThan(0.8);
    expect(smooth.sheen / smooth.own, 'as it would be').toBeGreaterThan(2);
    expect(shineOf!(1), 'rock').toBeGreaterThan(shineOf!(0));
  });

  it('is told so in every setting', () => {
    const shared = { uShadowReach: { value: 160 } } as SharedUniforms;
    for (const kind of ['photo', 'full'] as const) {
      const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
      const shader = { uniforms: {}, vertexShader, fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
      makeGroundMaterial(kind, shared, makeTileUniforms()).onBeforeCompile(shader, null!);
      const text = shader.fragmentShader;
      expect(text).toContain(`#include <lights_physical_fragment>\n${GROUND_SHINE}`);
      const paints = text.slice(text.indexOf('void shadeGround()'));
      expect(paints.match(/groundColor = [^;]*land/g)?.length ?? 0).toBeGreaterThan(0);
      expect(paints, 'every way through it says how much the ground shines').toMatch(/groundShine = shineOf/);
    }
  });
});

describe('the pattern of rock on Low', () => {
  /** Slabs and cracks as they look along each axis of the map: another pattern for each, brightness 0 to 1. */
  const along = (axis: number, [x, y, z]: number[]) => 0.5 + 0.42 * Math.sin([1.9 * z! + 1.3 * y!, 2.3 * x! - 1.1 * z!, 1.7 * x! - 1.5 * y! + 2][axis]!);
  const text = LOW_GROUND.replace('vec4 grainAlong(', 'vec4 fromPicture(');
  /** At a place on a wall that faces this way on the whole, where the triangle itself faces `own`. */
  const look = (at: number[], up: number[], own: number[]) => {
    const [ax, ay] = [[own[1]!, -own[0]!, 0], [0, own[2]!, -own[1]!]]; // two ways along the triangle
    const { rockGrain } = functionsOf(text, { vGroundAt: at, grainAlong: (axis, p) => Array<number>(4).fill(along(axis as number, p as number[])) });
    return (rockGrain!(up, ax, ay) as number[])[0]!;
  };
  const unit = (v: number[]) => v.map((k) => k / Math.hypot(...v));

  it('changes from one direction to another without a line, also where the triangles of a wall face now a little more to the one side and now to the other', () => {
    const step = 0.02;
    let [most, own] = [0, 0];
    const used = new Set<number>();
    let before = NaN;
    for (let t = 0; t < 24; t += step) {
      const at = [t * Math.SQRT1_2, 3, -t * Math.SQRT1_2]; // along a wall that faces south-east
      const lean = Math.floor(t / 1.5) % 2 ? 0.12 : -0.12; // each triangle is 1.5 m wide
      const now = look(at, unit([1, 0.3, 1]), unit([1 + lean, 0.3, 1 - lean]));
      if (t > 0) most = Math.max(most, Math.abs(now - before));
      before = now;
      own = Math.max(own, ...[0, 2].map((axis) => Math.abs(along(axis, at) - along(axis, at.map((v, k) => v - [step * Math.SQRT1_2, 0, -step * Math.SQRT1_2][k]!)))));
      for (const axis of [0, 2]) if (Math.abs(now - along(axis, at)) < 1e-6) used.add(axis);
    }
    expect([...used].sort(), 'both directions show').toEqual([0, 2]);
    expect(most, 'from one inch to the next').toBeLessThan(0.16); // at the edge of a triangle it would jump by up to 0.8
    expect(own).toBeLessThan(0.03);
  });

  it('is looked at along the axis that a wall or a ledge plainly faces', () => {
    const at = [3.3, 5.1, -7.7];
    for (const [axis, up] of [[0, [1, 0.2, 0.15]], [1, [0.2, 1, 0.1]], [2, [-0.2, 0.3, -1]]] as const) expect(look(at, unit([...up]), unit([...up]))).toBeCloseTo(along(axis, at), 6);
    // a triangle that faces another way than the slope around it: along the axis of the slope its picture would be smeared
    expect(look(at, unit([1, 0.2, 0.7]), unit([0.1, 0.2, 1]))).toBeCloseTo(along(2, at), 6);
  });
});

describe('roadside gravel', () => {
  it('covers the ground at the road\'s edge where it is bare, leaves it to the plants elsewhere, fades out, and skips bridges', async () => {
    const road = await loadRoad();
    const side = new Roadside(road);
    const marks = new Map<string, Uint8Array | null>();
    let [checked, grown] = [0, 0];
    const at = (x: number, z: number, gap: number) => {
      const size = 128 * gap, i = Math.floor(x / size), j = Math.floor(z / size), k = gap + '/' + i + '/' + j;
      if (!marks.has(k)) marks.set(k, side.mark({ x0: i * size, z0: j * size, size }, 128));
      const m = marks.get(k);
      return m ? m[Math.round((z - j * size) / gap) * 129 + Math.round((x - i * size) / gap)]! : 0;
    };
    for (let s = 40; s < road.length - 40; s += 7.3) {
      const nearBridge = [-24, -12, 0, 12, 24].some((q) => road.isBridge(s + q));
      for (const sign of [-1, 1]) for (const gap of [1, 2]) {
        const edge = road.edge(s, sign);
        const p = road.offset(s, sign * (edge + road.verge - 0.8));
        const far = road.offset(s, sign * (edge + road.verge + LOOK.roadside.solid + LOOK.roadside.fadesOver + 6));
        const w = at(p.x, p.z, gap);
        const q = road.locate(far.x, far.z, 60)!;
        const clear = Math.abs(q.d) - road.edge(q.s, q.d) > road.verge + LOOK.roadside.solid + LOOK.roadside.fadesOver + 2 * gap;
        const bare = [-4, 0, 4].map((on) => bareBeside(road, s + on, sign));
        if (!nearBridge && Math.min(...bare) > 0.95) { expect(w, `s ${s} side ${sign} gap ${gap}`).toBeGreaterThan(150); checked++; }
        if (!nearBridge && Math.max(...bare) < 0.05) {
          const rim = road.offset(s, sign * (edge + road.verge + 0.4)); // where the land begins to show
          expect(at(rim.x, rim.z, gap), `s ${s} side ${sign} gap ${gap}`).toBeLessThan(135);
          grown++;
        }
        if (clear) expect(at(far.x, far.z, gap)).toBe(0);
      }
      if (road.isBridge(s) && road.isBridge(s + 30) && road.isBridge(s - 30)) { const p = road.offset(s, road.edge(s, 1) + 1); expect(at(p.x, p.z, 1), 'bridge at ' + s).toBe(0); }
    }
    expect(checked).toBeGreaterThan(2000);
    expect(grown).toBeGreaterThan(4000);
  });
});

describe('Low quality shapes', () => {
  it('are thinned out, except the finest, and blend onto exactly what the parent draws', async () => {
    const m = manifest();
    const p: PackFile = openPack(readBuffer(resolve(SECTION_DIR, m.terrain.packs.find((q) => q.ring === 'near')!.file)));
    const make = async (t: TileBlock) => ({ t, h: await decodeHeights(p, t, 128), a: buildTileAttributes(128, 1 << t.l, await decodeHeights(p, t, 128), await decodeMaterials(p, t, 128), t.base, t.step, null) });
    const S = 131;
    let worst = 0;
    for (const t of p.tiles.filter((q) => q.l <= 1)) {
      const ut = p.tiles.find((q) => q.l === t.l + 1 && q.i === t.i >> 1 && q.j === t.j >> 1)!;
      const [own, up] = [await make(t), await make(ut)];
      const [south, east] = [t.j & 1, t.i & 1];
      // the finest level keeps all its vertices; the others are thinned out
      const step = t.l === 0 ? 1 : 2;
      const shape = (t.l === 0 ? meetThinParent : halve)(own.a, up.a, 128, !!south, !!east);
      const g = gridLayout(128 / step);
      for (let v = 0; v < g.vertexCount; v++) {
        const [r, c] = [g.row[v]! * step, g.col[v]! * step];
        expect(Math.abs(shape.base + shape.height[v * 2]! * shape.unit - own.h[(r + 1) * S + c + 1]!)).toBeLessThanOrEqual(shape.unit * 0.51);
        // the parent's drawn surface at the same spot: its grid thinned to every other height, split NE-SW
        const [pr, pc] = [south * 64 + r / 2, east * 64 + c / 2];
        const [R, C] = [Math.min(Math.floor(pr / 2), 63), Math.min(Math.floor(pc / 2), 63)];
        const [fu, fv, o] = [pc / 2 - C, pr / 2 - R, (R * 2 + 1) * S + C * 2 + 1];
        const nw = up.h[o]!, ne = up.h[o + 2]!, sw = up.h[o + 2 * S]!, se = up.h[o + 2 * S + 2]!;
        const drawn = fu + fv <= 1 ? nw + (ne - nw) * fu + (sw - nw) * fv : se + (sw - se) * (1 - fu) + (ne - se) * (1 - fv);
        worst = Math.max(worst, Math.abs(shape.base + shape.height[v * 2 + 1]! * shape.unit - drawn));
      }
    }
    expect(worst).toBeLessThan(0.05);
  });
});

/** Draws the water of the small creeks: each is a strip along its line, level from bank to bank, that the ground cuts off where it is dry. So the shore is exactly where water and ground meet. */
import * as THREE from 'three';
import { lerp } from '../../core/math';
import { AROUND } from '../../map/openness';
import type { Creek } from '../../map/trail/Creeks';
import type { Stretch } from '../../map/trail/obstacles';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByBox } from '../inView';
import type { Rock } from '../rocks/scatter';
import { makeNoise } from '../terrain/noise';
import { creekRocks } from './creekRocks';
import { CREEK_CLOCK, CREEK_COLOUR, CREEK_HEAD, CREEK_MIRROR, CREEK_NORMAL, CREEK_OUT, CREEK_VERTEX, CREEK_VERTEX_HEAD } from './creekShader';
import { creekStrip } from './creekStrip';
import { trailRocks } from './trailRocks';

/** They are made and drawn this close to the camera, metres from the nearest of their water, and closer than the second number one that is missing counts as a hole in the picture. */
const SHOWN = 400, NEAR = 60;
/** What is near is looked for again after so many frames. */
const REST = 20;
/** What they mirror is asked of the land that knows a place every four metres: banks and the trench under a trail are no skyline. */
const SKYLINE = 2;
/** The stones along so many of its points are looked up at a time. */
const MANY = 8;
/** Time for making them, milliseconds per frame: while driving, and after a jump. */
const WORK = { driving: 1, hurry: 6 };
/** They come after the shade of vehicles on the ground, and before all glass. */
const ORDER = -0.9;

interface Water { creek: Creek; away: number; mesh: THREE.Mesh | null }

export class Creeks implements WorldPart {
  /** One that is close by is not there yet. */
  missing = false;
  private readonly waters: Water[];
  private work: Generator<void> | null = null;
  private readonly time = { value: 0 };
  private readonly ripples = makeNoise();
  private readonly material: THREE.MeshStandardMaterial;
  /** Nobody ever sees this one. It wears the material from the start, so that the shader is made together with all others, and not in the middle of a drive when the first creek comes near. */
  private readonly blank: THREE.Mesh;
  private rest = 0;

  constructor(private readonly ctx: WorldContext) {
    this.waters = ctx.section.creeks.map((creek) => ({ creek, away: Infinity, mesh: null }));
    this.material = this.makeMaterial();
    const nothing = () => new THREE.Float32BufferAttribute([], 3);
    this.blank = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', nothing()).setAttribute('normal', nothing()), this.material);
    this.blank.name = 'no creek';
    this.blank.visible = false;
    if (this.waters.length) ctx.root.add(this.blank);
  }

  /** Blended so that what shines on the water is not weakened where it is clear. */
  private makeMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0, transparent: true, depthWrite: false });
    Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    m.name = 'creek';
    m.customProgramCacheKey = () => 'creek';
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.ctx.atmosphere.map.uniforms, { uRipples: { value: this.ripples }, uTime: this.time });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${CREEK_VERTEX_HEAD}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${CREEK_VERTEX}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${CREEK_HEAD}`)
        .replace('#include <map_fragment>', CREEK_COLOUR)
        .replace('#include <normal_fragment_maps>', CREEK_NORMAL)
        .replace('#include <lights_fragment_maps>', CREEK_MIRROR)
        .replace('#include <opaque_fragment>', CREEK_OUT);
    };
    return m;
  }

  update(view: ViewInfo): void {
    this.time.value = view.time % CREEK_CLOCK;
    if (this.work) {
      const until = performance.now() + (this.missing ? WORK.hurry : WORK.driving);
      while (this.work && performance.now() < until) if (this.work.next().done) this.work = null;
    }
    if (--this.rest > 0) return;
    this.rest = this.work ? 1 : REST;
    this.missing = false;
    for (const water of this.waters) {
      water.away = water.creek.beside(view.x, view.z, SHOWN);
      const near = water.away < SHOWN;
      if (water.mesh) water.mesh.visible = near;
      if (!near || water.mesh || !this.ready(water.creek)) continue;
      this.missing ||= water.away < NEAR;
      this.work ??= this.make(water);
    }
  }

  /** The finest land along it has arrived. */
  private ready({ points }: Creek): boolean {
    const { section } = this.ctx;
    const { cells } = section.manifest.terrain;
    return points.every(([x, z]) => !!section.tile(0, Math.floor(x / cells), Math.floor(z / cells)));
  }

  private *make(water: Water): Generator<void> {
    const { creek } = water;
    const { ctx: { ground, root, section } } = this;
    const mid = creek.points[creek.points.length >> 1]!;
    const origin = { x: Math.round(mid[0]), z: Math.round(mid[1]) };
    const land = { height: (x: number, z: number) => ground.height(x, z), skyline: (x: number, z: number) => this.skyline(x, z) };
    const stones = this.stonesIn(creek);
    for (let from = 0; from < creek.points.length; from += MANY) {
      stones.push(...creekRocks({ creek, from, to: Math.min(from + MANY, creek.points.length) }, (x, z) => ground.terrain(x, z), section.byways));
      yield;
    }
    const geometry = yield* creekStrip(creek, origin, land, stones);
    const mesh = (water.mesh = new THREE.Mesh(geometry, this.material));
    cullByBox(mesh, geometry.boundingBox!);
    mesh.position.set(origin.x, 0, origin.z);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.name = 'creek';
    mesh.renderOrder = ORDER;
    root.add(mesh);
  }

  private skyline(x: number, z: number): number[] | null {
    const { section } = this.ctx;
    const { cells } = section.manifest.terrain;
    const tile = section.finestTile(x, z, SKYLINE);
    if (!tile) return null;
    const u = (x - tile.x0) / tile.spacing, v = (z - tile.z0) / tile.spacing;
    const i = Math.min(Math.floor(u), cells - 1), j = Math.min(Math.floor(v), cells - 1);
    const { skyline } = tile.attributes;
    const at = (k: number, di: number, dj: number): number => skyline[((j + dj) * (cells + 1) + i + di) * AROUND + k]!;
    return Array.from({ length: AROUND }, (_, k) => lerp(lerp(at(k, 0, 0), at(k, 1, 0), u - i), lerp(at(k, 0, 1), at(k, 1, 1), u - i), v - j));
  }

  /** The rocks of the fords that it runs through, round which it foams. */
  private stonesIn(creek: Creek): Rock[] {
    const { byways, trails } = this.ctx.section;
    return byways.flatMap(({ id, net }) => {
      const fords = (net && trails[id]?.obstacles.filter((o): o is Stretch => o.kind === 'ford')) ?? [];
      return fords.filter(({ from, to }) => { const { x, z } = net!.path.at((from + to) / 2); return creek.beside(x, z) < 0; }).flatMap((o) => trailRocks(net!, o, null, 0));
    });
  }

  dispose(): void {
    for (const mesh of [this.blank, ...this.waters.map((water) => water.mesh)]) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
    }
    this.material.dispose();
    this.ripples.dispose();
  }
}

/** Draws the water of the small creeks: each is a strip along its line, level from bank to bank, that the ground cuts off where it is dry. So the shore is exactly where water and ground meet. */
import * as THREE from 'three';
import { shadersFor } from '../../render/stages';
import type { Creek } from '../../map/trail/Creeks';
import type { Stretch } from '../../map/trail/obstacles';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByBox } from '../inView';
import type { Rock } from '../rocks/scatter';
import { makeNoise } from '../terrain/noise';
import { CREEK_CLOCK, CREEK_COLOUR, CREEK_HEAD, CREEK_MIRROR, CREEK_NORMAL, CREEK_OUT, CREEK_VERTEX, CREEK_VERTEX_HEAD } from './creekShader';
import { creekStrip } from './creekStrip';
import { trailRocks } from './trailRocks';

/** They are made and drawn this close to the camera, metres from the nearest of their water, and closer than the second number one that is missing counts as a hole in the picture. */
const SHOWN = 400, NEAR = 60;
/** What is near is looked for again after so many frames. */
const REST = 20;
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
  /** Its shaders are asked for when the first creek comes near: one that is not on the way costs nothing. */
  private shaders: 'unasked' | 'asked' | 'there' | 'failed' = 'unasked';
  private rest = 0;
  private closed = false;

  constructor(private readonly ctx: WorldContext) {
    this.waters = ctx.section.creeks.map((creek) => ({ creek, away: Infinity, mesh: null }));
    this.material = this.makeMaterial();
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
      if (water.mesh) water.mesh.visible = near && this.shaders === 'there';
      if (!near || water.mesh?.visible || !this.ready(water.creek)) continue;
      this.missing ||= water.away < NEAR && this.shaders !== 'failed';
      if (!water.mesh) this.work ??= this.make(water);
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
    const { ctx: { ground, root } } = this;
    const mid = creek.points[creek.points.length >> 1]!;
    const origin = { x: Math.round(mid[0]), z: Math.round(mid[1]) };
    const geometry = yield* creekStrip(creek, origin, (x, z) => ground.height(x, z), this.stonesIn(creek));
    const mesh = (water.mesh = new THREE.Mesh(geometry, this.material));
    cullByBox(mesh, geometry.boundingBox!);
    mesh.position.set(origin.x, 0, origin.z);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.name = 'creek';
    mesh.renderOrder = ORDER;
    mesh.visible = false;
    root.add(mesh);
    if (this.shaders !== 'unasked') return;
    this.shaders = 'asked';
    shadersFor(mesh, this.ctx).then(() => { if (!this.closed) this.shaders = 'there'; }, (e: unknown) => {
      this.shaders = 'failed'; // nobody waits for them any more
      console.warn('Creeks stay dry:', e);
    });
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
    this.closed = true;
    for (const { mesh } of this.waters) {
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
    }
    this.material.dispose();
    this.ripples.dispose();
  }
}

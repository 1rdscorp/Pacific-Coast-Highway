/** The Pacific: puts together the wave tiles, the map of the coast, foam that stays, the net of triangles and the water shader. */
import * as THREE from 'three';
import type { LandView } from '../../render/LandView';
import { hazeUniforms } from '../atmosphere/haze';
import { shadeUniforms } from '../atmosphere/ShadeMap';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { CoastMap } from './CoastMap';
import { FoamMemory } from './FoamMemory';
import { foamPattern } from './foamTexture';
import type { PaintedOnce } from './Painter';
import { FULL_TILES, SIMPLE_TILES } from './seaSettings';
import { SeaNet } from './SeaNet';
import { Spray } from './Spray';
import { CRESTS, crestsBy } from './swellClock';
import { seaFragmentShader } from './water.glsl';
import { seaVertexShader } from './waves.glsl';
import { WaveTiles } from './WaveTiles';

/** Before all other see-through things, so glass and spray are painted over the sea and not under it. */
const FIRST_OF_CLEAR = -1000;
/** After the land, before the sky. */
const LAST_OF_SOLID = 900;

/** Until the scan of foam has arrived. */
const NO_FOAM = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
NO_FOAM.needsUpdate = true;

export class Ocean implements WorldPart {
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly net: SeaNet;
  private readonly waves: WaveTiles;
  private readonly coast: CoastMap;
  /** Null on Low, where foam goes by the clock alone. */
  private readonly memory: FoamMemory | null;
  private readonly spray: Spray;
  private readonly blotches: PaintedOnce;
  private readonly simple: boolean;
  /** Crests per metre to the east and to the south, how many have come by at the origin, height of the sea compared with an ordinary day. */
  private readonly swell = { value: new THREE.Vector4(...CRESTS, 0, 1) };
  /** Seconds since the scenery was built. */
  private time = 0;
  private readonly patterns = { value: null as THREE.Texture | null };
  private readonly foamScan = { value: NO_FOAM as THREE.Texture };
  private readonly landKnown = { value: 0 };
  private readonly unshift: () => void;
  private jumps = -1;
  private view: ViewInfo | null = null;

  constructor(private readonly ctx: WorldContext) {
    const { atmosphere, graphics, origin } = ctx;
    this.simple = graphics.ocean === 'simple';
    const tiles = this.simple ? SIMPLE_TILES : FULL_TILES;
    this.waves = new WaveTiles(tiles, graphics.anisotropy);
    this.blotches = foamPattern(graphics.anisotropy);
    this.coast = new CoastMap(ctx.section, this.simple, origin);
    this.net = new SeaNet(...graphics.seaNet);
    const surf = { ...this.coast.uniforms, patterns: this.patterns, swell: this.swell };
    ctx.textures.load('foam.webp').then((scan) => (this.foamScan.value = scan)).catch((e: unknown) => console.warn('The picture of foam is missing:', e));
    this.spray = new Spray(ctx, graphics.seaSpray, { ...surf, foamScan: this.foamScan }, () => this.coast.sprayPlaces);
    const waves = { ...surf, ...this.waves.uniforms, wind: this.spray.wind };
    this.memory = graphics.foam && new FoamMemory(graphics.foam, waves, origin);
    const material = new THREE.ShaderMaterial({
      name: 'Sea', fog: false, blending: THREE.NoBlending,
      transparent: !this.simple, // only decides when it is painted: after everything solid
      defines: { TILES: tiles.length, ...(this.simple ? { SEA_SIMPLE: '' } : {}) },
      uniforms: {
        ...hazeUniforms, ...shadeUniforms, ...atmosphere.dome.uniforms, ...waves, ...this.net.uniforms,
        foamMemory: { value: null }, foamSpan: { value: new THREE.Vector4(0, 0, 1, 0) }, ...this.memory?.uniforms, foamScan: this.foamScan,
        sunlight: { value: atmosphere.sunlight }, skylight: { value: atmosphere.skylight }, landKnown: this.landKnown,
      },
      vertexShader: seaVertexShader(tiles),
      fragmentShader: seaFragmentShader(tiles, this.simple),
    });
    this.mesh = new THREE.Mesh(this.net.geometry, material);
    this.mesh.name = 'ocean';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = this.simple ? LAST_OF_SOLID : FIRST_OF_CLEAR;
    this.mesh.onBeforeRender = (_gl, _scene, camera) => this.net.fit(camera as THREE.PerspectiveCamera);
    ctx.scene.add(this.mesh);
    this.anchor();
    this.unshift = origin.events.on('shift', () => this.anchor());
  }

  /** False while the maps of the coast are still being unpacked. */
  get ready(): boolean {
    return this.coast.ready;
  }

  /** Lets the water show the land under it. Without this it guesses the depth from the distance to the shore. */
  lookAtLand(land: LandView): void {
    if (this.simple) return;
    Object.assign(this.mesh.material.uniforms, land.uniforms);
    this.mesh.onBeforeRender = (gl, _scene, camera) => {
      this.landKnown.value = land.capture(gl, camera) ? 1 : 0;
      this.net.fit(camera as THREE.PerspectiveCamera);
    };
  }

  /** The origin of local coordinates moved: slide all patterns back to where they were on the map. */
  private anchor(): void {
    this.waves.anchor(this.ctx.origin);
    this.coast.anchor(this.ctx.origin);
  }

  /** Sets the swell to so many seconds before now. */
  private readonly tick = (before: number): void => {
    this.swell.value.z = crestsBy(this.time - before, this.ctx.origin.x, this.ctx.origin.z);
  };

  update(view: ViewInfo): void {
    this.time = view.time;
    this.view = view;
    this.swell.value.w = this.ctx.conditions.now.sea;
    this.spray.update(view);
    view.camera.updateMatrixWorld();
    // whoever looks up at the sky can still have the sea in the truck's mirrors
    this.mesh.visible = this.net.sees(view.camera) || !!view.behind;
  }

  /** Repaints the waves for this moment. The renderer calls this once per frame, before anything else is drawn. */
  prepare(gl: THREE.WebGLRenderer): void {
    this.patterns.value = this.blotches.texture(gl);
    this.tick(0);
    if (!this.mesh.visible || !this.view) return;
    this.waves.paint(gl, this.time);
    const { jumps } = this.ctx.conditions;
    if (jumps !== this.jumps) this.memory?.forget();
    this.jumps = jumps;
    if (this.coast.ready) this.memory?.step(gl, this.view.camera, this.time, this.tick);
  }

  dispose(): void {
    this.unshift();
    this.ctx.scene.remove(this.mesh);
    this.mesh.material.dispose();
    this.net.dispose();
    this.waves.dispose();
    this.coast.dispose();
    this.memory?.dispose();
    this.spray.dispose();
    this.blotches.dispose();
  }
}

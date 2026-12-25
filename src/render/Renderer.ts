/**
 * Owns the WebGL renderer and the order in which a frame is painted.
 *
 * Everything is painted in high dynamic range (real light amounts, not screen colours) with a floating-point,
 * reversed depth buffer, so a dashboard at 0.3 m and a mountain at 30 km can share one picture without
 * flicker: solid things first, then the sky in the gaps, then the sea, which looks at the land behind it, then
 * glass and other see-through things. After that come the pictures in the mirrors whose turn it is, or before it, if somebody
 * would see an old one otherwise. FinalPass turns the result into screen colours.
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../config/graphics';
import type { Vehicle } from '../vehicles/Vehicle';
import type { World } from '../world/World';
import { CabinSun } from './CabinSun';
import { FinalPass } from './FinalPass';
import { LandView } from './LandView';
import { Mirrors } from './Mirrors';
import { VehicleSky } from './VehicleSky';

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  /** True when the precise reversed depth buffer is in use (nearly every desktop browser). */
  readonly preciseDepth: boolean;
  /** Without precise depth the camera must not look at things closer than this. */
  readonly nearPlane: number;
  /** Brightness of the picture, 1 = normal for a sunny day. */
  exposure = 1;
  /** Share of the full width and height that is drawn; see FramePacer. */
  share = 1;
  /** What the mirrors of the vehicle show. */
  readonly mirrors: Mirrors;
  private readonly cabinSun = new CabinSun();
  private readonly vehicleSky = new VehicleSky();
  private target: THREE.WebGLRenderTarget | null = null;
  private world: World | null = null;
  private newWorld = false;
  private readonly land = new LandView();
  private readonly finalPass = new FinalPass();
  private width = 1;
  private height = 1;

  constructor(readonly canvas: HTMLCanvasElement, private preset: GraphicsPreset) {
    const context = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!context) throw new Error('This game needs WebGL 2. Please update your browser or graphics driver.');
    const float = !!context.getExtension('EXT_color_buffer_float');
    if (!float && !context.getExtension('EXT_color_buffer_half_float')) throw new Error('The graphics chip lacks a WebGL feature this game needs (EXT_color_buffer_float).');
    this.preciseDepth = float && !!context.getExtension('EXT_clip_control');
    this.nearPlane = this.preciseDepth ? 0.1 : 0.4;
    this.gl = new THREE.WebGLRenderer({ canvas, context, antialias: false, reversedDepthBuffer: this.preciseDepth });
    this.gl.toneMapping = THREE.NoToneMapping; // FinalPass does it
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.info.autoReset = false;
    this.mirrors = new Mirrors(preset);
    this.setPreset(preset);
  }

  /** Call whenever the world has been (re)built. The sea gets to see the land, and shaders are prepared on the next frame. */
  attach(world: World): void {
    this.world = world;
    this.newWorld = true;
    world.ocean.lookAtLand(this.land);
  }

  /** The player has got this vehicle. */
  carry(vehicle: Vehicle): void {
    this.mirrors.carry(vehicle);
    this.cabinSun.carry(vehicle);
    this.vehicleSky.carry(vehicle);
  }

  setPreset(preset: GraphicsPreset): void {
    this.preset = preset;
    this.gl.shadowMap.enabled = !!preset.shadows;
    this.finalPass.smoothEdges = preset.msaa === 0;
    this.mirrors.setPreset(preset);
    this.cabinSun.forget();
    this.resize(true);
  }

  /** Matches the canvas to its element. Returns true if the size changed. */
  resize(force = false): boolean {
    const ratio = Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio) * this.preset.renderScale * this.share;
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * ratio));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * ratio));
    if (!force && w === this.width && h === this.height) return false;
    this.width = w;
    this.height = h;
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.land.dispose();
    this.target = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, samples: Math.min(this.preset.msaa, this.gl.capabilities.maxSamples), depthBuffer: true,
      depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType),
    });
    return true;
  }

  get aspect(): number {
    return this.width / this.height;
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const { gl, target, world } = this;
    gl.info.reset();
    if (world) {
      const { atmosphere } = world.ctx;
      atmosphere.prepare(gl);
      world.ocean.prepare(gl);
      this.vehicleSky.wear(atmosphere.sky);
      this.cabinSun.prepare(gl, camera, atmosphere.sunDirection, atmosphere.shadows?.distance);
      this.paintMirrors(scene, camera, world, 'before');
    }
    gl.setRenderTarget(target);
    if (this.newWorld) {
      // with the target bound, or everything would be compiled a second time for it
      gl.compile(scene, camera);
      this.newWorld = false;
    }
    gl.render(scene, camera);
    if (world) this.paintMirrors(scene, camera, world, 'after');
    gl.setRenderTarget(null);
    this.finalPass.draw(gl, target!, this.exposure);
    this.mirrors.show(gl, this.finalPass, this.exposure);
  }

  /** Before the main view of a frame, or after it. The shadows are borrowed from the main view that was painted last. */
  private paintMirrors(scene: THREE.Scene, camera: THREE.Camera, world: World, when: 'before' | 'after'): void {
    const { gl, mirrors } = this;
    const pictures = mirrors.wanted(when, camera);
    if (!pictures.length) return;
    if (when === 'before') scene.updateMatrixWorld(); // afterwards everything is in its place already
    gl.shadowMap.autoUpdate = scene.matrixWorldAutoUpdate = false;
    mirrors.paint(gl, scene, world.ctx.atmosphere.shadows, pictures);
    gl.shadowMap.autoUpdate = scene.matrixWorldAutoUpdate = true;
  }
}

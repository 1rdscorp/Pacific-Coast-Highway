/**
 * Owns the WebGL renderer and the order in which a frame is painted.
 *
 * Everything is painted in high dynamic range (real light amounts, not screen colours) with a floating-point,
 * reversed depth buffer, so a dashboard at 0.3 m and a mountain at 30 km can share one picture without
 * flicker: solid things first, then the sky in the gaps, then the sea, which looks at the land behind it, then
 * glass and other see-through things. After that come the pictures in the mirrors whose turn it is, or before it, if somebody
 * would see an old one otherwise. Glare adds the glow around what is very bright, FogGlow the light of lamps in the air, and FinalPass turns the result into screen colours.
 *
 * When there is a new world or another vehicle, the shaders of everything are asked for at once, and nothing is painted before they are ready: a graphics driver makes many at the same
 * time, but painting with one that is not ready would make the whole page wait for it, and for the next one after that. Models that arrive meanwhile are asked for as soon as they are in the scene.
 * Some browsers do not make shaders beside the page, and any question about one of them stops the page until all are done. There they are asked for one after the other, a few in every frame.
 */
import * as THREE from 'three';
import type { GraphicsPreset } from '../config/graphics';
import { trafficUniforms } from '../traffic/draw/trafficPage';
import { beadStrength } from '../vehicles/beads';
import { cabinUniforms } from '../vehicles/cabinLight';
import type { Vehicle } from '../vehicles/Vehicle';
import { overheadUniforms } from '../world/atmosphere/overhead';
import { lampUniforms } from '../world/light/lampShader';
import type { World } from '../world/World';
import { CabinSun } from './CabinSun';
import { drawByShader } from './drawOrder';
import { FinalPass } from './FinalPass';
import { FogGlow } from './FogGlow';
import { Glare } from './Glare';
import { GpuClock } from './GpuClock';
import { LandView } from './LandView';
import { Mirrors } from './Mirrors';
import { shadowShaders } from './shadowShaders';
import { SharedBlock } from './sharedNumbers';
import { SharedPictures } from './sharedPictures';
import { Newcomers, type Program, programsOf, shadersOf, sideBySide, stages, type Wanted } from './stages';
import { VehicleSky } from './VehicleSky';
import { WetGlass } from './WetGlass';

/** Milliseconds per frame for asking the driver about shaders that are ready, and for having them made by a browser that does it only while the page waits. */
const ASKING = { beside: 6, alone: 12 };
/** Nobody knows ahead how many there will be, so for the loading screen every step counts for so much of what is left. */
const STEP = 0.03;

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  /** True when the precise reversed depth buffer is in use (nearly every desktop browser). */
  readonly preciseDepth: boolean;
  /** Without precise depth the camera must not look at things closer than this. */
  readonly nearPlane: number;
  /** Share of the full width and height that is drawn, and whether there is time to do better than the setting; see FramePacer. */
  share = 1;
  spare = false;
  /** What the mirrors of the vehicle show. */
  readonly mirrors: Mirrors;
  /** The windows in the rain, as the driver sees them. */
  readonly wetGlass: WetGlass;
  /** How long the graphics card needs, where the browser tells. */
  readonly clock: GpuClock;
  /** The numbers that all shaders share. */
  readonly shared: SharedBlock;
  private readonly pictures: SharedPictures;
  private readonly cabinSun: CabinSun;
  private readonly vehicleSky = new VehicleSky();
  private target: THREE.WebGLRenderTarget | null = null;
  private world: World | null = null;
  /** There is a new world or another vehicle, which may have no shaders so far. */
  private fresh = false;
  /** Models are still on their way. Until all are there the renderer looks out for them in every frame. */
  private growing = false;
  private readonly newcomers = new Newcomers();
  /** Whether the page can go on without a picture until all shaders are ready. Tests want theirs at once. */
  patient = false;
  /** Shaders have been asked for, and nothing is painted until they are there. */
  waiting = false;
  /** How far that is since the world is there, 0 to 1, in a browser that makes one after the other. */
  made = 0;
  /** What is still to be asked for there: one shader with every step. */
  private steps: Iterator<unknown> | null = null;
  /** The shaders of which it is known what numbers they take. */
  private readonly asked = new WeakSet<Program>();
  /** How often the time or the weather had jumped when the last frame was painted. */
  private jumps = 0;
  private readonly land = new LandView();
  private readonly finalPass = new FinalPass();
  private readonly glare = new Glare(lampUniforms);
  private readonly fogGlow = new FogGlow(lampUniforms);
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
    this.clock = new GpuClock(context);
    this.shared = new SharedBlock(context);
    this.pictures = new SharedPictures(this.gl);
    drawByShader(this.gl);
    this.cabinSun = new CabinSun(this.preciseDepth);
    this.mirrors = new Mirrors(preset);
    this.wetGlass = new WetGlass(preset, this.land);
    this.setPreset(preset);
  }

  /** Call whenever the world has been (re)built. Sea and road get to see the land, and shaders are prepared on the next frame. */
  attach(world: World): void {
    this.world = world;
    this.startOver();
    this.growing = true;
    this.made = 0;
    world.ocean.lookAtLand(this.land);
    world.road.lookAtLand(this.land);
    this.vehicleSky.dress(world.cars.materials);
  }

  /** The player has got this vehicle. */
  carry(vehicle: Vehicle): void {
    this.startOver();
    this.mirrors.carry(vehicle);
    this.cabinSun.carry(vehicle);
    this.vehicleSky.carry(vehicle);
    this.wetGlass.carry(vehicle);
  }

  /** The graphics card has been lost, for example while the computer slept, and is back: it knows nothing of what was on it. */
  restart(): void {
    this.clock.restart();
    this.shared.restart();
  }

  setPreset(preset: GraphicsPreset): void {
    this.preset = preset;
    this.gl.shadowMap.enabled = !!preset.shadows;
    this.finalPass.smoothEdges = preset.msaa === 0;
    this.mirrors.setPreset(preset);
    this.cabinSun.forget();
    this.wetGlass.setPreset(preset);
    beadStrength.value = preset.glass.beads ? 1 : 0;
    this.glare.setPreset(preset);
    this.fogGlow.setPreset(preset);
    this.resize(true);
  }

  /** Matches the canvas to its element. Returns true if the size changed. */
  resize(force = false): boolean {
    const { renderScale, msaa } = this.spare ? this.preset.spare : this.preset;
    const ratio = Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio) * renderScale * this.share;
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * ratio));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * ratio));
    const samples = Math.min(msaa, this.gl.capabilities.maxSamples);
    if (!force && w === this.width && h === this.height && samples === this.target?.samples) return false;
    this.width = w;
    this.height = h;
    this.clock.forget();
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.land.dispose();
    this.glare.forget();
    this.fogGlow.forget();
    this.target = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, samples, depthBuffer: true,
      depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType),
    });
    return true;
  }

  get aspect(): number {
    return this.width / this.height;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const { gl, target, world, clock } = this;
    while ((world && this.askForNew(scene, camera, world)) || this.waiting) {
      if (!this.shadersReady()) return;
      this.waiting = false; // unless something else has arrived in the meantime
    }
    gl.info.reset();
    this.shared.send();
    this.pictures.put({ overhead: overheadUniforms.overhead.value[0], lampPattern: lampUniforms.lampPattern.value[0]!, trafficPage: trafficUniforms.trafficPage.value });
    clock.begin('sky');
    if (world) {
      const { atmosphere, conditions, lamps } = world.ctx;
      atmosphere.prepare(gl);
      clock.next('sea');
      world.ocean.prepare(gl);
      this.vehicleSky.wear(atmosphere.sky, atmosphere.skyBrightness);
      this.finalPass.eye = atmosphere.eye;
      this.finalPass.balance = atmosphere.balance;
      this.finalPass.lamplight = lamps.held;
      if (conditions.jumps !== this.jumps) this.mirrors.jump(); // their pictures show another time or another weather
      this.jumps = conditions.jumps;
      clock.next('cabin');
      this.cabinSun.prepare(gl, camera, atmosphere.sunDirection, atmosphere.shadows?.distance, atmosphere.shines);
      cabinUniforms.cabinDark.value = atmosphere.night;
      this.wetGlass.prepare(gl, camera, atmosphere.skylight);
      clock.next('mirrors');
      this.paintMirrors(scene, camera, world, 'before');
    }
    clock.next('world');
    gl.setRenderTarget(target);
    this.land.begin();
    gl.render(scene, camera);
    if (world) {
      clock.next('mirrors');
      this.paintMirrors(scene, camera, world, 'after');
      clock.next('glow');
      const { lamps, conditions, origin } = world.ctx;
      const { x, y, z } = camera.position;
      this.glare.paint(gl, target!, camera, lamps.seen, lamps.dark);
      this.fogGlow.paint(gl, target!, camera, lamps.seen, conditions.loss(y, { x: origin.toMapX(x), z: origin.toMapZ(z) }), lamps.dark);
    }
    clock.next('film');
    gl.setRenderTarget(null);
    this.finalPass.draw(gl, target!, this.glare, this.fogGlow);
    this.mirrors.show(gl, this.finalPass);
    clock.end();
  }

  /** The name of the graphics card, as the browser tells it. */
  get card(): string {
    const context = this.gl.getContext();
    const names = context.getExtension('WEBGL_debug_renderer_info');
    return String(context.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : context.RENDERER));
  }

  /** The browser makes shaders beside the page. Otherwise the page needs a loading screen for that. */
  get sideBySide(): boolean {
    return sideBySide(this.gl);
  }

  /**
   * Whether all shaders are there, and three.js knows what numbers each of them takes. It asks the driver for that when it paints with one for the first time, a millisecond or two each. All
   * together that would be another pause, so it does so here, a few in every frame.
   */
  private shadersReady(): boolean {
    const until = performance.now() + (this.sideBySide ? ASKING.beside : ASKING.alone);
    do {
      for (const program of programsOf(this.gl)) {
        if (this.asked.has(program)) continue;
        if (!program.isReady() || performance.now() > until) return false;
        program.getUniforms();
        this.asked.add(program);
      }
      if (!this.steps) return true;
      this.step();
    } while (performance.now() < until);
    return false;
  }

  /** Asks for the shaders of all that can be seen in the next frame. three.js knows which ones there are already. */
  private startOver(): void {
    this.fresh = true;
    this.steps = null;
    this.newcomers.forget();
  }

  /** Asks for the shaders of whatever has come into the scenes since the last time, and does not wait for them. True if there was anything, and nothing should be painted until they are there. */
  private askForNew(scene: THREE.Scene, camera: THREE.Camera, { built, ctx: { atmosphere } }: World): boolean {
    if (this.steps || !(this.fresh || this.growing)) return false;
    this.growing = !built;
    this.fresh = false;
    const [seen, ...others] = [scene, ...stages].map((stage) => this.newcomers.in(stage)) as [Wanted, ...Wanted[]];
    if (![seen, ...others].some(({ things }) => things.length)) return false;
    atmosphere.reserve(this.gl);
    this.vehicleSky.wear(atmosphere.sky, atmosphere.skyBrightness);
    this.steps = this.shaders(seen, others, camera);
    this.waiting = this.patient;
    if (this.sideBySide || !this.patient) while (this.steps) this.step();
    return this.patient;
  }

  /** One with every step. */
  private *shaders(seen: Wanted, others: Wanted[], camera: THREE.Camera): Generator<unknown> {
    const { gl } = this;
    yield* shadersOf(gl, [seen, ...others], camera);
    yield* shadowShaders(gl, seen, camera);
    gl.setRenderTarget(null); // this one paints on the page
    this.finalPass.makeShader(gl);
    yield;
  }

  /** Asks for the next one. */
  private step(): void {
    this.gl.setRenderTarget(this.target); // with the canvas bound they would all be made a second time later
    if (this.steps!.next().done) this.steps = null;
    this.gl.setRenderTarget(null);
    this.made += (1 - this.made) * STEP;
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

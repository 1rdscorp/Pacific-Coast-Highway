/** Ties the pieces together and runs the frame loop. */
import * as THREE from 'three';
import { ModelLibrary } from '../assets/ModelLibrary';
import { CameraRig } from '../cameras/CameraRig';
import { GRAPHICS, type QualityName } from '../config/graphics';
import { PHYSICS } from '../config/physics';
import { clamp, MPS_TO_MPH } from '../core/math';
import { FloatingOrigin } from '../core/origin';
import { TyreEffects } from '../effects/TyreEffects';
import { Input, type DriveInput } from '../input/Input';
import { Ground } from '../map/Ground';
import { loadCatalog, MapSection } from '../map/MapSection';
import type { Catalog, Landmark } from '../map/types';
import { Breakaway } from '../physics/Breakaway';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { StaticColliders } from '../physics/StaticColliders';
import { TreeColliders } from '../physics/TreeColliders';
import { FramePacer } from '../render/FramePacer';
import { Renderer } from '../render/Renderer';
import { Ui } from '../ui/Ui';
import { approach, course, METRES_PER_MILE } from '../ui/words';
import { Autopilot } from '../vehicles/Autopilot';
import { createSedan } from '../vehicles/Sedan';
import { SoftShadow } from '../vehicles/SoftShadow';
import type { Vehicle, VehicleCommand } from '../vehicles/Vehicle';
import { World } from '../world/World';

/** When the view moves further than this in one go, it has jumped to another place, metres. */
const JUMP_METRES = 150;
/** Closer to a landmark than this, you are there; further away, near it. Metres. */
const AT_PLACE = 350;
/** The road is closed this far before each end of the map, metres. */
const ROAD_ENDS = 45;
/** Below this height of its centre of mass a car in the sea is out of sight. */
const SUNK = -0.9;
/** Keys that go to the vehicle. */
const COMMANDS = new Set<string>(['shiftUp', 'shiftDown', 'gearbox', 'stability'] satisfies VehicleCommand[]);
/** Auto-drive gives up after standing still for this long, seconds. */
const STUCK_SECONDS = 4;

export class Game {
  readonly scene = new THREE.Scene();
  readonly origin = new FloatingOrigin();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: Renderer;
  readonly input: Input;
  readonly ui: Ui;
  section: MapSection | null = null;
  world: World | null = null;
  physics: PhysicsWorld | null = null;
  colliders: StaticColliders | null = null;
  private trees: TreeColliders | null = null;
  private breakaway: Breakaway | null = null;
  private effects: TyreEffects | null = null;
  vehicle: Vehicle | null = null;
  cameras: CameraRig | null = null;
  autopilot: Autopilot | null = null;
  private softShadows: SoftShadow[] = [];
  autodrive = false;
  /** 'menu' keeps a slow scenic camera going; 'arriving' waits for the ground under a new position. */
  state: 'loading' | 'menu' | 'arriving' | 'driving' = 'loading';
  private quality: QualityName;
  private catalog: Catalog | null = null;
  private readonly commands: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private spare = 0;
  private arrival = { s: 0, direction: 1 as 1 | -1 };
  /** The way the car was last properly driven along the road. A crash or a spin does not change it. */
  private course: 1 | -1 = 1;
  private stuckFor = 0;
  /** The graphics card is gone for the moment. */
  private lost = false;
  private showStats = false;
  private statsAt = 0;
  /** Script time per frame, milliseconds: the last one, and smoothed. */
  private scriptMs = 0;
  private frameMs = 16;
  private readonly pacer = new FramePacer();
  private hudAt = 0;
  private hint: string | null = null;

  constructor(canvas: HTMLCanvasElement, uiHost: HTMLElement, readonly assets: string, quality: QualityName) {
    this.quality = quality;
    this.renderer = new Renderer(canvas, GRAPHICS[quality]);
    this.camera = new THREE.PerspectiveCamera(60, this.renderer.aspect, this.renderer.nearPlane, GRAPHICS[quality].viewDistance);
    this.input = new Input(canvas);
    this.ui = new Ui(uiHost, {
      start: (o) => this.start(o.landmark, o.direction),
      resume: () => this.resume(),
      jump: (s, direction) => this.goTo(s, direction),
      setQuality: (q) => this.setQuality(q),
    }, quality);
    this.input.events.on('press', (a) => {
      if (this.state === 'loading') return;
      if (a === 'help') this.ui.toggleHelp();
      else if (a === 'map') this.ui.toggleMap();
      else if (a === 'stats') this.showStats = !this.showStats;
      else if (a === 'pause') this.pause();
      if (this.state !== 'driving' || this.ui.blocking) return;
      if ((a === 'camera' || a === 'fly') && this.cameras?.mode === 'fly') { // back to the car, which may be far away by now
        const p = this.vehicle!.object.position;
        this.cover(this.origin.toMapX(p.x), this.origin.toMapZ(p.z));
      }
      if (a === 'camera') this.cameras?.next();
      else if (a === 'fly' && this.cameras) this.cameras.mode = this.cameras.mode === 'fly' ? 'chase' : 'fly';
      else if (a === 'autodrive') this.setAutodrive(!this.autodrive);
      else if (a === 'reset') this.reset();
      else if (a === 'nextLandmark') this.hop(1);
      else if (a === 'previousLandmark') this.hop(-1);
      else if (COMMANDS.has(a) && this.cameras?.mode !== 'fly') {
        const say = this.autodrive && a !== 'stability' ? 'Auto-drive changes gears by itself' : this.vehicle!.command(a as VehicleCommand);
        if (say) this.ui.toast(say);
      }
    });
  }

  async load(id?: string): Promise<void> {
    this.catalog = await loadCatalog(`${this.assets}maps/`);
    const want = id ?? this.catalog.default;
    const entry = this.catalog.sections.find((s) => s.id === want);
    if (!entry) throw new Error(`Unknown map section "${want}"`);
    // On a slow connection the order matters. The car comes along with the map, then the land where the drive starts, and
    // only then the scenery.
    const models = this.library();
    models.get('sedan').catch(() => {}); // createSedan() below asks again and deals with a failure
    const [section, physics] = await Promise.all([
      MapSection.load(entry, `${this.assets}maps/`, (f, what) => this.ui.progress(f, what)),
      PhysicsWorld.create(this.origin),
    ]);
    this.section = section;
    this.physics = physics;
    const first = section.road.at(this.landmarks[0]!.start);
    section.update(first.x, first.z, GRAPHICS[this.quality].stream);
    this.ui.progress(0.7, 'Parking the car');
    const { scene, origin } = this;
    this.vehicle = await createSedan(physics, { scene, origin, ground: new Ground(section), models });
    this.autopilot = new Autopilot(section.road, this.vehicle.handling);
    this.buildWorld();
    this.goTo(this.landmarks[0]!.start, 1);
    this.state = 'menu';
    this.ui.progress(1, 'Ready');
    this.ui.ready(section, this.catalog);
  }

  /** The scenery gets a fresh library each time it is rebuilt, because it dresses the models to suit the picture quality. */
  private library(): ModelLibrary {
    return new ModelLibrary(`${this.assets}models/`, (message) => this.ui.toast(message));
  }

  private buildWorld(): void {
    const section = this.section!;
    this.world = new World(this.renderer.gl, this.scene, this.origin, section, GRAPHICS[this.quality], this.assets, this.library());
    this.renderer.attach(this.world);
    this.colliders = new StaticColliders(this.physics!, this.world.ctx);
    this.trees = new TreeColliders(this.physics!, (x, z, reach) => this.world!.trunks(x, z, reach));
    this.breakaway = new Breakaway(this.physics!, this.world);
    this.effects = new TyreEffects(this.world.ctx);
    for (const s of this.softShadows) s.dispose();
    this.softShadows = this.vehicle!.bodies.map((b) => new SoftShadow(this.scene, this.origin, this.world!.ctx.ground, b, GRAPHICS[this.quality].shadows ? 0.6 : 0.8));
    const mode = this.cameras?.mode;
    this.cameras = new CameraRig(this.camera, this.input, this.origin, this.world.ctx.ground);
    if (mode) this.cameras.mode = mode;
  }

  setQuality(q: QualityName): void {
    if (q === this.quality) return;
    this.quality = q;
    this.rebuild();
  }

  /** The graphics card has lost everything that was on it, for example while the computer slept. */
  graphicsLost(): void {
    this.lost = true;
    this.ui.cover();
  }

  /** The browser has the graphics card back. */
  graphicsRestored(): void {
    this.lost = false;
    this.rebuild();
  }

  /** Makes the scenery afresh for the chosen quality, then puts the car back in its lane at the same place. */
  private rebuild(): void {
    const preset = GRAPHICS[this.quality];
    const here = this.vehicle && this.state === 'driving' ? this.where() : null;
    this.camera.far = preset.viewDistance;
    this.camera.updateProjectionMatrix();
    this.pacer.reset();
    this.renderer.share = 1;
    this.renderer.setPreset(preset);
    if (!this.world) return;
    this.colliders?.dispose();
    this.trees?.dispose();
    this.breakaway?.dispose();
    this.effects?.dispose();
    this.world.dispose();
    this.buildWorld();
    if (here) this.goTo(here.s, here.direction);
  }

  get landmarks(): Landmark[] {
    return this.section!.features.landmarks;
  }

  /** `direction` is +1 along the route (south in Big Sur), -1 back. */
  start(landmark: string, direction: 1 | -1 = 1): void {
    const l = this.landmarks.find((q) => q.id === landmark) ?? this.landmarks[0]!;
    this.goTo(approach(l, direction), direction);
    this.ui.playing();
  }

  resume(): void {
    this.ui.playing();
  }

  pause(): void {
    if (this.state === 'driving' || this.state === 'arriving') this.ui.showMenu();
  }

  setAutodrive(on: boolean, message = on ? 'Auto-drive on. Steer or brake to take over.' : 'Auto-drive off'): void {
    this.autodrive = on;
    this.stuckFor = 0;
    if (this.autopilot) this.autopilot.direction = this.where().direction;
    if (on) this.vehicle?.command('automatic'); // it only knows how to work the pedals
    this.ui.toast(message);
  }

  /** Puts the car in its lane at `s`. It is held still until the ground there has loaded. */
  goTo(s: number, direction: 1 | -1): void {
    const road = this.section!.road;
    this.arrival = { s: clamp(s, 30, road.length - 30), direction };
    this.course = direction;
    this.stuckFor = 0;
    if (this.autopilot) this.autopilot.direction = direction;
    const { x, z } = road.at(this.arrival.s);
    this.cover(x, z);
    this.breakaway?.restore();
    this.effects?.jump();
    this.state = 'arriving';
    this.settle();
    this.cameras?.snap();
  }

  /** Call before the view goes to a place on the map. Fog hides the place until the land there has been built. */
  private cover(x: number, z: number): void {
    const { camera, origin } = this;
    const far = Math.hypot(origin.toMapX(camera.position.x) - x, origin.toMapZ(camera.position.z) - z) > JUMP_METRES;
    if (far || !this.world!.built) this.ui.cover();
  }

  private settle(): void {
    const { s, direction } = this.arrival;
    const road = this.section!.road;
    const p = road.offset(s, PHYSICS.autopilot.laneCenter * direction);
    const h = road.at(s).heading;
    this.origin.focus(p.x, p.z);
    this.vehicle!.place(p.x, p.y, p.z, direction > 0 ? h : h + Math.PI);
  }

  /** Back on the road, in the lane, at the nearest point, facing the way it was driven before things went wrong. */
  reset(): void {
    this.goTo(this.where().s, this.course);
  }

  /** To the next landmark ahead of the car, or back to the last one it passed, facing the same way as before. */
  private hop(step: 1 | -1): void {
    const { s, direction } = this.where();
    const list = direction > 0 ? this.landmarks : [...this.landmarks].reverse();
    const passed = (l: Landmark) => (s - approach(l, direction)) * direction; // metres
    let k = list.findIndex((l) => passed(l) < -40);
    if (k < 0) k = list.length;
    if (step < 0) k = Math.max(0, k - (k > 0 && passed(list[k - 1]!) < 200 ? 2 : 1));
    const l = list[k];
    if (!l) {
      this.ui.toast('No more landmarks ahead');
      return;
    }
    this.goTo(approach(l, direction), direction);
    this.ui.toast(l.name);
  }

  /** Where the car is on the route. */
  where(): { s: number; d: number; direction: 1 | -1; onRoad: boolean } {
    const v = this.vehicle!;
    const road = this.section!.road;
    const at = road.nearest(this.origin.toMapX(v.object.position.x), this.origin.toMapZ(v.object.position.z));
    const p = road.at(at.s);
    const fwd = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
    const beside = Math.abs(at.d) < road.edge(at.s, at.d) + 0.5;
    const level = beside && Math.abs(v.object.position.y - road.height(at.s, at.d)) < 3; // not in the canyon under a bridge
    return { s: at.s, d: at.d, direction: fwd.x * p.tx + fwd.z * p.tz >= 0 ? 1 : -1, onRoad: level };
  }

  /** Runs the simulation for `dt` seconds without drawing. Tests use this to drive the whole route quickly. */
  simulate(dt: number): void {
    const v = this.vehicle;
    const physics = this.physics;
    if (!v || !physics || !this.colliders) return;
    const x = this.origin.toMapX(v.object.position.x);
    const z = this.origin.toMapZ(v.object.position.z);
    const solid = this.colliders.update(x, z);
    this.trees?.update(x, z);
    if (this.state === 'arriving') {
      physics.step(); // new ground only counts after a step
      if (solid) {
        this.settle();
        this.state = 'driving';
      } else this.settle();
      this.spare = 0;
      v.afterStep();
      v.present(1, dt);
      return;
    }
    if (this.state !== 'driving') return;
    this.input.update();
    const c = this.commands;
    Object.assign(c, this.input.drive);
    if (this.autodrive && this.autopilot) {
      if (c.brake > 0.2 || Math.abs(c.steer) > 0.2 || c.handbrake) this.setAutodrive(false);
      else {
        const f = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
        this.autopilot.drive(x, z, Math.atan2(f.x, -f.z), v.speed, c);
      }
    }
    this.stuckFor = this.autodrive && Math.abs(v.speed) < 0.3 ? this.stuckFor + dt : 0;
    if (this.stuckFor > STUCK_SECONDS) this.setAutodrive(false, 'Auto-drive has stopped');
    this.spare = Math.min(this.spare + dt, PHYSICS.world.maxFrameSeconds);
    while (this.spare >= physics.dt) {
      this.spare -= physics.dt;
      v.tick(physics.dt, c);
      physics.step();
      v.afterStep();
      this.breakaway?.tick(v);
    }
    v.present(this.spare / physics.dt, dt);
    this.breakaway?.present(this.spare / physics.dt);
    // move the origin between frames, when nothing is halfway through a step
    if (this.origin.focus(this.origin.toMapX(v.object.position.x), this.origin.toMapZ(v.object.position.z))) v.present(this.spare / physics.dt, 0);
    const { x: px, y: py, z: pz } = v.object.position;
    if (!v.bodies[0]!.rigid.isEnabled() || !Number.isFinite(px + py + pz)) this.goTo(this.arrival.s, this.arrival.direction); // should never happen
    else if (py < SUNK) {
      this.ui.toast('Too deep. Back to the road.');
      this.reset();
    }
  }

  frame(dt: number): void {
    const t0 = performance.now();
    if (this.renderer.resize()) {
      this.camera.aspect = this.renderer.aspect;
      this.camera.updateProjectionMatrix();
    }
    this.input.driving = this.state === 'driving' && !this.ui.blocking;
    const running = !this.ui.blocking || this.state === 'arriving';
    if (running) this.simulate(dt);
    for (const s of this.softShadows) s.update();
    if (this.vehicle) this.effects?.update(this.vehicle, running ? dt : 0);
    this.cameras?.update(dt, this.vehicle);
    this.input.endFrame();
    if (!this.lost) {
      this.world?.update(this.camera, dt);
      this.renderer.render(this.scene, this.camera);
    }
    this.scriptMs = performance.now() - t0;
    this.frameMs += (this.scriptMs - this.frameMs) * 0.05;
    this.report(dt);
  }

  /** Only the live loop calls this, with the real milliseconds since the last frame: draws fewer pixels if that is too long. */
  pace(gap: number): void {
    if (this.state !== 'driving' || this.ui.blocking || gap > 500 || this.world!.settling) this.pacer.pause();
    else if (this.pacer.frame(gap, this.scriptMs)) this.renderer.share = this.pacer.scale;
  }

  private report(dt: number): void {
    this.hudAt -= dt;
    this.statsAt -= dt;
    if (this.vehicle && this.section && this.hudAt <= 0) {
      this.hudAt = 0.1;
      const road = this.section.road;
      const w = this.where();
      const v = this.vehicle;
      const list = this.landmarks;
      const ahead = w.direction > 0 ? list.find((l) => l.s > w.s + 30) : [...list].reverse().find((l) => l.s < w.s - 30);
      const nearest = list.reduce((a, b) => (Math.abs(b.s - w.s) < Math.abs(a.s - w.s) ? b : a));
      const still = Math.abs(v.speed) < 0.5;
      if (w.onRoad && v.speed > 4.5) this.course = w.direction;
      const ending = w.direction > 0 ? w.s > road.length - ROAD_ENDS : w.s < ROAD_ENDS;
      this.hint = v.upset || (!w.onRoad && still) ? 'Press R to get back on the road'
        : ending && still ? 'The road is closed here. Turn around, or press M to go somewhere else.' : null;
      this.ui.hud({
        limitMph: road.nearestValue('limit', w.s),
        place: Math.abs(nearest.s - w.s) < AT_PLACE ? nearest.name : `Near ${nearest.name}`, postmile: road.value('postmile', w.s),
        next: ahead ? { name: ahead.name, miles: Math.abs(ahead.s - w.s) / METRES_PER_MILE } : null,
        autodrive: this.autodrive, view: this.cameras?.mode ?? 'chase', s: w.s, direction: w.direction,
        course: course(this.section.manifest.direction, w.direction),
        x: this.origin.toMapX(v.object.position.x), z: this.origin.toMapZ(v.object.position.z),
        altitude: this.camera.position.y, hint: this.hint, built: this.world!.built && !this.lost,
      });
    }
    if (this.vehicle) this.ui.gauges(dt, Math.abs(this.vehicle.speed) * MPS_TO_MPH, this.vehicle.dash);
    if (this.statsAt <= 0) {
      this.statsAt = 0.5;
      const i = this.renderer.gl.info;
      const m = this.section?.stats;
      this.ui.stats(this.showStats && m
        ? `${(1 / Math.max(dt, 1e-3)).toFixed(0)} fps  ${this.frameMs.toFixed(1)} ms CPU  ${i.render.calls} draws  ${(i.render.triangles / 1e6).toFixed(2)} M triangles  ${Math.round(this.pacer.scale * 100)}% size\n`
          + `${this.world!.terrain.drawnTiles} tiles drawn  ${m.packs} map packs  ${m.loading} loading\n${this.vehicle!.details().join('\n')}`
        : null);
    }
  }

  /** Puts the camera at a map position looking at another. For screenshots. */
  look(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): void {
    if (this.origin.focus(from.x, from.z)) this.vehicle?.present(1, 0);
    this.camera.position.set(this.origin.toLocalX(from.x), from.y, this.origin.toLocalZ(from.z));
    this.camera.lookAt(this.origin.toLocalX(to.x), to.y, this.origin.toLocalZ(to.z));
    this.camera.updateMatrixWorld(true);
  }
}

const forward = new THREE.Vector3();

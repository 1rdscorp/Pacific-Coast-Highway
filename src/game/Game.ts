/** Ties the pieces together and runs the frame loop. */
import * as THREE from 'three';
import { ModelLibrary } from '../assets/ModelLibrary';
import { CameraRig, VIEWS, type CameraMode } from '../cameras/CameraRig';
import type { Action } from '../config/controls';
import { GRAPHICS, type QualityName } from '../config/graphics';
import { PHYSICS } from '../config/physics';
import { LostDownload } from '../core/files';
import { clamp, METRES_PER_MILE, MPS_TO_MPH } from '../core/math';
import { FloatingOrigin } from '../core/origin';
import { TyreEffects } from '../effects/TyreEffects';
import type { Device } from '../input/Devices';
import { Input, type DriveInput } from '../input/Input';
import { StayAwake } from '../input/StayAwake';
import { Vibration } from '../input/Vibration';
import { Ground } from '../map/Ground';
import { loadCatalog, MapSection } from '../map/MapSection';
import type { Catalog, Landmark } from '../map/types';
import { Breakaway } from '../physics/Breakaway';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { StaticColliders } from '../physics/StaticColliders';
import { TreeColliders } from '../physics/TreeColliders';
import { FramePacer } from '../render/FramePacer';
import { ONLY_MAIN_VIEW } from '../render/layers';
import { Renderer } from '../render/Renderer';
import { followInput, lookingAround, notSetUp, placesOf } from '../ui/prompts';
import { tooFast } from '../ui/speeding';
import { Ui } from '../ui/Ui';
import { approach, course, vehicleWord } from '../ui/words';
import { Autopilot } from '../vehicles/Autopilot';
import { VEHICLES, type VehicleChoice, type VehicleId } from '../vehicles/catalog';
import { prepareModel } from '../vehicles/prepareModel';
import { SoftShadow } from '../vehicles/SoftShadow';
import type { Vehicle, VehicleCommand } from '../vehicles/Vehicle';
import { World } from '../world/World';
import { DisplaySwitch } from './DisplaySwitch';
import { MirrorSwitch } from './MirrorSwitch';

/** When the view moves further than this in one go, it has jumped to another place, metres. */
const JUMP_METRES = 150;
/** Closer to a landmark than this, you are there; further away, near it. Metres. */
const AT_PLACE = 350;
/** The road is closed this far before each end of the map, metres. */
const ROAD_ENDS = 45;
/** Below this height of its centre of mass a car in the sea is out of sight. */
const SUNK = -0.9;
/** Keys that go to the vehicle. */
const COMMANDS = new Set<string>(['shiftUp', 'shiftDown', 'gearbox', 'stability', 'antiLock', 'engineBrake', 'trailer'] satisfies VehicleCommand[]);
/** Keys that go straight to a view, and where the last one is kept for the next time; main.ts reads it back. */
const VIEW_KEYS: Partial<Record<Action, CameraMode>> = { viewSeat: 'seat', viewHood: 'hood', viewChase: 'chase', viewOrbit: 'orbit' };
const VIEW_PLACE = 'pch.view';
/** Space that is kept to the ends of the road, metres: behind the vehicle and ahead of it. */
const SPACE = { behind: 27, ahead: 30 };
/** A vehicle that reaches further back than this from its centre of mass cannot turn round on the road, metres. */
const TURNS_ROUND = 8;
/** Auto-drive gives up after standing still for this long, seconds. */
const STUCK_SECONDS = 4;
/** The view from all around is explained to whoever stays in it for so long, seconds, and not to somebody on the way to the next view. */
const LOOKS_AROUND = 1;
/** Slower than this a vehicle that nobody drives needs neither steering nor braking any more, m/s. */
const STANDS = 0.5;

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
  private softShadow: SoftShadow | null = null;
  autodrive = false;
  /** 'menu' keeps a slow scenic camera going; 'arriving' waits for the ground under a new position. */
  state: 'loading' | 'menu' | 'arriving' | 'driving' = 'loading';
  private quality: QualityName;
  private choice: VehicleChoice;
  /** The vehicle on the road. While another one is being loaded it is not the chosen one. */
  private there: VehicleId;
  /** The models of the vehicles. The scenery has a library of its own that goes away with it. */
  private readonly garage: ModelLibrary;
  /** Done when the vehicle that was chosen last has been brought. Tells which one is there then. */
  private changing: Promise<VehicleId>;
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
  private readonly vibration: Vibration;
  private readonly awake = new StayAwake();
  private readonly pacer = new FramePacer();
  private readonly mirrorSwitch = new MirrorSwitch();
  private readonly displaySwitch = new DisplaySwitch();
  /** The speed, the gauges and the warning lamps are on the screen. */
  private instruments = true;
  private tooFast = false;
  private hudAt = 0;
  private hint: string | null = null;
  /** For how many seconds the player has been in the view from all around, up to the moment when that is explained. */
  private around = 0;

  constructor(
    canvas: HTMLCanvasElement, uiHost: HTMLElement, readonly assets: string, quality: QualityName, vehicle: VehicleId = 'car',
    private readonly firstView: CameraMode = VIEWS[0]!,
  ) {
    this.quality = quality;
    this.choice = VEHICLES.find((v) => v.id === vehicle) ?? VEHICLES[0]!;
    this.there = this.choice.id;
    this.changing = Promise.resolve(this.there);
    this.garage = this.library(prepareModel);
    this.renderer = new Renderer(canvas, GRAPHICS[quality]);
    this.camera = new THREE.PerspectiveCamera(60, this.renderer.aspect, this.renderer.nearPlane, GRAPHICS[quality].viewDistance);
    this.camera.layers.enable(ONLY_MAIN_VIEW);
    this.input = new Input(canvas);
    followInput(this.input);
    const { devices, controls } = this.input;
    this.vibration = new Vibration(controls, devices);
    for (const leaving of ['blur', 'pagehide']) window.addEventListener(leaving, () => this.vibration.stop());
    devices.events.on('found', (d) => { if (this.state !== 'loading') this.ui.toast(`${d.name} connected${d.ready ? '' : `. ${d.note ?? 'Set it up under Change controls.'}`}`); });
    devices.events.on('lost', (d) => this.unplugged(d));
    this.ui = new Ui(uiHost, {
      start: (o) => this.start(o.landmark, o.direction),
      resume: () => this.resume(),
      jump: (s, direction) => this.goTo(s, direction),
      setQuality: (q) => this.setQuality(q),
      setVehicle: (v) => this.setVehicle(v),
      seat: (on) => this.showSeat(on),
    }, quality, this.choice.id, this.input);
    this.input.events.on('press', (a) => {
      if (this.state === 'loading' || this.ui.listening || this.ui.settingUp) return;
      if (a === 'help') this.ui.toggleHelp();
      else if (a === 'map') this.ui.toggleMap();
      else if (a === 'stats') this.showStats = !this.showStats;
      else if (a === 'pause') this.pause();
      if (this.state !== 'driving' || this.ui.blocking) return;
      if (a === 'camera' || a === 'fly' || VIEW_KEYS[a]) this.changeView(a);
      else if (a === 'autodrive') this.setAutodrive(!this.autodrive);
      else if (a === 'reset') this.reset();
      else if (a === 'nextLandmark') this.hop(1);
      else if (a === 'previousLandmark') this.hop(-1);
      else if (a === 'mirrors') this.switchMirrors();
      else if (a === 'instruments') this.switchInstruments();
      else if (COMMANDS.has(a) && this.cameras?.mode !== 'fly') {
        const gears = a === 'shiftUp' || a === 'shiftDown' || a === 'gearbox';
        const say = this.autodrive && gears ? 'Auto-drive changes gears by itself'
          : this.autodrive && a === 'engineBrake' && this.vehicle!.dash.truck ? 'Auto-drive works the engine brake by itself' : this.vehicle!.command(a as VehicleCommand);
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
    for (const m of this.choice.models) this.garage.get(m).catch(() => {}); // create() below asks again and deals with a failure
    const [section, physics] = await Promise.all([
      MapSection.load(entry, `${this.assets}maps/`, (f, what) => this.ui.progress(f, what)),
      PhysicsWorld.create(this.origin),
    ]);
    this.section = section;
    this.physics = physics;
    this.colliders = new StaticColliders(physics, { section, ground: new Ground(section) });
    const first = section.road.at(this.landmarks[0]!.start);
    section.update(first.x, first.z, GRAPHICS[this.quality].stream);
    this.ui.progress(0.7, `Parking the ${vehicleWord(this.choice.id)}`);
    await this.bring(await this.fetch(this.choice), this.choice);
    this.buildWorld();
    this.goTo(this.landmarks[0]!.start, 1);
    this.state = 'menu';
    this.ui.progress(1, 'Ready');
    this.ui.ready(section, this.catalog);
  }

  private fetch(choice: VehicleChoice): Promise<Vehicle> {
    const { scene, origin } = this;
    return choice.create(this.physics!, { scene, origin, ground: new Ground(this.section!), models: this.garage, say: (message) => this.ui.toast(message) });
  }

  /** Waits for the models of a vehicle. One that arrives but cannot be read is no reason to do without: plain boxes take its place. */
  private async arrive(choice: VehicleChoice): Promise<void> {
    const models = await Promise.allSettled(choice.models.map((id) => this.garage.get(id)));
    for (const m of models) if (m.status === 'rejected' && m.reason instanceof LostDownload) throw m.reason;
  }

  /** Gets everything ready for a vehicle. If somebody's own model is too strange for that, the same vehicle comes with plain shapes. */
  private async bring(vehicle: Vehicle, choice: VehicleChoice): Promise<void> {
    try {
      this.fit(vehicle);
    } catch (e) {
      this.garage.refuse(choice.models, e);
      this.fit(await this.fetch(choice));
    }
  }

  private fit(vehicle: Vehicle): void {
    this.vehicle?.dispose();
    this.vehicle = vehicle;
    this.input.fit(vehicle);
    vehicle.cockpit?.setPreset(GRAPHICS[this.quality]);
    this.autopilot = new Autopilot(this.section!.road, vehicle.handling);
    this.renderer.carry(vehicle);
    if (vehicle.views.panels) this.ui.mirrors.fit(vehicle.views.mirrors!);
  }

  /** Swaps the vehicle for another one, at the place where the old one is. Tells which one is there when that is done. */
  setVehicle(id: VehicleId): Promise<VehicleId> {
    const choice = VEHICLES.find((v) => v.id === id);
    if (!choice || choice === this.choice || !this.vehicle) return this.changing;
    this.choice = choice;
    this.changing = id === this.there ? Promise.resolve(id) : this.change(choice);
    return this.changing;
  }

  private async change(choice: VehicleChoice): Promise<VehicleId> {
    const next = await this.arrive(choice).then(() => this.fetch(choice)).catch((e: unknown) => {
      console.error(e);
      this.ui.toast(`The ${vehicleWord(choice.id)} could not be loaded. Check your internet connection.`);
      return null;
    });
    if (this.choice !== choice || this.there === choice.id) next?.dispose(); // the player has changed their mind meanwhile
    else if (next) {
      const { s, direction } = this.where();
      this.there = choice.id; // at once: whoever has chosen it twice, with another one in between, gets it only once
      await this.bring(next, choice);
      this.shadeVehicle();
      this.goTo(s, direction);
    } else this.choice = VEHICLES.find((v) => v.id === this.there)!;
    return this.there;
  }

  private shadeVehicle(): void {
    this.softShadow?.dispose();
    this.softShadow = new SoftShadow(this.scene, this.origin, this.world!.ctx.ground, this.vehicle!.bodies, GRAPHICS[this.quality].shadows ? 0.6 : 0.8);
  }

  /** The scenery gets a fresh library each time it is rebuilt, because it dresses the models to suit the picture quality. */
  private library(prepare?: typeof prepareModel): ModelLibrary {
    return new ModelLibrary(`${this.assets}models/`, (message) => this.ui.toast(message), prepare);
  }

  private buildWorld(): void {
    const section = this.section!;
    this.world = new World(this.renderer.gl, this.scene, this.origin, section, GRAPHICS[this.quality], this.assets, this.library());
    this.renderer.attach(this.world);
    this.trees = new TreeColliders(this.physics!, (x, z, reach) => this.world!.trunks(x, z, reach));
    this.breakaway = new Breakaway(this.physics!, this.world);
    this.effects = new TyreEffects(this.world.ctx);
    this.shadeVehicle();
    if (this.cameras) return; // they need nothing from the scenery but the map, and the player has them where he wants them
    this.cameras = new CameraRig(this.camera, this.input, this.origin, this.world.ctx.ground);
    this.cameras.mode = this.firstView;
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

  /**
   * Makes the scenery afresh for the chosen quality, then puts the car back in its lane at the same place. The free camera stays where it is. So does the
   * solid ground, because where nobody looks there may be no land to make it from.
   */
  private rebuild(): void {
    const preset = GRAPHICS[this.quality];
    const here = this.vehicle && this.state === 'driving' ? this.where() : null;
    this.pacer.reset();
    this.renderer.share = 1;
    this.renderer.setPreset(preset);
    this.vehicle?.cockpit?.setPreset(preset);
    this.camera.far = preset.viewDistance;
    this.camera.aspect = this.renderer.aspect; // the window may have changed while nothing could be drawn
    this.camera.updateProjectionMatrix();
    if (!this.world) return;
    this.trees?.dispose();
    this.breakaway?.dispose();
    this.effects?.dispose();
    this.world.dispose();
    this.buildWorld();
    if (here) this.goTo(here.s, here.direction, this.cameras!.mode === 'fly');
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

  private changeView(key: Action): void {
    const cameras = this.cameras!;
    if (this.ui.leaveView() && cameras.mode === 'orbit') this.around = 0; // nobody has read that to the end
    if (cameras.mode === 'fly') { // back to the car, which may be far away by now
      const p = this.vehicle!.object.position;
      this.cover(this.origin.toMapX(p.x), this.origin.toMapZ(p.z));
    }
    if (key === 'camera') cameras.next();
    else if (key === 'fly') cameras.toggleFlying();
    else cameras.mode = VIEW_KEYS[key]!;
    this.hudAt = 0; // the display is arranged for the new view at once
    if (cameras.mode === 'fly') return;
    try {
      localStorage.setItem(VIEW_PLACE, cameras.mode);
    } catch { /* private window or sandboxed frame: the next time begins with the usual view */ }
  }

  private switchInstruments(): void {
    if (this.cameras?.mode === 'fly') return;
    this.ui.toast(this.displaySwitch.press() ? 'Instruments on' : 'Instruments off');
    this.hudAt = 0;
  }

  private switchMirrors(): void {
    const { ui } = this;
    const view = this.cameras?.mode;
    if (view === 'fly') return;
    if (!this.vehicle!.views.panels) {
      const keys = placesOf('lookLeft').length && placesOf('lookRight').length;
      ui.toast(view !== 'seat' ? 'In the car, look at the mirrors from the driver\'s seat'
        : `${keys ? 'Hold {lookLeft} or {lookRight}' : 'Drag to the side'} to see the mirrors on the doors`, true);
    } else if (!ui.mirrors.hasRoom) ui.toast('This window is too small for the mirrors');
    else ui.toast(this.mirrorSwitch.press() ? 'Mirrors on' : 'Mirrors off');
  }

  /**
   * For the controls screen: the view from the driver's seat, or what was there before. Tells whether it can be shown: seen from the air the vehicle may
   * be far away, where nothing has been built.
   */
  private showSeat(on: boolean): boolean {
    const [cameras, vehicle] = [this.cameras!, this.vehicle!];
    cameras.seated = on && (cameras.mode !== 'fly' || this.camera.position.distanceTo(vehicle.object.position) < JUMP_METRES);
    return cameras.seated;
  }

  pause(): void {
    this.ui.showMenu();
  }

  /** Whoever was driving with it needs a moment. A gamepad that only lies there may fall asleep whenever it likes. */
  private unplugged(device: Device): void {
    if (this.state === 'loading') return;
    if (!this.ui.menu && !this.autodrive && (this.input.has(device.kind) || this.input.using === device.kind)) this.pause();
    this.ui.toast(`${device.name}: connection lost`);
  }

  /** Without a word the view from all around would look like a still picture. It is explained once. */
  private explainAround(dt: number): void {
    if (this.cameras?.mode !== 'orbit' || this.around > LOOKS_AROUND) return;
    this.around += dt;
    if (this.around > LOOKS_AROUND) this.ui.toast(lookingAround(), true);
  }

  setAutodrive(on: boolean, message = on ? `Auto-drive on${this.input.flying ? '' : '. Steer or brake to take over.'}` : 'Auto-drive off'): void {
    this.autodrive = on;
    this.stuckFor = 0;
    if (this.autopilot) this.autopilot.direction = this.where().direction;
    if (on) {
      this.input.letGo();
      this.vehicle?.command('automatic'); // it only knows how to work the pedals
    }
    this.ui.toast(message);
  }

  /** Puts the car in its lane at `s`. It is held still until the ground there has loaded. The view goes there too, unless it is to `stay`. */
  goTo(s: number, direction: 1 | -1, stay = false): void {
    const road = this.section!.road;
    // the whole vehicle has to fit on the road, its trailer too
    const { room } = this.vehicle!;
    this.arrival = { s: direction > 0 ? clamp(s, SPACE.behind + room, road.length - SPACE.ahead) : clamp(s, SPACE.ahead, road.length - SPACE.behind - room), direction };
    this.course = direction;
    this.stuckFor = 0;
    if (this.autopilot) this.autopilot.direction = direction;
    const { x, z } = road.at(this.arrival.s);
    this.cover(x, z);
    this.breakaway?.restore();
    this.effects?.jump();
    this.vibration.jump();
    this.renderer.mirrors.jump();
    this.state = 'arriving';
    this.settle();
    if (!stay) this.cameras?.snap();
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
    const lane = PHYSICS.autopilot.laneCenter * direction;
    const p = road.offset(s, lane);
    const h = road.at(s).heading;
    this.origin.focus(p.x, p.z);
    this.vehicle!.place(p.x, p.y, p.z, direction > 0 ? h : h + Math.PI, 0, (back) => road.offset(clamp(s - back * direction, 0, road.length), lane));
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
    Object.assign(c, this.input.drive, { retarder: undefined }); // or auto-drive's last wish for the engine brake would stay for ever
    if (this.autodrive && this.input.taken) this.setAutodrive(false);
    const left = this.input.flying && !this.autodrive; // nobody is at the wheel, because the camera flies
    if (left && (v.dash.selector === 'R' || v.speed < -STANDS)) c.handbrake = true;
    const alone = left && v.speed > STANDS;
    if (this.autopilot && (this.autodrive || alone)) {
      if (alone) this.autopilot.direction = this.where().direction;
      const f = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
      this.autopilot.drive(x, z, Math.atan2(f.x, -f.z), v.speed, c);
      if (alone) Object.assign(c, { throttle: 0, retarder: 0, brake: v.handling.manner.alone });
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
    this.input.menu = this.ui.menu;
    this.input.driving = this.state === 'driving' && !this.ui.blocking;
    this.input.rolling = Math.abs(this.vehicle?.speed ?? 0) > STANDS;
    this.input.poll(dt);
    this.ui.update(dt);
    // no key arrives any more, gamepads fall silent behind another window, and nobody can steer blind. Auto-drive may go on
    if (this.input.away && this.state === 'driving' && !this.ui.blocking && !this.autodrive) this.pause();
    const running = !this.ui.blocking || this.state === 'arriving';
    if (running) this.simulate(dt);
    this.softShadow?.update();
    if (this.vehicle) this.effects?.update(this.vehicle, running ? dt : 0);
    if (this.cameras) this.cameras.choosing = this.ui.choosing;
    this.cameras?.update(running || this.cameras.seated ? dt : 0, this.vehicle); // the controls screen shows a view that one can turn
    const view = this.cameras?.mode;
    this.vehicle?.seenFrom(this.camera, this.ui.choosing || (view !== 'seat' && view !== 'hood') ? 'outside' : view);
    if (this.world) this.world.clearing = view === 'orbit' && !this.ui.choosing;
    this.input.endFrame();
    const driven = this.state === 'driving' && !this.ui.blocking;
    if (driven) this.explainAround(dt);
    this.awake.update(dt, driven);
    this.vibration.update(dt, driven && this.cameras?.mode !== 'fly' ? this.vehicle : null, this.padInHand);
    this.vehicle?.cockpit?.update(dt, Math.abs(this.vehicle.speed) * MPS_TO_MPH, this.vehicle.dash, this.camera.position);
    const wanted = !!this.vehicle && !!this.cameras && this.mirrorSwitch.update(dt, this.vehicle, this.cameras.mode, this.cameras.leaning);
    if (this.vehicle && this.cameras) {
      const { canvas } = this.renderer;
      this.instruments = this.displaySwitch.update(dt, this.vehicle, this.cameras.mode, this.camera, { page: canvas.clientHeight, drawn: canvas.height });
    }
    const { mirrors } = this.renderer;
    mirrors.panels = this.ui.mirrors.show(wanted && !this.ui.blocking);
    mirrors.covered = this.ui.covered;
    if (!this.lost) {
      this.world?.update(this.camera, dt, mirrors.behind(this.camera));
      this.renderer.render(this.scene, this.camera);
    }
    this.scriptMs = performance.now() - t0;
    this.frameMs += (this.scriptMs - this.frameMs) * 0.05;
    this.report(dt);
  }

  private get padInHand(): Device | null {
    const { using, away, devices } = this.input;
    if (using !== 'pad' || away) return null;
    return devices.latest?.kind === 'pad' ? devices.latest : devices.list.find((d) => d.kind === 'pad') ?? null;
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
      const back = placesOf('reset').length ? 'Press {reset} to get back on the road' : 'No key for getting back on the road. Give it one in the menu, under Change controls.';
      const elsewhere = placesOf('map').length ? 'press {map} to go somewhere else' : 'choose another place on the map';
      const { stranger } = this.input;
      this.hint = stranger ? notSetUp(stranger) : v.upset ? `${v.hint ? `${v.hint} ` : ''}${back}` : !w.onRoad && still ? back
        : ending && still ? `The road is closed here: ${v.tail > TURNS_ROUND ? '' : 'turn around, or '}${elsewhere}.` : v.hint;
      const here = {
        x: this.origin.toMapX(v.object.position.x), z: this.origin.toMapZ(v.object.position.z), s: w.s, direction: w.direction,
        place: Math.abs(nearest.s - w.s) < AT_PLACE ? nearest.name : `Near ${nearest.name}`, postmile: road.value('postmile', w.s),
        next: ahead ? { name: ahead.name, miles: Math.abs(ahead.s - w.s) / METRES_PER_MILE } : null,
      };
      const limitMph = road.nearestValue('limit', w.s);
      this.tooFast = tooFast(Math.abs(v.speed) * MPS_TO_MPH, limitMph, this.tooFast);
      this.ui.hud({
        ...here, limitMph, tooFast: this.tooFast, autodrive: this.autodrive, course: course(this.section.manifest.direction, w.direction),
        view: this.cameras?.mode ?? 'chase', instruments: this.instruments, cabin: this.displaySwitch.cabin,
        eye: { x: this.origin.toMapX(this.camera.position.x), z: this.origin.toMapZ(this.camera.position.z) },
        altitude: this.camera.position.y, hint: this.hint, built: this.world!.built && !this.lost,
      });
      const fwd = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
      if (v.cockpit) {
        v.cockpit.guide(this.section, { ...here, heading: Math.atan2(fwd.x, -fwd.z) });
        v.cockpit.tooFast = this.tooFast;
      }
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

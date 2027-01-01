/** Ties the pieces together and runs the frame loop. */
import * as THREE from 'three';
import { ModelLibrary } from '../assets/ModelLibrary';
import { CameraRig, VIEWS, type CameraMode } from '../cameras/CameraRig';
import { Conditions } from '../conditions/Conditions';
import { WetRoad } from '../conditions/Wetness';
import { PACES } from '../config/conditions';
import type { Action } from '../config/controls';
import { GRAPHICS, type QualityName } from '../config/graphics';
import { PHYSICS } from '../config/physics';
import { VOLUME } from '../config/sound';
import type { TrafficLevel } from '../config/traffic';
import { LostDownload } from '../core/files';
import { clamp, METRES_PER_MILE, MPS_TO_MPH } from '../core/math';
import { FloatingOrigin } from '../core/origin';
import { remember } from '../core/remember';
import { TyreEffects } from '../effects/TyreEffects';
import type { Device } from '../input/Devices';
import { Input, type DriveInput } from '../input/Input';
import { StayAwake } from '../input/StayAwake';
import { Vibration } from '../input/Vibration';
import { Byway } from '../map/Byway';
import { Ground } from '../map/Ground';
import { loadCatalog, MapSection, sectionFor, type OnARoad } from '../map/MapSection';
import type { RoadPath } from '../map/RoadPath';
import type { Catalog, Landmark } from '../map/types';
import { Modes, type Outside as Choices } from '../modes/Modes';
import { outlinesOf } from '../modes/outline';
import type { Spot, StartSpec } from '../modes/types';
import { Breakaway } from '../physics/Breakaway';
import { catchFallen } from '../physics/catchFallen';
import { CragColliders } from '../physics/CragColliders';
import type { Crashes } from '../physics/Crashes';
import type { OtherBlows } from '../physics/OtherBlows';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { RockColliders } from '../physics/RockColliders';
import { StaticColliders } from '../physics/StaticColliders';
import { TreeColliders } from '../physics/TreeColliders';
import { FramePacer } from '../render/FramePacer';
import { ONLY_MAIN_VIEW } from '../render/layers';
import { letGo } from '../render/letGo';
import { Renderer } from '../render/Renderer';
import { Sound } from '../sound/Sound';
import { dimming } from '../ui/dimming';
import { followInput, lookingAround, notSetUp, placesOf } from '../ui/prompts';
import { tooFast } from '../ui/speeding';
import { Ui } from '../ui/Ui';
import { approach, course, vehicleWord } from '../ui/words';
import { TrafficModels } from '../traffic/draw/TrafficModels';
import { Traffic } from '../traffic/Traffic';
import type { Ahead } from '../traffic/types';
import { Autopilot } from '../vehicles/Autopilot';
import { VEHICLES, type VehicleChoice, type VehicleId } from '../vehicles/catalog';
import { prepareModel } from '../vehicles/prepareModel';
import { SoftShadow } from '../vehicles/SoftShadow';
import { TurnSignals, type SignalKey } from '../vehicles/TurnSignals';
import { kindOf, type Vehicle, type VehicleCommand } from '../vehicles/Vehicle';
import { World } from '../world/World';
import { deckAbove } from '../world/weather/shelter';
import { Dazzled } from './Dazzled';
import { beginningOf, introduce, towards } from './byways';
import { DisplaySwitch } from './DisplaySwitch';
import { Listener } from './Listener';
import { MirrorSwitch } from './MirrorSwitch';
import { NearTraffic } from './NearTraffic';
import { Outdoors } from './Outdoors';
import { Silence } from './Silence';
import { Around } from './surroundings';
import { NEAR, Standstill } from './Standstill';
import { note } from './Health';
import { MarkerThumps } from './MarkerThumps';
import { TooSlow } from './TooSlow';
import type { Pose } from './LastGood';
import { Trailside } from './Trailside';

/** When the view moves further than this in one go, it has jumped to another place, metres. */
const JUMP_METRES = 150;
/** Closer to a landmark than this, you are there; further away, near it. Metres. */
const AT_PLACE = 350;
/** The road is closed this far before each end of the map, metres. */
const ROAD_ENDS = 45;
/** Below this height of its centre of mass a car in the sea is out of sight. */
const SUNK = -0.9;
/** Keys that go to the vehicle. */
const COMMANDS = new Set<string>(['shiftUp', 'shiftDown', 'gearbox', 'stability', 'antiLock', 'engineBrake', 'trailer', 'driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch'] satisfies VehicleCommand[]);
/** Keys that go straight to a view. */
const VIEW_KEYS: Partial<Record<Action, CameraMode>> = { viewSeat: 'seat', viewHood: 'hood', viewChase: 'chase', viewOrbit: 'orbit' };
/** Space that is kept to the ends of the road, metres: behind the vehicle and ahead of it. */
const SPACE = { behind: 27, ahead: 30 };
/** A vehicle that reaches further back than this from its centre of mass cannot turn round on the road, metres. */
const TURNS_ROUND = 8;
/** On a smaller road the vehicle is put down so far from its ends at least, metres; and its name is told so far into it. */
const BYWAY_SPACE = 9;
const TOLD_AFTER = 18;
/** Put down again within this distance the player meets the same traffic as before, metres. Whoever is closer to that place than the second number goes, in front of the vehicle and behind its tail. */
const SAME_TRAFFIC = 400;
const ROOM = 45;
/** Whoever asks to be put back on the road wants it to be free: wrecks go that are so near, metres. */
const CLEARED = 150;
/** With its middle further than this from the centreline the player's vehicle is not in a lane, metres. */
const IN_LANE = 3.6;
/** The view from all around is explained to whoever stays in it for so long, seconds, and not to somebody on the way to the next view. */
const LOOKS_AROUND = 1;
/** Auto-drive has waited so long for a gap that the player may want to know what else helps, seconds. */
const LONG_WAIT = 45;
/** Slower than this a vehicle that nobody drives needs neither steering nor braking any more, m/s. */
const STANDS = 0.5;
/** A single frame that takes longer than this is no pace: something was loaded, or the page was hidden. Milliseconds. */
const LONG_FRAME = 500;
/** While the graphics card is gone the loading screen looks so often whether it is back, milliseconds. */
const LOST_MS = 100;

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
  private stones: RockColliders | null = null;
  private faces: CragColliders | null = null;
  private breakaway: Breakaway | null = null;
  private effects: TyreEffects | null = null;
  vehicle: Vehicle | null = null;
  cameras: CameraRig | null = null;
  autopilot: Autopilot | null = null;
  private softShadow: SoftShadow | null = null;
  /** Everybody else on the road, and what is solid of them around the player. They outlive the scenery. */
  traffic: Traffic | null = null;
  /** Whoever drives there: the same number brings the same people. Scripts set it before the game loads. */
  trafficSeed = Date.now();
  private readonly surroundings = new Around();
  private near: NearTraffic | null = null;
  autodrive = false;
  /** 'menu' keeps a slow scenic camera going; 'arriving' waits for the ground under a new position. */
  state: 'loading' | 'menu' | 'arriving' | 'driving' = 'loading';
  /** Of the picture. `setQuality` changes it. */
  quality: QualityName;
  private choice: VehicleChoice;
  /** The vehicle on the road. While another one is being loaded it is not the chosen one. */
  private there: VehicleId;
  /** The models of the vehicles. The scenery has a library of its own that goes away with it. */
  private readonly garage: ModelLibrary;
  /** Those of everybody else. */
  private readonly trafficModels: TrafficModels;
  /** Done when the vehicle that was chosen last has been brought. Tells which one is there then. */
  private changing: Promise<VehicleId>;
  private catalog: Catalog | null = null;
  private readonly commands: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private spare = 0;
  /** Where it stands: `d` metres to the right of the centreline as seen along the route, or in its lane. */
  /** On the highway, or on one of the smaller roads. */
  private arrival: Omit<StartSpec, 'byway'> & { byway: Byway | null; pose?: Pose } = { s: 0, direction: 1, byway: null };
  /** The smaller road that the player drives on, which way along it, and whether he has been told its name. */
  private along: { byway: Byway; way: 1 | -1; told: boolean } | null = null;
  /** Auto-drive stands at the end of one, and has said so. */
  private atEnd = false;
  /** One driver for each road, for the vehicle that is there. */
  private readonly pilots = new Map<RoadPath, Autopilot>();
  /** The way the car was last properly driven along the road. A crash or a spin does not change it. */
  private course: 1 | -1 = 1;
  private readonly standstill = new Standstill();
  private readonly dazzled = new Dazzled();
  private readonly trailside = new Trailside();
  /** Everybody goes when the player is put down, and others are there. */
  private freshTraffic = true;
  /** The player has asked to be put back on the road. */
  private clearsRoad = false;
  /** The graphics card is gone for the moment. */
  private lost = false;
  private showStats = false;
  private statsAt = 0;
  /** Script time per frame, milliseconds: the last one, and smoothed. */
  private scriptMs = 0;
  private frameMs = 16;
  private readonly vibration: Vibration;
  private readonly awake = new StayAwake();
  private readonly markers = new MarkerThumps();
  private readonly pacer = new FramePacer();
  private readonly tooSlow = new TooSlow();
  /** The last frame took very long. If the next one does too, that is the pace of this computer. */
  private longFrame = false;
  private readonly mirrorSwitch = new MirrorSwitch();
  private readonly displaySwitch = new DisplaySwitch();
  private readonly outdoors = new Outdoors();
  private readonly signals = new TurnSignals();
  private readonly silence = new Silence();
  private readonly listener = new Listener();
  /** The speed, the gauges and the warning lamps are on the screen. */
  private instruments = true;
  private tooFast = false;
  private hudAt = 0;
  private hint: string | null = null;
  /** Deliveries and the driving school. */
  readonly modes = new Modes({
    outside: () => this.choices,
    setOutside: (outside) => this.setOutside(outside),
    begin: ({ s, direction, d, byway }) => this.setOut(s, direction, d, this.section!.byways.find(({ id }) => id === byway) ?? null),
    showCones: (cones) => this.showCones(cones),
    keepFree: (at) => this.traffic?.keepFree(at),
    toast: (text) => this.ui.toast(text),
    result: (result) => this.ui.result(result),
  });
  private cones: readonly Spot[] = [];
  /** For how many seconds the player has been in the view from all around, up to the moment when that is explained. */
  private around = 0;

  constructor(
    canvas: HTMLCanvasElement, uiHost: HTMLElement, readonly assets: string, quality: QualityName, vehicle: VehicleId = 'car',
    private readonly firstView: CameraMode = VIEWS[0]!, readonly conditions = new Conditions(), public trafficLevel: TrafficLevel = 'normal',
    readonly sound = new Sound(),
  ) {
    this.quality = quality;
    this.choice = VEHICLES.find((v) => v.id === vehicle) ?? VEHICLES[0]!;
    this.there = this.choice.id;
    this.changing = Promise.resolve(this.there);
    this.garage = this.library(prepareModel);
    this.trafficModels = new TrafficModels(this.library());
    this.renderer = new Renderer(canvas, GRAPHICS[quality]);
    this.camera = new THREE.PerspectiveCamera(60, this.renderer.aspect, this.renderer.nearPlane, GRAPHICS[quality].viewDistance);
    this.camera.layers.enable(ONLY_MAIN_VIEW);
    this.input = new Input(canvas);
    followInput(this.input);
    const { devices, controls } = this.input;
    this.vibration = new Vibration(controls, devices);
    // a window that is out of sight has no next frame in which anything could stop
    for (const leaving of ['blur', 'pagehide']) window.addEventListener(leaving, () => {
      this.vibration.stop();
      if (this.vehicle) this.vehicle.outside.horn = false;
    });
    devices.events.on('found', (d) => { if (this.state !== 'loading') this.ui.toast(`${d.name} connected${d.ready ? '' : `. ${d.note ?? 'Set it up under Change controls.'}`}`); });
    devices.events.on('found', ({ index, kind, ready }) => {
      const pad = navigator.getGamepads()[index];
      note?.(`controller ${index}: ${pad?.id}, ${pad?.mapping || 'no'} mapping, ${pad?.axes.length} axes, ${pad?.buttons.length} buttons; counts as ${kind}, ${ready ? 'ready' : 'not set up'}`);
    });
    devices.events.on('lost', (d) => this.unplugged(d));
    this.input.events.on('motor', () => this.ui.menu || this.ui.toast('Your steering wheel can push back. Press Esc: the menu has a button that switches that on.'));
    this.ui = new Ui(uiHost, {
      start: (o) => this.start(o.landmark, o.direction),
      task: (mode, id) => {
        this.autodrive = false;
        if (mode === 'offroad') this.modes.startTrail(id, this.there);
        else this.modes.start(mode, id, this.vehicle!.handling.manner);
      },
      resume: () => this.resume(),
      jump: (s, direction) => {
        this.modes.stop();
        this.setOut(s, direction);
      },
      setQuality: (q) => this.setQuality(q),
      setVehicle: (v) => this.setVehicle(v),
      setTime: (hours) => {
        conditions.setTime(hours);
        this.modes.chose({ clock: hours });
      },
      setPace: (pace) => {
        conditions.pace = PACES[pace];
        this.modes.chose({ pace: PACES[pace] });
      },
      setWeather: (weather) => {
        conditions.setWeather(weather, this.state === 'menu'); // in the middle of a drive it comes bit by bit
        this.modes.chose({ weather });
      },
      setTraffic: (level) => {
        this.setTraffic(level);
        this.modes.chose({ traffic: level });
      },
      setVolume: (volume) => this.setVolume(volume),
      setSound: (on) => this.setSound(on),
      seat: (on) => this.showSeat(on),
    }, quality, this.choice.id, this.input, conditions, this, sound);
    this.input.events.on('press', (a) => {
      if (this.state === 'loading' || this.ui.listening || this.ui.settingUp) return;
      if (a === 'help') this.ui.toggleHelp();
      else if (a === 'map') this.ui.toggleMap();
      else if (a === 'stats') this.showStats = !this.showStats;
      else if (a === 'sound') this.setSound(this.sound.silent);
      else if (a === 'pause') this.pause();
      if (this.state !== 'driving' || this.ui.blocking) return;
      if (a === 'camera' || a === 'fly' || VIEW_KEYS[a]) this.changeView(a);
      else if (a === 'autodrive') this.setAutodrive(!this.autodrive);
      else if (a === 'reset') this.reset();
      else if (a === 'nextLandmark') this.hop(1);
      else if (a === 'previousLandmark') this.hop(-1);
      else if (a === 'mirrors') this.switchMirrors();
      else if (a === 'instruments') this.switchInstruments();
      else if (a === 'headlights' || a === 'highBeams' || a === 'wipers') {
        this.ui.toast(this.outdoors.press(a));
        this.vehicle?.noises.push({ what: 'switch', strength: 1 });
      }
      else if (a === 'signalLeft' || a === 'signalRight' || a === 'hazards') this.signal(a);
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
    const { entry, instead } = sectionFor(this.catalog, id);
    // On a slow connection the order matters. The car comes along with the map, then the land where the drive starts, and
    // only then the scenery.
    for (const m of this.choice.models) this.garage.get(m).catch(() => {}); // create() below asks again and deals with a failure
    const [section, physics] = await Promise.all([
      MapSection.load(entry, `${this.assets}maps/`, (f, what) => this.ui.progress(f, what)),
      PhysicsWorld.create(this.origin),
    ]);
    this.section = section;
    this.modes.open(entry.id, section.road, section.course, section.byways);
    this.conditions.moveTo(section.manifest.place);
    this.physics = physics;
    this.colliders = new StaticColliders(physics, { section });
    const ground = new Ground(section);
    this.traffic = new Traffic(section.road, this.trafficSeed, ground);
    this.traffic.level = this.trafficLevel;
    this.traffic.only((model) => this.trafficModels.ready(model));
    this.near = new NearTraffic(physics, section.road, ground, new WetRoad(this.conditions, section.road), this.traffic);
    const first = section.road.at(this.landmarks[0]!.start);
    section.update(first.x, first.z, GRAPHICS[this.quality].stream);
    this.ui.progress(0.7, `Parking the ${vehicleWord(this.choice.id)}`);
    await this.bring(await this.fetch(this.choice), this.choice);
    this.buildWorld();
    this.goTo(this.landmarks[0]!.start, 1);
    this.state = 'menu';
    await this.paintAhead();
    this.ui.progress(1, 'Ready');
    this.ui.ready(section, this.catalog, this.modes);
    if (instead) this.ui.toast(instead);
  }

  /**
   * Most browsers make the shaders beside the page, while the player looks at the start screen. In the others the page stands still for each of them. There that is done one by one while the loading
   * screen is still up and tells how far it is.
   */
  private async paintAhead(): Promise<void> {
    const { renderer, ui } = this;
    if (renderer.sideBySide || !renderer.patient) return;
    do {
      this.frame(0);
      ui.progress(0.75 + 0.25 * renderer.made, 'Painting the scenery');
      await new Promise((again) => { setTimeout(again, this.lost ? LOST_MS : 0); });
    } while (renderer.waiting);
  }

  private fetch(choice: VehicleChoice): Promise<Vehicle> {
    const { scene, origin, conditions } = this;
    const section = this.section!;
    const wetness = new WetRoad(conditions, section.road);
    return choice.create(this.physics!, { scene, origin, ground: new Ground(section), wetness, models: this.garage, say: (message) => this.ui.toast(message) });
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
    this.signals.begin();
    this.input.fit(vehicle);
    vehicle.cockpit?.setPreset(GRAPHICS[this.quality]);
    this.pilots.clear();
    this.autopilot = this.pilotOf(this.section!.road);
    this.renderer.carry(vehicle);
    if (vehicle.views.panels) this.ui.mirrors.fit(vehicle.views.mirrors!);
  }

  /** Whoever drives by himself on this road. On the smaller ones he keeps to the middle, because there is no room for two lanes. */
  private pilotOf(road: RoadPath): Autopilot {
    let pilot = this.pilots.get(road);
    if (!pilot) {
      const { handling } = this.vehicle!;
      const highway = road === this.section!.road;
      pilot = new Autopilot(road, highway ? handling : { ...handling, manner: { ...handling.manner, ...PHYSICS.byways.autopilot } }, highway ? this.section!.features.guardrails : []);
      if (highway) pilot.others = this.traffic;
      this.pilots.set(road, pilot);
    }
    return pilot;
  }

  /** Swaps the vehicle for another one, at the place where the old one is. Tells which one is there when that is done. */
  setVehicle(id: VehicleId): Promise<VehicleId> {
    const choice = VEHICLES.find((v) => v.id === id);
    if (!choice || choice === this.choice || !this.vehicle) return this.changing;
    this.modes.stop(); // it needs its own vehicle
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
    this.softShadow = this.world && new SoftShadow(this.scene, this.origin, this.world.ctx.ground, this.vehicle!.bodies, GRAPHICS[this.quality].shadows ? 0.6 : 0.8);
  }

  /** The scenery gets a fresh library each time it is rebuilt, because it dresses the models to suit the picture quality. */
  private library(prepare?: typeof prepareModel): ModelLibrary {
    return new ModelLibrary(`${this.assets}models/`, (message) => this.ui.toast(message), prepare);
  }

  private buildWorld(): void {
    const section = this.section!;
    this.world = new World(this.renderer.gl, this.scene, this.origin, section, GRAPHICS[this.quality], this.conditions, this.assets, this.library(), this.trafficModels);
    this.renderer.attach(this.world);
    this.trees = new TreeColliders(this.physics!, (x, z, reach) => this.world!.trunks(x, z, reach));
    this.stones = new RockColliders(this.physics!, this.world.rocks);
    this.faces = this.world.crags && new CragColliders(this.physics!, this.origin, this.world.crags);
    this.showCones(this.cones);
    this.breakaway = new Breakaway(this.physics!, this.world);
    this.effects = new TyreEffects(this.world.ctx);
    this.shadeVehicle();
    if (this.cameras) return; // they need nothing from the scenery but the map, and the player has them where he wants them
    this.cameras = new CameraRig(this.camera, this.input, this.origin, this.world.ctx.ground);
    this.cameras.mode = this.firstView;
  }

  /** How many others are on the road. They are there at once, or gone, also in the middle of a drive. */
  setTraffic(level: TrafficLevel): void {
    this.trafficLevel = level;
    if (!this.traffic) return;
    this.traffic.level = level;
    this.freshTraffic = true;
    if (this.state !== 'driving') return;
    const { s, direction } = this.where();
    this.traffic.begin(s, direction);
    this.freshTraffic = false;
  }

  setQuality(q: QualityName): void {
    if (q === this.quality) return;
    this.quality = q;
    if (!this.lost) this.rebuild(); // otherwise that is done when the graphics card is back
  }

  /**
   * The graphics card has lost everything that was on it, for example while the computer slept. All of it is given up now, as long as the card is gone. Later the browser would complain about every
   * single piece, because it does not belong to the card that has come back, and in the end it would say nothing any more, not even what is new.
   */
  graphicsLost(): void {
    this.lost = true;
    this.ui.cover();
    this.clear();
    letGo(this.scene);
    this.renderer.setPreset(GRAPHICS[this.quality]);
  }

  /** The browser has the graphics card back. */
  graphicsRestored(): void {
    this.lost = false;
    this.renderer.restart();
    this.rebuild();
  }

  /**
   * Makes the scenery afresh for the chosen quality, then puts the car back in its lane at the same place. The free camera stays where it is. So does the
   * solid ground, because where nobody looks there may be no land to make it from.
   */
  private rebuild(): void {
    const preset = GRAPHICS[this.quality];
    const here = this.vehicle && this.state === 'driving' ? this.where() : null;
    const side = here && !this.task ? this.here : null;
    this.pacer.reset();
    this.renderer.share = 1;
    this.renderer.spare = false;
    this.renderer.setPreset(preset);
    this.vehicle?.cockpit?.setPreset(preset);
    this.camera.far = preset.viewDistance;
    this.camera.aspect = this.renderer.aspect; // the window may have changed while nothing could be drawn
    this.camera.updateProjectionMatrix();
    if (!this.cameras) return; // nothing has been built so far
    this.clear();
    this.buildWorld();
    if (side?.byway) this.goTo(side.s, side.way, this.cameras!.mode === 'fly', undefined, side.byway);
    else if (here) this.goTo(here.s, here.direction, this.cameras!.mode === 'fly', this.task ? here.d : undefined); // whoever is about to park beside the road stays there
  }

  /** Takes the scenery down, with everything that is made for it. */
  private clear(): void {
    for (const part of [this.trees, this.stones, this.faces, this.breakaway, this.effects, this.softShadow, this.world]) part?.dispose();
    this.trees = this.stones = this.faces = this.breakaway = this.effects = this.softShadow = this.world = null;
  }

  get landmarks(): Landmark[] {
    return this.section!.features.landmarks;
  }

  /** `direction` is +1 along the route (south in Big Sur), -1 back. */
  start(landmark: string, direction: 1 | -1 = 1): void {
    this.modes.stop();
    const byway = this.section!.byways.find((q) => q.id === landmark);
    const l = this.landmarks.find((q) => q.id === landmark) ?? this.landmarks[0]!;
    if (byway) this.setOut(...beginningOf(byway, direction));
    else this.setOut(approach(l, direction), direction);
    this.ui.playing();
  }

  /** A new drive from another place: the chosen weather is there, lamps and wipers look after themselves, and nobody signals. */
  private setOut(s: number, direction: 1 | -1, d?: number, byway: Byway | null = null): void {
    this.conditions.begin();
    this.outdoors.begin();
    this.signals.begin();
    this.freshTraffic = true;
    this.goTo(s, direction, false, d, byway);
  }

  /** What the player has chosen of time, weather and traffic. */
  private get choices(): Choices {
    const { conditions: { clock, weather, pace }, trafficLevel: traffic } = this;
    return { clock, weather, pace, traffic };
  }

  /** All of it at once: for a lesson, and as it was before that. */
  private setOutside({ clock, weather, pace, traffic }: Choices): void {
    const { conditions } = this;
    conditions.setTime(clock);
    conditions.setWeather(weather, true);
    conditions.pace = pace;
    if (traffic !== this.trafficLevel) this.setTraffic(traffic);
  }

  private showCones(cones: readonly Spot[]): void {
    this.cones = cones;
    const { road } = this.section!;
    this.world?.cones.show(cones.map(({ x, z }) => {
      const { s, d } = road.nearest(x, z);
      return { x, z, y: road.height(s, d) };
    }));
  }

  /** The delivery or the lesson looks at what has happened in this frame. */
  private watchDrive(dt: number): void {
    const { modes, vehicle, world } = this;
    if (!modes.session) return;
    if (modes.session.over) {
      if (!this.ui.showsResult) modes.stop(); // the player drives on
      return;
    }
    const { s, d, direction } = this.where(modes.session.road);
    const f = forward.set(0, 0, 1).applyQuaternion(vehicle!.object.quaternion).setY(0).normalize();
    modes.update({
      dt, s, d, direction, speed: vehicle!.speed, limitMph: modes.session.road.nearestValue('limit', s), vehicle: vehicle!, outlines: outlinesOf(vehicle!.bodies, this.origin), facing: { x: f.x, z: f.z },
      crashes: this.crashes, cones: world?.cones.count() ?? 0, signs: vehicle!.noises.filter(({ what }) => what === 'sign').length,
    });
  }

  /** For whoever looks for a place for a delivery or a lesson: docs/MODES.md. */
  private get whereabouts(): string {
    const { s, d } = this.where();
    return `s ${s.toFixed(1)} m along the route, d ${d.toFixed(1)} m beside its middle`;
  }

  /** What there is to do now in a delivery or a lesson. */
  private get task() {
    const { session } = this.modes;
    return session && !session.over ? session : null;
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
    if (cameras.mode !== 'fly') remember('view', cameras.mode);
  }

  private switchInstruments(): void {
    if (this.cameras?.mode === 'fly') return;
    this.ui.toast(this.displaySwitch.press() ? 'Instruments on' : 'Instruments off');
    this.hudAt = 0;
  }

  /** The player wants to hear nothing. */
  get muted(): boolean {
    return this.sound.muted;
  }

  private setSound(on: boolean): void {
    this.sound.muted = !on;
    if (on && this.sound.volume === 0) this.setVolume(VOLUME.start); // or there would still be nothing to hear
    if (on) this.sound.try();
    remember('sound', on ? 'on' : 'off');
    if (!this.ui.showsSound) this.ui.toast(on ? 'Sound on' : 'Sound off');
  }

  private setVolume(volume: number): void {
    this.sound.volume = volume;
    this.sound.try();
    remember('volume', volume.toFixed(2));
  }

  private signal(key: SignalKey): void {
    const says = this.signals.press(key);
    if (key === 'hazards' || !this.arrowsShow) this.ui.toast(says);
  }

  /** The player sees the arrows of the turn signals: among the instruments, or from the driver's seat on the dashboard. */
  private get arrowsShow(): boolean {
    const view = this.cameras?.mode;
    return view !== 'fly' && (this.instruments || (view === 'seat' && this.displaySwitch.cabin.readable));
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
    if (on && this.task) {
      this.ui.toast({ delivery: 'In a delivery you do the driving', school: 'In a lesson you do the driving', offroad: 'Against the clock you do the driving' }[this.task.mode]);
      return;
    }
    this.autodrive = on;
    this.standstill.begin();
    if (on) {
      const { road, way } = this.here;
      this.autopilot = this.pilotOf(road);
      this.autopilot.begin(way);
      this.input.letGo();
      this.vehicle?.command('automatic'); // it only knows how to work the pedals
    }
    this.ui.toast(message);
  }

  /** Puts the car in its lane at `s`. It is held still until the ground there has loaded. The view goes there too, unless it is to `stay`. */
  goTo(s: number, direction: 1 | -1, stay = false, d?: number, byway: Byway | null = null, pose?: Pose): void {
    const road = byway ?? this.section!.road;
    // the whole vehicle has to fit on the road, its trailer too
    const { room } = this.vehicle!;
    const [behind, ahead] = byway ? [BYWAY_SPACE + room / 2, BYWAY_SPACE + room / 2] : [SPACE.behind + room, SPACE.ahead];
    const [least, most] = direction > 0 ? [behind, road.length - ahead] : [ahead, road.length - behind];
    this.arrival = { s: least < most ? clamp(s, least, most) : road.length / 2, direction, byway, ...(d === undefined ? {} : { d }), ...(pose ? { pose } : {}) };
    this.trailside.begin(!!pose);
    if (byway) this.along = { byway, way: direction, told: true };
    else this.course = direction;
    this.autopilot = this.pilotOf(road);
    this.standstill.begin();
    this.dazzled.begin();
    if (this.state === 'loading' || this.state === 'menu' || Math.abs(this.surroundings.player.s - this.arriving.s) > SAME_TRAFFIC) this.freshTraffic = true;
    this.autopilot?.begin(direction);
    const { x, z } = road.at(this.arrival.s);
    this.cover(x, z);
    this.breakaway?.restore();
    this.effects?.jump();
    this.vibration.jump();
    this.input.force.jump();
    this.near?.jump();
    this.renderer.mirrors.jump();
    this.sound.jump();
    this.state = 'arriving';
    this.settle();
    if (!stay) this.cameras?.snap();
  }

  /** Call before the view goes to a place on the map. Fog hides the place until the land there has been built. */
  private cover(x: number, z: number): void {
    const { camera, origin } = this;
    const far = Math.hypot(origin.toMapX(camera.position.x) - x, origin.toMapZ(camera.position.z) - z) > JUMP_METRES;
    if (far || !this.world?.built) this.ui.cover();
  }

  private settle(): void {
    const { s, direction, byway, pose } = this.arrival;
    if (pose) {
      this.origin.focus(pose.x, pose.z);
      this.vehicle!.place(pose.x, pose.y, pose.z, 0, 0, undefined, pose.turn);
      return;
    }
    const road = byway ?? this.section!.road;
    const lane = this.arrival.d ?? (byway ? 0 : PHYSICS.autopilot.laneCenter * direction);
    const p = road.offset(s, lane);
    const h = road.at(s).heading;
    this.origin.focus(p.x, p.z);
    this.vehicle!.place(p.x, p.y, p.z, direction > 0 ? h : h + Math.PI, 0, (back) => road.offset(clamp(s - back * direction, 0, road.length), lane));
  }

  /** Back on the road, in the lane, at the nearest point, facing the way it was driven before things went wrong, and with the hazard lights off. What blocks the road there is gone. */
  reset(): void {
    this.signals.begin();
    this.clearsRoad = true;
    const again = this.modes.putBack();
    const { byway, s, way } = this.here;
    const { x, z } = this.vehicle!.object.position;
    const trail = again ? null : this.trailside.back(this.origin.toMapX(x), this.origin.toMapZ(z));
    if (again) this.goTo(again.s, again.direction, false, again.d, this.section!.byways.find(({ id }) => id === again.byway) ?? null);
    else if (trail) this.goTo(trail.pose?.s ?? trail.s, trail.pose?.way ?? 1, false, undefined, trail.trail, trail.pose ?? undefined);
    else if (byway) this.goTo(s, this.along && this.along.byway === byway ? this.along.way : way, false, undefined, byway);
    else this.goTo(this.where().s, this.course);
  }

  /** To the next landmark ahead of the car, or back to the last one it passed, facing the same way as before. */
  private hop(step: 1 | -1): void {
    if (this.task) {
      this.ui.toast('Not now. Choose another place in the menu, and this drive is over.');
      return;
    }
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
    this.setOut(approach(l, direction), direction);
    this.ui.toast(l.name);
  }

  /** Where the vehicle is put down, as a place on the highway: for the traffic there. */
  private get arriving(): { s: number; direction: 1 | -1 } {
    const { s, direction, byway } = this.arrival;
    if (!byway) return { s, direction };
    const { x, z } = byway.at(s);
    return { s: this.section!.road.nearest(x, z).s, direction };
  }

  /** The road that the car is on, or else the nearest one, and where on it. */
  private get here(): OnARoad & { way: 1 | -1; onRoad: boolean } {
    const v = this.vehicle!;
    const on = this.section!.roadAt(this.origin.toMapX(v.object.position.x), this.origin.toMapZ(v.object.position.z));
    const p = on.road.at(on.s);
    const fwd = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
    return { ...on, way: fwd.x * p.tx + fwd.z * p.tz >= 0 ? 1 : -1, onRoad: on.beyond < 0.5 && Math.abs(v.object.position.y - on.road.height(on.s, on.d)) < 3 };
  }

  /** Where the car is on the route. */
  where(road: RoadPath = this.section!.road): { s: number; d: number; direction: 1 | -1; onRoad: boolean } {
    const v = this.vehicle!;
    const at = road.nearest(this.origin.toMapX(v.object.position.x), this.origin.toMapZ(v.object.position.z));
    const p = road.at(at.s);
    const fwd = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
    const beside = Math.abs(at.d) < road.edge(at.s, at.d) + 0.5;
    const level = beside && Math.abs(v.object.position.y - road.height(at.s, at.d)) < 3; // not in the canyon under a bridge
    return { s: at.s, d: at.d, direction: fwd.x * p.tx + fwd.z * p.tz >= 0 ? 1 : -1, onRoad: level };
  }

  /** The vehicle is under a bridge, where no rain falls on its windows. */
  private get sheltered(): boolean {
    const { vehicle, section, origin } = this;
    if (!vehicle || !section || this.conditions.now.rain <= 0) return false;
    const { x, y, z } = vehicle.object.position;
    return deckAbove(section.road, origin.toMapX(x), y, origin.toMapZ(z)) !== null;
  }

  /** The player has been put down on the road. Close to the last place all go on as they did, except whoever would be in the way. */
  private meetTraffic(): void {
    const { arriving: { s, direction }, vehicle, section } = this;
    if (this.freshTraffic) this.traffic?.begin(s, direction);
    else {
      const { x, z } = section!.road.at(s - (direction * vehicle!.room) / 2);
      const wrecks = this.clearsRoad ? CLEARED + (this.traffic?.clearQueue(s, direction) ?? 0) : 0; // one of them may be what the queue stands behind
      this.near?.makeRoom(x, z, vehicle!.room / 2 + ROOM, wrecks);
    }
    this.freshTraffic = this.clearsRoad = false;
  }

  /** Who or what is right ahead of the player in his lane. Beside the road nothing is in his way. */
  private get ahead(): Ahead | null {
    const { s, d, direction } = this.where();
    if (!this.traffic || Math.abs(d) > IN_LANE) return null;
    return this.traffic.ahead(s + direction * this.vehicle!.handling.nose, d, direction, NEAR);
  }

  /** What the other drivers have to know. */
  private lookAround(dt: number): void {
    this.traffic?.look(dt, this.surroundings.look(this.section!.road, this.origin, this.conditions, this.vehicle!, this.camera));
  }

  /** What the player's vehicle has hit since the last frame, and how it scrapes along something. */
  get crashes(): Crashes | null {
    return this.near?.crashes ?? null;
  }

  /** What those around the player have hit without him since the last frame. */
  get otherBlows(): OtherBlows | null {
    return this.near?.others ?? null;
  }

  /** Nobody is ahead whom the high beams would dazzle. */
  private nobodyDazzled(dt: number): boolean {
    const { vehicle, world, traffic, origin } = this;
    if (!vehicle || !world || !traffic || vehicle.outside.headlights === 'off') return true;
    const { position: { x, y, z }, quaternion } = vehicle.object;
    forward.set(0, 0, 1).applyQuaternion(quaternion).setY(0).normalize();
    return this.dazzled.alone(dt, traffic.vehicles, origin.toMapX(x), y, origin.toMapZ(z), forward.x, forward.z, world.ctx.ground);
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
    this.stones?.update(x, z);
    this.faces?.update(v.bodies);
    if (this.state === 'arriving') {
      physics.step(); // new ground only counts after a step
      if (solid) {
        this.settle();
        this.lookAround(0);
        this.meetTraffic();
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
      if (alone) {
        const { road, way } = this.here;
        this.autopilot = this.pilotOf(road);
        this.autopilot.direction = way;
      }
      const f = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
      this.autopilot.look(dt, this.conditions, v.object.position.y, v.speed, v.outside.headlights);
      this.autopilot.drive(x, z, Math.atan2(f.x, -f.z), v.speed, c);
      if (alone) Object.assign(c, { throttle: 0, retarder: 0, brake: v.handling.manner.alone });
    }
    // at the end of a smaller road it goes on standing on the brakes, or an automatic car would creep on
    const ends = this.autodrive && Math.abs(v.speed) < STANDS && this.autopilot!.road instanceof Byway && this.autopilot!.arrived(x, z);
    if (ends && !this.atEnd) this.ui.toast('Auto-drive has come to the end of this road. Steer or brake to take over.');
    this.atEnd = ends;
    if (this.autodrive && (ends || this.autopilot!.waits) && !v.upset) this.standstill.begin(); // beside its lane it stands for a reason, and the player is told
    else this.standstill.update(dt, v.speed, this.autodrive ? this.autopilot!.ahead : Math.abs(v.speed) < STANDS ? this.ahead : null, this.autodrive, v.upset);
    if (this.standstill.givesUp) this.setAutodrive(false, 'Auto-drive has stopped');
    const { traffic, near } = this;
    near?.look(dt, v);
    this.lookAround(dt);
    this.spare = Math.min(this.spare + dt, PHYSICS.world.maxFrameSeconds);
    while (this.spare >= physics.dt) {
      this.spare -= physics.dt;
      near?.before(v);
      v.tick(physics.dt, c);
      traffic?.tick(physics.dt);
      near?.tick(v, physics.dt);
      physics.step();
      catchFallen(v.joined, physics, this.world!.ctx.ground);
      v.afterStep();
      near?.afterStep(v, physics.dt);
      this.breakaway?.tick(v);
    }
    v.present(this.spare / physics.dt, dt);
    this.breakaway?.present(this.spare / physics.dt);
    traffic?.present(this.spare / physics.dt);
    near?.present(this.spare / physics.dt, dt);
    // move the origin between frames, when nothing is halfway through a step
    if (this.origin.focus(this.origin.toMapX(v.object.position.x), this.origin.toMapZ(v.object.position.z))) v.present(this.spare / physics.dt, 0);
    const { x: px, y: py, z: pz } = v.object.position;
    if (!v.bodies[0]!.rigid.isEnabled() || !Number.isFinite(px + py + pz)) this.goTo(this.arrival.s, this.arrival.direction, false, undefined, this.arrival.byway); // should never happen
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
    this.coverStandstill(); // a menu may have been closed since the last frame
    this.input.menu = this.ui.menu;
    this.input.driving = this.state === 'driving' && !this.ui.blocking;
    this.input.rolling = Math.abs(this.vehicle?.speed ?? 0) > STANDS;
    this.input.poll(dt);
    this.ui.update(dt);
    // no key arrives any more, gamepads fall silent behind another window, and nobody can steer blind. Auto-drive may go on
    if (this.input.away && this.state === 'driving' && !this.ui.blocking && !this.autodrive) this.pause();
    const running = !this.ui.blocking || this.state === 'arriving';
    if (running) {
      this.conditions.update(dt);
      this.simulate(dt);
    }
    if (this.vehicle) this.conditions.here = { x: this.origin.toMapX(this.vehicle.object.position.x), z: this.origin.toMapZ(this.vehicle.object.position.z) };
    if (this.vehicle) {
      this.outdoors.update(running ? dt : 0, this.conditions, this.vehicle, this.nobodyDazzled(running ? dt : 0));
      this.signals.hold(this.autodrive ? this.autopilot!.signal : 'off');
      if (this.signals.update(running ? dt : 0, this.vehicle) && !this.arrowsShow) this.ui.toast('Turn signal off');
      this.vehicle.outside.horn = this.input.horn;
    }
    this.softShadow?.update();
    if (this.vehicle) this.effects?.update(this.vehicle, running ? dt : 0, this.traffic?.vehicles);
    if (this.cameras) this.cameras.choosing = this.ui.choosing;
    if (this.crashes) for (const { push, deltaV } of this.crashes.blows) this.cameras?.shake(push, deltaV);
    this.cameras?.update(running || this.cameras.seated ? dt : 0, this.vehicle); // the controls screen shows a view that one can turn
    const view = this.cameras?.mode;
    this.vehicle?.seenFrom(this.camera, this.ui.choosing || (view !== 'seat' && view !== 'hood') ? 'outside' : view);
    if (this.world) {
      this.world.clearing = view === 'orbit' && !this.ui.choosing;
      this.world.vehicle = this.vehicle;
      this.world.traffic = this.traffic?.vehicles ?? [];
      this.world.expectsTraffic = !!this.traffic && this.traffic.level !== 'none';
    }
    this.input.endFrame();
    const driven = this.state === 'driving' && !this.ui.blocking;
    if (driven) this.explainAround(dt);
    this.awake.update(dt, driven);
    if (driven && this.vehicle && this.section && this.input.force.motor === 'ready') {
      const [left, right] = this.markers.update(this.section.road, this.vehicle);
      if (left || right) this.input.force.thump((left ? 1 : -1) * PHYSICS.rim.shakes.marker);
    }
    this.input.pushBack(dt, driven && !this.autodrive && this.cameras?.mode !== 'fly' ? this.vehicle : null);
    this.vibration.update(dt, driven && this.cameras?.mode !== 'fly' ? this.vehicle : null, this.padInHand);
    this.vehicle?.cockpit?.update(dt, Math.abs(this.vehicle.speed) * MPS_TO_MPH, this.vehicle.dash, this.camera.position);
    this.vehicle?.glass?.wipers?.update(dt, this.vehicle.outside.wipers);
    this.renderer.wetGlass.follow(dt, this.conditions, this.sheltered);
    const wanted = !!this.vehicle && !!this.cameras && this.mirrorSwitch.update(dt, this.vehicle, this.cameras.mode, this.cameras.leaning);
    if (this.vehicle && this.cameras) {
      const { canvas } = this.renderer;
      this.instruments = this.displaySwitch.update(dt, this.vehicle, this.cameras.mode, this.camera, { page: canvas.clientHeight, drawn: canvas.height });
    }
    const { mirrors } = this.renderer;
    mirrors.panels = this.ui.mirrors.show(wanted && !this.ui.blocking);
    mirrors.covered = this.ui.covered;
    if (!this.lost) {
      // many parts of the world show themselves for a few frames at the start, so that they are on the graphics card later. Those have to be painted
      if (!this.renderer.waiting) this.world?.update(this.camera, dt, mirrors.behind(this.camera));
      this.renderer.render(this.scene, this.camera);
      this.coverStandstill();
    }
    if (this.world?.built) this.sound.load();
    const heard = this.listener.update(dt, this);
    if (heard) this.sound.update(dt, heard, driven);
    const advice = this.silence.update(dt, driven && this.sound.heldBack);
    if (advice) this.ui.toast(advice);
    if (driven && this.vehicle) this.watchDrive(dt);
    if (this.vehicle) this.vehicle.noises.length = 0;
    this.near?.crashes.clear();
    this.near?.others.clear();
    this.scriptMs = performance.now() - t0;
    this.frameMs += (this.scriptMs - this.frameMs) * 0.05;
    this.report(dt);
  }

  /** While the shaders of another vehicle are being made nothing is painted, and the old picture stands still. Behind fog the game does so too, and nobody drives blind. */
  private coverStandstill(): void {
    if (this.renderer.waiting && !this.ui.menu && !this.ui.covered) this.ui.cover();
  }

  private get padInHand(): Device | null {
    const { using, away, devices } = this.input;
    if (using !== 'pad' || away) return null;
    return devices.latest?.kind === 'pad' ? devices.latest : devices.list.find((d) => d.kind === 'pad') ?? null;
  }

  /** Only the live loop calls this, with the real milliseconds since the last frame: draws fewer pixels if that is too long, and tells the player what to do if nothing helps. */
  pace(gap: number): void {
    const { pacer, renderer, tooSlow } = this;
    const idle = this.state !== 'driving' || this.ui.blocking || document.hidden || !!this.world?.settling;
    const hiccup = gap > LONG_FRAME && !this.longFrame;
    this.longFrame = gap > LONG_FRAME;
    if (idle || this.input.away) tooSlow.forget(); // nobody would read it
    if (idle || hiccup) {
      pacer.pause();
      return;
    }
    if (pacer.frame(gap, this.scriptMs, renderer.clock.news())) {
      renderer.share = pacer.scale;
      renderer.spare = pacer.spare;
      tooSlow.forget();
    }
    const advice = this.input.away ? null : tooSlow.frame(gap, this.quality);
    if (advice) this.ui.toast(advice);
  }

  /** How the game is doing, in a few words, for the log of the Windows version. */
  get condition(): string {
    const { renderer, pacer, conditions } = this;
    const { memory, programs } = renderer.gl.info;
    const { ms } = renderer.clock;
    const place = this.vehicle && this.section ? Math.round(this.where().s) : '?';
    const doing = [this.ui.blocking && 'menu', this.autodrive && 'auto-drive', this.lost && 'card lost', renderer.waiting && 'waits for shaders', this.world && !this.world.built && 'world not ready'];
    return [this.state, this.quality, `script ${this.frameMs.toFixed(1)} ms`, `card ${ms?.toFixed(1) ?? '?'} ms`, `${renderer.canvas.width}x${renderer.canvas.height}`, `size ${Math.round(pacer.scale * 100)}%`,
      `${programs?.length} shaders`, `${memory.textures} pictures`, `${memory.geometries} shapes`, `place ${place}`, this.cameras?.mode, conditions.weather, `${conditions.clock.toFixed(1)} h`,
      this.input.force.motor, ...doing].filter(Boolean).join(', ');
  }

  /** Tells the name of a smaller road when the player has turned into it, and remembers which way he drives there. */
  private follow({ byway, onRoad, s, way }: { byway: Byway | null; onRoad: boolean; s: number; way: 1 | -1 }): void {
    if (!byway) {
      if (onRoad) this.along = null;
      return;
    }
    if (this.along?.byway !== byway) this.along = { byway, way, told: false };
    const { along, vehicle } = this;
    if (onRoad && vehicle!.speed > 3) along.way = way;
    if (along.told || !onRoad || this.state !== 'driving' || Math.min(s, byway.length - s) < TOLD_AFTER) return;
    along.told = true;
    this.ui.toast(introduce(byway, kindOf(vehicle!.dash)));
  }

  private report(dt: number): void {
    this.hudAt -= dt;
    this.statsAt -= dt;
    if (this.vehicle && this.section && this.hudAt <= 0) {
      this.hudAt = 0.1;
      const road = this.section.road;
      const w = this.where();
      const on = this.here;
      this.follow(on);
      const v = this.vehicle;
      if (this.state === 'driving') this.trailside.look(0.1, v, this.origin, on, this.commands.throttle, this.commands.handbrake || !!this.commands.cable);
      const list = this.landmarks;
      const ahead = w.direction > 0 ? list.find((l) => l.s > w.s + 30) : [...list].reverse().find((l) => l.s < w.s - 30);
      const nearest = list.reduce((a, b) => (Math.abs(b.s - w.s) < Math.abs(a.s - w.s) ? b : a));
      const still = Math.abs(v.speed) < 0.5;
      if (w.onRoad && v.speed > 4.5) this.course = w.direction;
      const ending = !on.byway && (w.direction > 0 ? w.s > road.length - ROAD_ENDS : w.s < ROAD_ENDS);
      const back = this.trailside.hint && placesOf('reset').length ? this.trailside.hint : placesOf('reset').length ? 'Press {reset} to get back on the road' : 'No key for getting back on the road. Give it one in the menu, under Change controls.';
      const elsewhere = placesOf('map').length ? 'press {map} to go somewhere else' : 'choose another place on the map';
      const { stranger } = this.input;
      this.hint = stranger ? notSetUp(stranger) : v.upset ? `${v.hint ? `${v.hint} ` : ''}${back}` : this.autodrive && this.autopilot!.waits ? this.waiting(this.autopilot!) : this.trailside.hint ? back : this.task?.live.hint && !v.hint && !this.standstill.blocked ? this.task.live.hint
        : !on.onRoad && still ? back
        : ending && still ? `The road is closed here: ${v.tail > TURNS_ROUND ? '' : 'turn around, or '}${elsewhere}.`
        : this.standstill.blocked ? `The road is blocked. ${this.autodrive ? 'Steer to take over' : 'Drive around it'}${placesOf('reset').length ? ', or press {reset} to clear it' : ''}.` : v.hint;
      const here = {
        x: this.origin.toMapX(v.object.position.x), z: this.origin.toMapZ(v.object.position.z), s: w.s, direction: w.direction,
        place: on.byway ? on.byway.name : Math.abs(nearest.s - w.s) < AT_PLACE ? nearest.name : `Near ${nearest.name}`, postmile: on.byway ? NaN : road.value('postmile', w.s),
        next: ahead && !on.byway ? { name: ahead.name, miles: Math.abs(ahead.s - w.s) / METRES_PER_MILE } : null, clock: this.conditions.clock,
      };
      const { task } = this;
      const limitMph = task?.live.mph ?? on.road.nearestValue('limit', on.s);
      this.tooFast = tooFast(Math.abs(v.speed) * MPS_TO_MPH, limitMph, this.tooFast);
      this.ui.hud({
        ...here, task: task && { ...task.live, goal: task.goal }, limitMph, tooFast: this.tooFast, autodrive: this.autodrive, course: on.byway ? towards(forward.set(0, 0, 1).applyQuaternion(v.object.quaternion)) : course(this.section.manifest.direction, w.direction),
        byway: on.byway && { height: on.road.at(on.s).y, heading: on.road.at(on.s).heading + (on.way > 0 ? 0 : Math.PI) },
        view: this.cameras?.mode ?? 'chase', instruments: this.instruments, cabin: this.displaySwitch.cabin,
        eye: { x: this.origin.toMapX(this.camera.position.x), z: this.origin.toMapZ(this.camera.position.z) },
        altitude: this.camera.position.y, hint: this.hint, built: !!this.world?.built && !this.lost && !this.renderer.waiting,
        dark: dimming(this.conditions.lux(v.object.position.y)),
      });
      const fwd = forward.set(0, 0, 1).applyQuaternion(v.object.quaternion);
      if (v.cockpit) {
        v.cockpit.guide(this.section, { ...here, ...(on.byway ? { road: on.byway, s: on.s, direction: on.way } : {}), heading: Math.atan2(fwd.x, -fwd.z) });
        v.cockpit.tooFast = this.tooFast;
      }
    }
    if (this.vehicle) this.ui.gauges(dt, Math.abs(this.vehicle.speed) * MPS_TO_MPH, this.vehicle.dash);
    if (this.statsAt <= 0) {
      this.statsAt = 0.5;
      const i = this.renderer.gl.info;
      const m = this.section?.stats;
      const { ms, parts } = this.renderer.clock;
      this.ui.stats(this.showStats && m
        ? `${(1 / Math.max(dt, 1e-3)).toFixed(0)} fps  ${this.frameMs.toFixed(1)} ms CPU  ${ms === null ? '?' : ms.toFixed(1)} ms GPU  ${Math.round(this.pacer.scale * 100)}% size\n`
          + `${ms === null ? '' : `GPU: ${[...parts].map(([name, took]) => `${name} ${took.toFixed(1)}`).join('  ')}\n`}`
          + `${i.render.calls} draws  ${(i.render.triangles / 1e6).toFixed(2)} M triangles  ${this.world?.terrain.drawnTiles ?? 0} tiles drawn  ${m.packs} map packs  ${m.loading} loading\n${this.whereabouts}\n${this.vehicle!.details().join('\n')}`
        : null);
    }
  }

  /** What auto-drive says while it stands beside its lane. */
  private waiting({ waits, waited }: Autopilot): string {
    const instead = placesOf('reset').length ? 'press {reset} to start in your lane' : '';
    if (waits === 'way') return `Something is in the way. Steer to take over${instead && `, or ${instead}`}.`;
    return `Waiting for a gap${waited > LONG_WAIT && instead ? `. Or ${instead}.` : ''}`;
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

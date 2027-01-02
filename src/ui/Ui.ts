/**
 * Everything drawn as HTML over the picture.
 *
 * This file decides what is on screen and where the keyboard goes. What each screen looks like is in
 * its own file: LoadingScreen, StartScreen, DrivingDisplay, map/RouteMap, HelpPanel, controls/ControlsPanel, ErrorScreen.
 */
import type { CameraMode } from '../cameras/CameraRig';
import type { PaceName, WeatherName } from '../config/conditions';
import type { Action } from '../config/controls';
import type { QualityName } from '../config/graphics';
import type { TrafficLevel } from '../config/traffic';
import { recall, remember } from '../core/remember';
import type { Cabin } from '../game/DisplaySwitch';
import type { Device } from '../input/Devices';
import type { Input } from '../input/Input';
import type { MapSection } from '../map/MapSection';
import type { Catalog, Compass } from '../map/types';
import type { Modes } from '../modes/Modes';
import type { Live, Result, TaskMode } from '../modes/types';
import { is4x4, type VehicleId } from '../vehicles/catalog';
import type { Dash, VehicleKind } from '../vehicles/Vehicle';
import { Arrangement } from './Arrangement';
import { ControlsPanel } from './controls/ControlsPanel';
import { Departure } from './Departure';
import { DrivingDisplay } from './DrivingDisplay';
import { el } from './dom';
import { Fog } from './Fog';
import { HelpPanel } from './HelpPanel';
import { LoadingScreen } from './LoadingScreen';
import { MirrorFrames } from './MirrorFrames';
import { PadMenu } from './PadMenu';
import { QuietPointer } from './QuietPointer';
import { codesOf } from './prompts';
import { RouteMap } from './map/RouteMap';
import { ResultPanel } from './ResultPanel';
import { StartScreen, type Around, type WayOut } from './StartScreen';
import { WheelNews } from './WheelNews';
import { WheelSwitches } from './WheelSwitches';
import type { Loudness } from './SoundPicker';
import { PACE_TEXTS, type Outside } from './TimePicker';
import { Toasts } from './Toasts';
import { enter, focused } from './walk';
import { WEATHER_TEXTS } from './WeatherPicker';

export interface UiCallbacks {
  /** Start (or restart) driving at a landmark. `direction` is +1 along the route, -1 back. */
  start(options: { landmark: string; direction: 1 | -1 }): void;
  /** Begins a delivery or a lesson. Its vehicle is there. */
  task(mode: TaskMode, id: string): void;
  resume(): void;
  /** Teleport to a distance along the route, metres (from the route map), facing south (+1) or north (-1). */
  jump(s: number, direction: 1 | -1): void;
  setQuality(quality: QualityName): void;
  /** Brings another vehicle. Tells which one is there when that is done: the old one if the new one could not be loaded. */
  setVehicle(vehicle: VehicleId): Promise<VehicleId>;
  /** The time of day in hours, how fast the clock runs from now on, and the weather. In the middle of a drive that comes when the drive goes on; all else is there at once. */
  setTime(hours: number): void;
  setPace(pace: PaceName): void;
  setWeather(weather: WeatherName): void;
  /** How many others are on the road, from now on. */
  setTraffic(level: TrafficLevel): void;
  /** The slider for the volume, 0 to 1; and the switch for all sound. */
  setVolume(volume: number): void;
  setSound(on: boolean): void;
  /** Shows the view from the driver's seat behind the controls screen, or what was there before. Tells whether that can be seen now. */
  seat(on: boolean): boolean;
}

/** What the signs of the driving display say. The car's instruments get their readings through Ui.gauges(), and more often. */
export interface HudState {
  /** The speed limit, or null where nobody has put up a sign: on trails. */
  limitMph: number | null;
  /** The vehicle is clearly faster than that. */
  tooFast: boolean;
  /** Nearest named place, or the name of the smaller road, and the Caltrans postmile. Only the highway has those: NaN elsewhere. */
  place: string;
  postmile: number;
  next: { name: string; miles: number } | null;
  /** The delivery, the lesson or the trail that goes on, and the place on the map where it goes to. */
  task: (Live & { goal: { x: number; z: number } }) | null;
  autodrive: boolean;
  view: CameraMode;
  /** Whether speed, gears, gauges and warning lamps are on the screen. */
  instruments: boolean;
  /** What is behind all this in the picture from the driver's seat. */
  cabin: Cabin;
  /** Distance along the route in metres, and direction of travel: +1 along it, -1 back. */
  s: number;
  direction: 1 | -1;
  course: Compass;
  /** On one of the smaller roads: how high that is there, metres, and which way it goes, radians. `s` and `direction` are those of the nearest place on the highway. */
  byway: { height: number; heading: number } | null;
  /** Where the car is on the map, which can be far from the road. */
  x: number;
  z: number;
  /** Where the camera is on the map, which can be far from the car. */
  eye: { x: number; z: number };
  /** Its height above the sea, metres. */
  altitude: number;
  hint: string | null;
  /** The land, road and plants close by have been built, not just downloaded. */
  built: boolean;
  /** How dark it is outside, 0 by day and 1 at night: nothing on the screen should dazzle then. */
  dark: number;
}

/** The pages of the help panel that are about one kind of vehicle. */
const ABOUT: Partial<Record<VehicleKind, string>> = { truck: 'Truck', '4x4': 'Off-Road' };
/** Fog hides the scenery while a new picture quality is built, seconds. */
const REBUILD_SECONDS = 1.6;
/** Arrow keys can run through the quality choices; only the one they stop on is built. */
const QUALITY_DELAY_MS = 300;
const DOWNLOAD_CHECK_MS = 2000;

export class Ui {
  private screen: 'loading' | 'start' | 'driving' | 'paused' = 'loading';
  private panel: 'map' | 'help' | 'controls' | 'result' | null = null;
  /** The controls screen was opened from the help panel, and goes back there. */
  private overHelp = false;
  /** The controls screen shows the view from the driver's seat. */
  private seated = false;
  /** The help panel has been opened at the page about these. */
  private readonly explained = new Set<VehicleKind>();
  private readonly canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  private readonly fog: Fog;
  private readonly loading: LoadingScreen;
  private readonly display: DrivingDisplay;
  private readonly toasts = new Toasts();
  private readonly pointer = new QuietPointer();
  private readonly arrangement: Arrangement;
  /** The truck's mirrors. */
  readonly mirrors = new MirrorFrames();
  private readonly statsBox = el('pre', { class: 'stats', hidden: true });
  private built: { section: MapSection; start: StartScreen; map: RouteMap; help: HelpPanel; controls: ControlsPanel; result: ResultPanel } | null = null;
  private modes: Modes | null = null;
  /** How the last delivery or lesson went. */
  private outcome: Result | null = null;
  private readonly padMenu: PadMenu;
  private readonly wheelSwitches: WheelSwitches;
  private last: HudState | null = null;
  /** How far everything on the screen is dimmed, 0 to 1. */
  private dark = NaN;
  /** Had the keyboard before a panel opened, and gets it back afterwards. */
  private focusBefore: HTMLElement | null = null;
  private readonly departure = new Departure<VehicleId>();
  /** Another weather was chosen in the pause menu, and the player is to be told when it sets out. */
  private forecast = false;
  private qualityTimer = 0;
  private downloadWarning: string | null = null;
  private downloadCheckAt = 0;
  /** When a download was last found to have failed, by performance.now(). */
  private downloadFailedAt = 0;

  /** `outside` is what the menu shows of time and weather, `around` of the traffic, and `loudness` of the sound. Only the game changes them. */
  constructor(
    readonly host: HTMLElement, readonly callbacks: UiCallbacks, readonly quality: QualityName, readonly vehicle: VehicleId, private readonly input: Input,
    private readonly outside: Outside, private readonly around: Around, private readonly loudness: Loudness,
  ) {
    this.fog = new Fog(host.querySelector('.fog')!);
    this.loading = new LoadingScreen(host.querySelector('.loading')!);
    this.display = new DrivingDisplay({ map: () => this.toggleMap(), help: () => this.toggleHelp(), menu: () => this.showMenu() });
    this.display.root.append(...this.mirrors.housings);
    this.arrangement = new Arrangement(this.display, this.toasts.root);
    host.append(this.statsBox, this.display.root, this.toasts.root); // the statistics lie behind the menus
    this.padMenu = new PadMenu(this, host, input.devices);
    this.wheelSwitches = new WheelSwitches(input, (text) => this.toast(text));
    window.addEventListener('keydown', (e) => this.menuKey(e), { capture: true });
    // whoever comes back to the window can go on with the keyboard at once, and a button on the gamepad brings them back as well
    window.addEventListener('focus', () => this.takeFocus());
    input.events.on('back', () => this.takeFocus());
    // so does a click into the picture, but while a menu is open the keyboard stays with that
    this.canvas.addEventListener('focus', () => { if (this.blocking) this.takeFocus(); });
    // Space or Enter on a focused button presses that button; it must not pull the handbrake as well
    host.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation();
    });
  }

  /** Fog hides the whole view at the moment. */
  get covered(): boolean {
    return this.fog.up;
  }

  /** Loading progress 0..1. */
  progress(fraction: number, what: string): void {
    this.loading.progress(fraction, what);
  }

  /** The map is loaded: offer the start menu. */
  ready(section: MapSection, catalog: Catalog, modes: Modes): void {
    const start = new StartScreen(section, catalog, this.quality, this.vehicle, {
      drive: () => {
        if (start.mode === 'free') this.leave('drive', () => this.callbacks.start({ landmark: start.place, direction: start.direction }));
        else this.begin(start.mode, start.task);
      },
      mode: (mode) => remember('mode', mode),
      resume: () => this.resume(),
      map: () => this.toggleMap(),
      controls: () => this.toggleControls(),
      help: () => this.toggleHelp(),
      quality: (name) => this.changeQuality(name),
      vehicle: (id) => {
        const { chosen } = modes;
        if (chosen) start.look(id, chosen.vehicle);
        else this.changeVehicle(id);
      },
      time: (hours) => this.changeOutside(() => this.callbacks.setTime(hours), 'time', hours.toFixed(3)),
      pace: (name) => {
        this.changeOutside(() => this.callbacks.setPace(name), 'pace', name);
        this.toast(PACE_TEXTS[name].says); // the clock stands still in the menus, so nobody would see what has changed
      },
      weather: (name) => {
        this.changeOutside(() => this.callbacks.setWeather(name), 'weather', name);
        this.forecast = true;
      },
      traffic: (level) => this.changeOutside(() => this.callbacks.setTraffic(level), 'traffic', level),
      say: (text) => this.toast(text),
      volume: (volume) => this.callbacks.setVolume(volume),
      sound: (on) => this.callbacks.setSound(on),
    }, this.loudness, modes, new WheelNews(this.input, () => this.toggleControls()));
    this.modes = modes;
    const map = new RouteMap(section, {
      visit: (landmark) => this.driveTo(landmark.id),
      turnOff: (byway) => this.driveTo(byway),
      jump: (s) => this.jumpTo(s),
      approach: (s0, s1) => this.jumpTo(this.direction > 0 ? s0 : s1),
      close: () => this.toggleMap(),
    });
    const help = new HelpPanel(section.manifest.attribution, { close: () => this.toggleHelp(), controls: () => this.toggleControls() });
    const controls = new ControlsPanel(this.input, this.canvas, {
      close: () => this.toggleControls(),
      seat: (on) => (this.seated = this.callbacks.seat(on)),
    });
    const result = new ResultPanel({
      again: () => this.begin(this.outcome!.mode, this.outcome!.id),
      next: () => this.begin(this.outcome!.mode, this.outcome!.next!.id),
      menu: () => this.show('paused', null),
      close: () => this.show('driving', null),
    });
    this.built = { section, start, map, help, controls, result };
    this.toasts.root.before(start.root, map.root, help.root, controls.root, result.root);
    const mode = recall('mode');
    if ((mode === 'offroad' && modes.trails.length && is4x4(this.vehicle)) || (mode === 'delivery' && modes.jobs.length) || (mode === 'school' && modes.lessons.length)) start.turnTo(mode);
    this.loading.remove();
    this.show('start', null);
  }

  /** Sets off with a delivery or a lesson, in the vehicle that it needs. */
  private begin(mode: TaskMode, id: string): void {
    const { start } = this.built!;
    if (this.panel) this.show('paused', null); // the menu says what we are waiting for
    start.turnTo(mode, id);
    const own = mode === 'offroad' ? null : this.modes!.vehicleFor(mode, id);
    if (own) this.changeVehicle(own);
    else if (!is4x4(start.vehicle)) this.changeVehicle('suv');
    this.leave('drive', () => {
      this.callbacks.task(mode, id);
      this.playing();
    });
  }

  /** A delivery or a lesson is over. */
  result(result: Result): void {
    this.outcome = result;
    this.show('driving', 'result');
  }

  /** The player still looks at how it went. */
  get showsResult(): boolean {
    return this.panel === 'result';
  }

  /** Start or resume pressed: put the menus away. The fog stays until the land around the car has arrived. */
  playing(): void {
    this.show('driving', null);
  }

  /** The view is about to go somewhere else: hides it until the land around the car has been built there. */
  cover(): void {
    this.fog.raise();
    this.refresh();
  }

  /** Called about ten times a second with the car's state. */
  hud(state: HudState): void {
    this.last = state;
    if (!this.built) return;
    const { section, map, start } = this.built;
    const trouble = this.checkDownloads(section);
    if (this.fog.watch(section, state, trouble)) {
      this.refresh();
      map.prepare();
    }
    this.dim(state.dark);
    this.display.update(state, trouble);
    this.arrange();
    if (this.screen !== 'driving') start.show(this.outside, this.around);
    map.update(state);
  }

  /** Called at every frame, right after what is plugged in has been read: gamepads work the menus, too. */
  update(dt: number): void {
    this.padMenu.update(dt);
    this.pointer.update(dt, !this.blocking);
    if (this.panel === 'controls') this.built!.controls.update(dt);
  }

  /** Called at every frame, right after it has been drawn, with what moves fast: the car's speed and the rest of its dashboard. */
  gauges(dt: number, speedMph: number, dash: Dash): void {
    if (!this.blocking) {
      this.display.gauges(dt, speedMph, dash, this.input.asks);
      this.wheelSwitches.update(dt, !this.toasts.shown);
    }
    this.built?.controls.paint();
  }

  /** The pause key or button: opens the menu, or closes it again. From a panel it goes back to what is under it. */
  showMenu(): void {
    if (this.panel) this.back();
    else if (this.screen === 'driving') {
      this.toasts.hide(); // it may lie where the menu comes up
      this.show('paused', null);
      if (this.input.stranger) this.built!.start.focusControls(); // that is what the player has just been told to choose
    } else if (this.screen === 'paused') this.resume();
  }

  toggleMap(): void {
    if (this.built) this.show(this.screen, this.panel === 'map' ? null : 'map');
  }

  toggleHelp(): void {
    if (this.built) this.show(this.screen, this.panel === 'help' ? null : 'help');
  }

  private toggleControls(): void {
    if (this.panel === 'controls') this.show(this.screen, this.overHelp ? 'help' : null);
    else this.show(this.screen, 'controls');
  }

  /** A menu, the map, help or the controls screen is open. */
  get menu(): boolean {
    return this.screen !== 'driving' || this.panel !== null;
  }

  /** The start screen or the menu lies on top, and its switch shows whether the sound is on. */
  get showsSound(): boolean {
    return this.screen !== 'driving' && this.panel === null;
  }

  /** A menu, the map, help or fog covers the game, so driving keys should be ignored. */
  get blocking(): boolean {
    return this.menu || this.fog.up;
  }

  /** The controls screen waits for a new key or button, or a result has only just come up in front of somebody who still drives: nothing else may react to one. */
  get listening(): boolean {
    const { panel, built } = this;
    return (panel === 'controls' && built!.controls.listening) || (panel === 'result' && built!.result.isNew);
  }

  /** A steering wheel is being set up there. */
  get settingUp(): boolean {
    return this.panel === 'controls' && this.built!.controls.settingUp;
  }

  /** There is a picture in which one can look around. */
  get looking(): boolean {
    return this.panel === 'controls' && this.built!.controls.looking;
  }

  ignores(device: Device, part: string): boolean {
    return this.panel === 'controls' && this.built!.controls.ignores(device, part);
  }

  /** The menu or panel that lies on top, for whoever walks over it with a gamepad. */
  get top(): HTMLElement | null {
    if (!this.built || !this.menu) return null;
    return this.built[this.panel ?? 'start'].root;
  }

  /** To the next or the previous page of the panel that is open. */
  turn(way: 1 | -1): void {
    if (this.panel === 'help' || this.panel === 'controls') this.built![this.panel].turn(way);
  }

  /** The player has not driven off yet and may be choosing a vehicle. */
  get choosing(): boolean {
    return this.screen === 'start' && !this.seated;
  }

  /** `aboutView`: that is about the view that the player has at the moment, and goes when he takes another one. */
  toast(text: string, aboutView = false): void {
    this.toasts.show(text, aboutView);
    this.arrange();
  }

  /** The player takes another view. Tells whether a message about the old one was still there. */
  leaveView(): boolean {
    return this.toasts.leaveView();
  }

  stats(text: string | null): void {
    this.statsBox.hidden = text === null;
    if (text !== null) this.statsBox.textContent = text;
  }

  /** The way the car will face after a jump: as it is now, or as chosen on the start screen before the first drive. */
  private get direction(): 1 | -1 {
    if (this.screen === 'start') return this.built!.start.direction;
    return this.last?.direction ?? 1;
  }

  private resume(): void {
    this.leave('resume', () => {
      this.callbacks.resume();
      const { weather, coming } = this.outside;
      if (this.forecast && coming) this.toast(WEATHER_TEXTS[weather].comes);
      this.forecast = false;
    });
  }

  /** `landmark` is the id of a landmark, or of one of the smaller roads. */
  private driveTo(landmark: string): void {
    const { direction } = this;
    this.leave('drive', () => this.callbacks.start({ landmark, direction }));
  }

  private jumpTo(s: number): void {
    const { direction } = this;
    this.leave('drive', () => {
      this.callbacks.jump(s, direction);
      this.playing();
    });
  }

  /** From the menus to the road: the game answers with playing(). A vehicle that was just chosen has to be there first. */
  private leave(way: WayOut, go: () => void): void {
    const { start } = this.built!;
    if (way === 'resume') start.keep();
    else if (start.looks) this.changeVehicle(start.vehicle);
    if (this.departure.go(go)) return;
    if (this.panel) this.show(this.screen, null); // a place was picked on the map: the menu under it says what we are waiting for
    start.wait(way);
  }

  /** Remembers the choice and rebuilds the scenery behind fog. */
  private changeQuality(name: QualityName): void {
    remember('quality', name);
    this.fog.raise(REBUILD_SECONDS);
    clearTimeout(this.qualityTimer);
    this.qualityTimer = window.setTimeout(() => this.callbacks.setQuality(name), QUALITY_DELAY_MS);
  }

  /** The game goes on showing the old vehicle until the new one has been loaded. */
  private changeVehicle(id: VehicleId): void {
    const { start } = this.built!;
    start.expect(id);
    this.departure.expect(this.callbacks.setVehicle(id), (there) => {
      if (!start.borrowed) remember('vehicle', there);
      start.arrived(there);
      return there === id;
    });
  }

  /** The menu shows at once what was chosen of time, weather and traffic. */
  private changeOutside(change: () => void, choice: 'time' | 'pace' | 'weather' | 'traffic', value: string): void {
    change();
    remember(choice, value);
    this.built!.start.show(this.outside, this.around);
  }

  /** Lost map downloads are retried by themselves; this tells the player why the land ahead is missing. */
  private checkDownloads(section: MapSection): string | null {
    const now = performance.now();
    if (now > this.downloadCheckAt) {
      this.downloadCheckAt = now + DOWNLOAD_CHECK_MS;
      const { failed, loading } = section.stats;
      if (failed) this.downloadFailedAt = now;
      // what has failed counts as loading while it is tried again: the trouble is only over when something has arrived
      const again = loading > 0 && section.lastNews < this.downloadFailedAt;
      this.downloadWarning = failed || again ? 'The map is not downloading. Check your internet connection.' : null;
    }
    return this.downloadWarning;
  }

  /** Keys while a menu is open, wherever the focus is: a new key for the controls screen, or Escape, M and H. Runs before the game hears them. */
  private menuKey(e: KeyboardEvent): void {
    if (this.screen === 'loading' || !this.menu || !e.isTrusted) return; // PadMenu makes up keys as well
    if (!this.takes(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  private takes(e: KeyboardEvent): boolean {
    if (this.panel === 'controls' && this.built!.controls.takes(e)) return true;
    if (this.panel === 'result' && (this.listening || (e.repeat && /^(Space|.*Enter)$/.test(e.code)))) return true; // a key that is held since before would press a button as well
    this.input.use('keys');
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false;
    const is = (action: Action) => codesOf(action).includes(e.code);
    if (is('map')) this.toggleMap();
    else if (is('help')) this.toggleHelp();
    else if (is('pause')) this.back();
    else if (is('sound')) this.callbacks.setSound(this.loudness.silent);
    else return false;
    return true;
  }

  /** Gamepads whose buttons nobody knows, and such wheels, are good for the menus as well. From then on the page names their buttons. */
  use({ kind }: Device): void {
    this.input.use(kind);
  }

  /** One step back: out of a panel, or from the menu to the road. */
  back(): void {
    if (this.panel === 'controls') {
      if (!this.built!.controls.back()) this.toggleControls();
    } else if (this.panel) this.show(this.screen, null);
    else if (this.screen === 'paused') this.resume();
  }

  /** The one place that changes what is on screen. */
  private show(screen: Ui['screen'], panel: Ui['panel']): void {
    if (!this.built) return;
    const { start, map, help, controls, result } = this.built;
    const screenBefore = this.screen;
    const panelBefore = this.panel;
    if (panel && !panelBefore) {
      this.focusBefore = document.activeElement as HTMLElement | null;
      this.toasts.hide(); // in a small window it would lie on top
      this.departure.stay(); // whoever opens a panel no longer wants to drive off at once
      start.wait(null);
    }
    this.screen = screen;
    this.panel = panel;
    if (panel === 'controls' && panelBefore !== 'controls') this.overHelp = panelBefore === 'help';
    if (panel !== 'map') map.close();
    if (panel !== 'help') help.close();
    if (panel !== 'controls') controls.close();
    if (panel !== 'result') result.close();
    this.refresh();

    if (screen !== screenBefore) {
      if (screen === 'driving') {
        if (start.borrowed) remember('vehicle', start.vehicle);
        start.close();
      } else {
        start.show(this.outside, this.around);
        start.open(screen === 'paused');
      }
    }
    if (panel === 'result') result.open(this.outcome!);
    else if (panel === 'map' && panelBefore !== 'map') map.open();
    else if (panel === 'help' && panelBefore !== 'help') {
      // whoever drives the truck or a 4x4 for the first time should first read what is different
      const { vehicle } = this.display;
      const first = screen === 'driving' && vehicle && !this.explained.has(vehicle) ? ABOUT[vehicle] : undefined;
      if (first) this.explained.add(vehicle!);
      help.open(first, panelBefore === 'controls');
    } else if (panel === 'controls' && panelBefore !== 'controls') controls.open();
    else if (!panel && panelBefore && screen !== 'driving') this.focusBefore?.focus({ preventScroll: true });
    else if (!panel && this.input.front) this.takeFocus(); // or somebody who writes in the page around the game would go on writing here
  }

  /** Gives the keyboard to the main button of the menu, or to whatever has had it there, or on the road to the game. */
  private takeFocus(): void {
    if (!this.built) return;
    const { top } = this;
    const now = top ? focused(top) : this.canvas;
    if (now) now.focus({ preventScroll: true });
    else enter(top!);
  }

  /** The colours of plates and signs follow the light outside. From about sunset to sunrise it counts as night, for what knows only the two. */
  private dim(dark: number): void {
    if (dark === this.dark) return;
    this.dark = dark;
    this.host.style.setProperty('--dark', String(dark));
    this.host.classList.toggle('night', dark > 0.5);
  }

  /** Every sign on the picture gets its place. */
  private arrange(): void {
    if (this.blocking) this.arrangement.clear();
    else if (this.last) this.arrangement.update(this.last);
  }

  /** Hides the driving display under anything that covers the view, and keeps the Tab key inside what is open. */
  private refresh(): void {
    this.display.root.hidden = this.blocking;
    this.arrange();
    this.canvas.tabIndex = this.blocking ? -1 : 0;
    if (this.built) this.built.start.root.inert = this.panel !== null;
  }
}

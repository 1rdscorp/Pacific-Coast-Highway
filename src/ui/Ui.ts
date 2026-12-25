/**
 * Everything drawn as HTML over the picture.
 *
 * This file decides what is on screen and where the keyboard goes. What each screen looks like is in
 * its own file: LoadingScreen, StartScreen, DrivingDisplay, map/RouteMap, HelpPanel, ErrorScreen.
 */
import { DEFAULT_KEYS, type Action } from '../config/controls';
import type { QualityName } from '../config/graphics';
import type { MapSection } from '../map/MapSection';
import type { Catalog, Compass, Landmark } from '../map/types';
import type { VehicleId } from '../vehicles/catalog';
import type { Dash } from '../vehicles/Vehicle';
import { Departure } from './Departure';
import { DrivingDisplay } from './DrivingDisplay';
import { el } from './dom';
import { Fog } from './Fog';
import { HelpPanel } from './HelpPanel';
import { LoadingScreen } from './LoadingScreen';
import { MirrorFrames } from './MirrorFrames';
import { RouteMap } from './map/RouteMap';
import { StartScreen, type WayOut } from './StartScreen';
import { Toasts } from './Toasts';

export interface UiCallbacks {
  /** Start (or restart) driving at a landmark. `direction` is +1 along the route, -1 back. */
  start(options: { landmark: string; direction: 1 | -1 }): void;
  resume(): void;
  /** Teleport to a distance along the route, metres (from the route map), facing south (+1) or north (-1). */
  jump(s: number, direction: 1 | -1): void;
  setQuality(quality: QualityName): void;
  /** Brings another vehicle. Tells which one is there when that is done: the old one if the new one could not be loaded. */
  setVehicle(vehicle: VehicleId): Promise<VehicleId>;
}

/** What the signs of the driving display say. The car's instruments get their readings through Ui.gauges(), and more often. */
export interface HudState {
  limitMph: number;
  /** Nearest named place, and the Caltrans postmile. */
  place: string;
  postmile: number;
  next: { name: string; miles: number } | null;
  autodrive: boolean;
  view: 'chase' | 'hood' | 'fly';
  /** Distance along the route in metres, and direction of travel: +1 along it, -1 back. */
  s: number;
  direction: 1 | -1;
  course: Compass;
  /** Where the car is on the map, which can be far from the road. */
  x: number;
  z: number;
  /** Height above the sea, metres. */
  altitude: number;
  hint: string | null;
  /** The land, road and plants close by have been built, not just downloaded. */
  built: boolean;
}

/** Fog hides the scenery while a new picture quality is built, seconds. */
const REBUILD_SECONDS = 1.6;
/** Arrow keys can run through the quality choices; only the one they stop on is built. */
const QUALITY_DELAY_MS = 300;
const DOWNLOAD_CHECK_MS = 2000;
const QUALITY_KEY = 'pch.quality'; // main.ts reads them back
const VEHICLE_KEY = 'pch.vehicle';

export class Ui {
  private screen: 'loading' | 'start' | 'driving' | 'paused' = 'loading';
  private panel: 'map' | 'help' | null = null;
  /** The help panel has been opened at the page about the truck. */
  private truckExplained = false;
  private readonly canvas = document.querySelector<HTMLElement>('#view')!;
  private readonly fog: Fog;
  private readonly loading: LoadingScreen;
  private readonly display: DrivingDisplay;
  private readonly toasts = new Toasts();
  /** The truck's mirrors. */
  readonly mirrors = new MirrorFrames();
  private readonly statsBox = el('pre', { class: 'stats', hidden: true });
  private built: { section: MapSection; start: StartScreen; map: RouteMap; help: HelpPanel } | null = null;
  private last: HudState | null = null;
  /** Had the keyboard before a panel opened, and gets it back afterwards. */
  private focusBefore: HTMLElement | null = null;
  private readonly departure = new Departure<VehicleId>();
  private qualityTimer = 0;
  private downloadWarning: string | null = null;
  private downloadCheckAt = 0;

  constructor(readonly host: HTMLElement, readonly callbacks: UiCallbacks, readonly quality: QualityName, readonly vehicle: VehicleId) {
    this.fog = new Fog(host.querySelector('.fog')!);
    this.loading = new LoadingScreen(host.querySelector('.loading')!);
    this.display = new DrivingDisplay({ map: () => this.toggleMap(), help: () => this.toggleHelp(), menu: () => this.showMenu() });
    this.display.root.append(...this.mirrors.housings);
    host.append(this.statsBox, this.display.root, this.toasts.root); // the statistics lie behind the menus
    window.addEventListener('keydown', (e) => this.menuKey(e), { capture: true });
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
  ready(section: MapSection, catalog: Catalog): void {
    const start = new StartScreen(section, catalog, this.quality, this.vehicle, {
      drive: () => this.leave('drive', () => this.callbacks.start({ landmark: start.landmark.id, direction: start.direction })),
      resume: () => this.resume(),
      map: () => this.toggleMap(),
      quality: (name) => this.changeQuality(name),
      vehicle: (id) => this.changeVehicle(id),
    });
    const map = new RouteMap(section, {
      visit: (landmark) => this.driveTo(landmark),
      jump: (s) => this.jumpTo(s),
      approach: (s0, s1) => this.jumpTo(this.direction > 0 ? s0 : s1),
      close: () => this.toggleMap(),
    });
    const help = new HelpPanel(section.manifest.attribution, () => this.toggleHelp());
    this.built = { section, start, map, help };
    this.toasts.root.before(start.root, map.root, help.root);
    this.loading.remove();
    this.show('start', null);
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
    const { section, map } = this.built;
    const trouble = this.checkDownloads(section);
    if (this.fog.watch(section, state, trouble)) {
      this.refresh();
      map.prepare();
    }
    this.display.update(state, trouble);
    map.update(state);
  }

  /** Called at every frame with what moves fast: the car's speed and the rest of its dashboard. */
  gauges(dt: number, speedMph: number, dash: Dash): void {
    if (!this.blocking) this.display.gauges(dt, speedMph, dash);
  }

  /** The pause key: opens the menu, or closes it again. */
  showMenu(): void {
    if (this.screen === 'driving') {
      this.toasts.hide(); // it may lie where the menu comes up
      this.show('paused', null);
    } else if (this.screen === 'paused') this.resume();
  }

  toggleMap(): void {
    if (this.built) this.show(this.screen, this.panel === 'map' ? null : 'map');
  }

  toggleHelp(): void {
    if (this.built) this.show(this.screen, this.panel === 'help' ? null : 'help');
  }

  /** A menu, the map, help or fog covers the game, so driving keys should be ignored. */
  get blocking(): boolean {
    return this.screen !== 'driving' || this.panel !== null || this.fog.up;
  }

  /** The player has not driven off yet and may be choosing a vehicle. */
  get choosing(): boolean {
    return this.screen === 'start';
  }

  toast(text: string): void {
    this.toasts.show(text);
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
    this.leave('resume', () => this.callbacks.resume());
  }

  private driveTo(landmark: Landmark): void {
    const { direction } = this;
    this.leave('drive', () => this.callbacks.start({ landmark: landmark.id, direction }));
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
    if (this.departure.go(go)) return;
    if (this.panel) this.show(this.screen, null); // a place was picked on the map: the menu under it says what we are waiting for
    this.built!.start.wait(way);
  }

  /** Remembers the choice and rebuilds the scenery behind fog. */
  private changeQuality(name: QualityName): void {
    try {
      localStorage.setItem(QUALITY_KEY, name);
    } catch { /* private window or sandboxed frame: the choice lasts until the page is reloaded */ }
    this.fog.raise(REBUILD_SECONDS);
    clearTimeout(this.qualityTimer);
    this.qualityTimer = window.setTimeout(() => this.callbacks.setQuality(name), QUALITY_DELAY_MS);
  }

  /** The game goes on showing the old vehicle until the new one has been loaded. */
  private changeVehicle(id: VehicleId): void {
    const { start } = this.built!;
    start.expect(id);
    this.departure.expect(this.callbacks.setVehicle(id), (there) => {
      try {
        localStorage.setItem(VEHICLE_KEY, there);
      } catch { /* as above */ }
      start.arrived(there);
      return there === id;
    });
  }

  /** Lost map downloads are retried by themselves; this tells the player why the land ahead is missing. */
  private checkDownloads(section: MapSection): string | null {
    const now = performance.now();
    if (now > this.downloadCheckAt) {
      this.downloadCheckAt = now + DOWNLOAD_CHECK_MS;
      this.downloadWarning = section.stats.failed ? 'The map is not downloading. Check your internet connection.' : null;
    }
    return this.downloadWarning;
  }

  /** Escape, M and H while a menu is open, wherever the focus is. Runs before the game hears the key. */
  private menuKey(e: KeyboardEvent): void {
    if (this.screen === 'loading' || (this.screen === 'driving' && !this.panel) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const is = (action: Action) => DEFAULT_KEYS[action].includes(e.code);
    if (is('map')) this.toggleMap();
    else if (is('help')) this.toggleHelp();
    else if (is('pause')) this.goBack();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private goBack(): void {
    if (this.panel) this.show(this.screen, null);
    else if (this.screen === 'paused') this.resume();
  }

  /** The one place that changes what is on screen. */
  private show(screen: Ui['screen'], panel: Ui['panel']): void {
    if (!this.built) return;
    const { start, map, help } = this.built;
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
    if (panel !== 'map') map.close();
    if (panel !== 'help') help.close();
    this.refresh();

    if (screen !== screenBefore) {
      if (screen === 'driving') start.close();
      else start.open(screen === 'paused');
    }
    if (panel === 'map' && panelBefore !== 'map') map.open();
    else if (panel === 'help' && panelBefore !== 'help') {
      // whoever drives the truck for the first time should first read what is different
      const first = screen === 'driving' && this.display.vehicle === 'truck' && !this.truckExplained;
      this.truckExplained ||= first;
      help.open(first ? 'Truck' : undefined);
    }
    else if (!panel && screen === 'driving') this.canvas.focus({ preventScroll: true });
    else if (!panel && panelBefore) this.focusBefore?.focus({ preventScroll: true });
  }

  /** Hides the driving display under anything that covers the view, and keeps the Tab key inside what is open. */
  private refresh(): void {
    this.display.root.hidden = this.blocking;
    this.canvas.tabIndex = this.blocking ? -1 : 0;
    if (this.built) this.built.start.root.inert = this.panel !== null;
  }
}

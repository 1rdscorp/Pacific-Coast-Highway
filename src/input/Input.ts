/** Keyboard, mouse, gamepads and steering wheels, turned into what the driver and the cameras want. */
import { kindOf, type Vehicle, type VehicleKind } from '../vehicles/Vehicle';
import { WheelForce } from './WheelForce';
import { meant, suits, type Action } from '../config/controls';
import { Emitter } from '../core/events';
import { Controls } from './Controls';
import { Devices, type Device } from './Devices';
import { stopOf } from './feel';
import { Grips, PUT_DOWN } from './Grips';
import type { Using } from './InHand';
import { Notches } from './Notches';
import { leadOf, partsOf } from './parts';
import { PRESSED, Pressed, RELEASED, UP } from './Pressed';
import { Strangers } from './Strangers';

export type { Using } from './InHand';

export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 full left .. +1 full right
  handbrake: boolean;
  /**
   * What steers. With a real wheel, `steer` says how far the steering wheel in the vehicle is turned, as a share of the way to its
   * end stop. A key is only down or up, and the stick of a gamepad springs back at once, so for them the game plays a pair of hands: full
   * steering then means "as sharply as this vehicle can corner at this speed". 'auto' is auto-drive, which turns the wheel itself.
   * Without this it is keys.
   */
  steering?: 'keys' | 'stick' | 'wheel' | 'auto';
  /** Real pedals, and the triggers of a gamepad, do exactly what they say. For keys the game plays a careful pair of feet. */
  pedals?: 'keys' | 'real';
  /** How quickly those hands and feet move, compared with the numbers in config/physics.ts. Only for keys. */
  quick?: { hands: number; feet: number };
  /** With 'selector' the brake pedal only ever brakes, and reverse has to be selected by hand, as in a real car. */
  reverse?: 'brake' | 'selector';
  /** For auto-drive: how hard the engine brake shall pull, 0 to 1. Otherwise the truck's own switch decides. */
  retarder?: number;
  /** The winch of a 4x4: pulls the cable in, 1, or lets it out, -1, for as long as that lasts. */
  cable?: number;
}

/** Where the player wants to look. */
export interface Look {
  /** Mouse drag since the last frame, pixels, and notches of its wheel, which need not be whole. */
  dx: number; dy: number; wheel: number;
  /** The mouse button is down. */
  held: boolean;
  /** From the stick or the keys, -1 to 1: to the right, and up. */
  x: number; y: number;
  /** Straight back, for as long as this is held. */
  back: boolean;
  /** Closer (1) or further away (-1), for as long as it is held. */
  zoom: number;
}

/** What has to be known about the vehicle: which one it is, and how far its steering wheel turns from the middle to the end stop, radians. */
export interface Driven { readonly steeringLock: number; readonly dash: { readonly truck?: unknown; readonly offroad?: unknown } }

/**
 * While the player flies the camera around, the vehicle is held with a light foot on the brake; Game sees to it that it stops. This is
 * light enough not to count as the driver taking over, so auto-drive keeps going and can be watched from the air.
 */
const HANDS_OFF_BRAKE = 0.2;
/** Buttons that are also good for something in a menu. */
const IN_MENUS = new Set<Action>(['pause', 'map', 'help', 'sound', 'stats']);
/** Keys that take the vehicle in hand. */
const DRIVES = new Set<Action>(['throttle', 'brake', 'left', 'right', 'handbrake']);

export class Input {
  /**
   * `press`: a key or button of this action went down. `using`: the player has picked up something else. `back`: something is pressed on a gamepad or
   * wheel while the window does not have the keyboard, perhaps because its player wants to go on here. `motor`: a steering wheel that could push back has to be tried out first.
   */
  readonly events = new Emitter<{ press: Action; using: Using; back: null; motor: null }>();
  readonly devices: Devices;
  /** What lets a steering wheel push back, in the Windows program. */
  readonly force: WheelForce;
  /** What the player has used last. Messages show its keys or buttons. */
  using: Using = 'keys';
  readonly drive: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Consumed by the cameras. */
  readonly look: Look = { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 };
  /** False while a menu is open: actions still fire but driving input is released. */
  driving = true;
  /** The window has the keyboard. In a frame that nobody has clicked into yet it has not, but a gamepad works there all the same: that counts as well. */
  front = true;
  /** The vehicle moves. */
  rolling = false;
  /** True while the free camera has the movement keys, and in the view from all around. */
  flying = false;
  around = false;
  /**
   * A menu, the map or the help is open, not only fog. What is pressed then belongs to the menu, and does nothing on the road until it has been let
   * go once.
   */
  menu = false;
  private readonly pressed: Pressed;
  private readonly grips: Grips;
  private readonly strangers: Strangers;
  private readonly notches = new Notches();
  /** Keys that are down. */
  private readonly held: Set<string>;
  private readonly codes = new Map<string, Action[]>();
  /** Actions that were pressed on a device in the last frame, as "board action". */
  private down = new Set<string>();
  /** Parts, as "board part", that mean something else at the moment, because another one is held. */
  private readonly second = new Set<string>();
  /** Parts that do nothing by themselves in this vehicle, but give others that meaning. */
  private readonly leads = new Set<string>();
  /** What the parts of each device do in this vehicle, by its board. Worked out anew when the player changes something, or takes another vehicle. */
  private readonly uses = new Map<string, readonly [Action, string[]][]>();
  /** Devices that were found in this frame, or while nobody was there. */
  private fresh: Device[] = [];
  /** The window has lost the keyboard, or was out of sight, since the last frame. */
  private left = false;
  /** Seconds since a gamepad or wheel was last used. */
  private idle = Infinity;
  private readonly stop = new AbortController();

  constructor(target: HTMLElement, readonly controls = new Controls(), devices?: Devices) {
    this.devices = devices ?? new Devices(controls);
    this.force = new WheelForce(controls, () => this.events.emit('motor', null));
    this.pressed = new Pressed(controls, this.devices, (board, part) => this.second.has(`${board} ${part}`));
    this.held = this.pressed.held;
    this.grips = new Grips(controls, this.devices, this.pressed);
    this.strangers = new Strangers(this.devices);
    this.learn();
    controls.events.on('change', (board) => {
      this.uses.clear();
      if (board === 'keys') this.learn();
    });
    this.devices.events.on('found', (device) => this.fresh.push(device));
    const signal = this.stop.signal;
    window.addEventListener('keydown', (e) => {
      const actions = this.codes.get(e.code);
      if (!actions || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea')) return;
      if (this.driving) e.preventDefault();
      if (e.repeat) return;
      const drives = actions.some((a) => DRIVES.has(a));
      // with a wheel in hand one still reaches for a key now and then: that is no reason to show keys everywhere
      if (this.menu || this.idle > PUT_DOWN || drives) this.use('keys');
      this.pressed.press(e.code, this.menu && !drives);
      for (const a of actions) if (this.isMeant(a, actions)) this.events.emit('press', a);
    }, { signal });
    window.addEventListener('keyup', (e) => {
      this.pressed.release(e.code);
      if (/^(Meta|OS)/.test(e.code)) this.held.clear(); // on a Mac no other key that is let go says so while this one is down
    }, { signal });
    window.addEventListener('blur', () => {
      this.front = false;
      this.leave();
    }, { signal });
    window.addEventListener('focus', () => { this.front = true; }, { signal });
    globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) this.leave(); }, { signal });
    target.addEventListener('pointerdown', (e) => {
      this.look.held = true;
      target.setPointerCapture(e.pointerId);
    }, { signal });
    target.addEventListener('pointermove', (e) => {
      if (!e.buttons) this.look.held = false; // the button was let go where the browser did not tell us
      if (!this.look.held) return;
      this.look.dx += e.movementX;
      this.look.dy += e.movementY;
    }, { signal });
    for (const n of ['pointerup', 'pointercancel'] as const) target.addEventListener(n, () => (this.look.held = false), { signal });
    target.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    target.addEventListener('wheel', (e) => {
      this.look.wheel += this.notches.count(e);
      e.preventDefault();
    }, { signal, passive: false });
  }

  /** The keys have been given to other actions. */
  private learn(): void {
    this.codes.clear();
    this.held.clear();
    for (const [action, list] of Object.entries(this.controls.of('keys')) as [Action, string[]][]) {
      for (const c of list) this.codes.set(c, [...(this.codes.get(c) ?? []), action]);
    }
  }

  /** From now on this vehicle is driven. */
  fit(vehicle: Driven): void {
    this.grips.lock = vehicle.steeringLock;
    this.grips.vehicle = kindOf(vehicle.dash);
    this.uses.clear();
  }

  /** Pairs of buttons count only if what they do suits the vehicle: in the others the second button is free for what it does alone. */
  private usesOf(board: string): readonly [Action, string[]][] {
    let all = this.uses.get(board);
    if (!all) {
      all = (Object.entries(this.controls.of(board)) as [Action, string[]][]).map(([a, parts]) => [a, suits(a, this.vehicle) ? parts : parts.filter((part) => !leadOf(part))]);
      this.uses.set(board, all);
    }
    return all;
  }

  /** Which one that is. */
  get vehicle(): VehicleKind {
    return this.grips.vehicle;
  }

  /** Nobody is there, and there are no frames either as long as the page cannot be seen. */
  private leave(): void {
    this.left = true;
    this.held.clear();
  }

  /** The window does not have the keyboard, or has been without it since the last frame. So nobody drives. */
  get away(): boolean {
    return this.pressed.away;
  }

  /** The steering wheel that is plugged in. Pedals with a plug of their own are none. */
  get wheel(): Device | null {
    return this.devices.boards.find((d) => d.kind === 'wheel' && this.devices.steers(d) && this.controls.of(d.board).left.length > 0) ?? null;
  }

  /** Once per frame, after the vehicle has moved: what the wheel does to the hands. `vehicle` is null while nobody drives. */
  pushBack(dt: number, vehicle: Vehicle | null): void {
    const { wheel, controls, devices } = this;
    const way = (a: 'left' | 'right') => Math.max(0, ...(wheel ? controls.of(wheel.board)[a].map((part) => devices.read(wheel.board, part)) : []));
    const turned = wheel ? { at: way('right') - way('left'), half: ((devices.rotation(wheel.board) / 2) * Math.PI) / 180 } : undefined;
    const stop = turned && stopOf(turned.half, this.grips.lock, controls.dial('wheelSteering'));
    this.force.update(dt, this.grips.hands.holder === 'wheel' && !this.away ? vehicle : null, wheel, turned && { ...turned, stop });
  }

  /** The gamepad or the wheel has the steering or the pedals. */
  has(kind: Using): boolean {
    return this.grips.hands.holder === kind || this.grips.feet.holder === kind;
  }

  /** Somebody tries to drive with this, and nothing happens, because it has not been set up yet. The next press of any of its buttons opens the menu. */
  get stranger(): Device | null {
    return this.strangers.used;
  }

  /** A key may do one thing in the car and another in the truck, or in the view from all around. */
  private isMeant(a: Action, all: readonly Action[]): boolean {
    return meant(all, this.vehicle, this.around).includes(a);
  }

  /** How far an action is pressed, 0 to 1. Keys are always 0 or 1. */
  amount(a: Action): number {
    return this.pressed.amount(a);
  }

  isHeld(a: Action): boolean {
    return this.pressed.key(a) > 0 || (this.pressed.boards().some(({ board }) => this.down.has(`${board} ${a}`)) && this.amount(a) > RELEASED);
  }

  /** The driver honks. In a menu, from the air and in another window nobody does, however the key is held. */
  get horn(): boolean {
    return this.driving && !this.flying && !this.away && this.isHeld('horn');
  }

  /** The player does something with it. */
  use(using: Using): void {
    if (using !== 'keys') this.idle = 0;
    if (using === this.using) return;
    this.using = using;
    this.events.emit('using', using);
  }

  /** Call at the start of every frame, also while a menu is open: finds out what is held, who drives, and where the player wants to look. */
  poll(dt = 1 / 60): void {
    const { menu } = this; // what is pressed in this frame belongs to the menu, even if that closes it
    const away = (this.pressed.away = this.left || !this.front);
    this.left = false;
    this.idle += dt;
    this.devices.ignored = away;
    this.devices.poll(dt);
    this.pressOnDevices(menu);
    this.pressed.watch(menu, this.fresh);
    if (!away) {
      const road = this.driving && !this.flying;
      const moved = this.grips.update(dt, road, this.fresh);
      for (const kind of moved) this.use(kind);
      this.fresh = [];
      if (this.strangers.update(dt, road, this.isWorking(moved))) this.events.emit('press', 'pause');
    }
    if (this.using === 'pad' && Math.max(this.amount('throttle'), this.amount('brake')) > PRESSED) this.idle = 0; // held still, but held
    this.lookAround(!menu && !away);
  }

  /**
   * The player uses something that works: a key, or a device that has been set up. `moved` are the kinds of which the steering or a pedal has moved. Whoever
   * only steers while the vehicle stands still may be waiting for pedals that do nothing.
   */
  private isWorking(moved: readonly Using[]): boolean {
    if (this.held.size > 0 || Math.max(this.amount('throttle'), this.amount('brake')) > UP) return true;
    const pressed = [...this.down].filter((name) => !/ (left|right)$/.test(name));
    return this.devices.boards.some(({ board, kind, ready }) => ready
      && ((this.rolling && moved.includes(kind)) || pressed.some((name) => name.startsWith(`${board} `))));
  }

  private pressOnDevices(menu: boolean): void {
    const before = this.down;
    this.down = new Set();
    const pressed: Action[] = [];
    let back = false;
    this.second.clear();
    this.leads.clear();
    for (const { board, kind } of this.pressed.boards()) {
      const all = this.usesOf(board);
      this.holdLeads(board, all);
      for (const [a, parts] of all) {
        const name = `${board} ${a}`;
        const on = parts.filter((part) => this.devices.read(board, part) > (before.has(name) ? RELEASED : PRESSED));
        if (!on.length) continue;
        this.down.add(name);
        if (on.every((part) => this.second.has(`${board} ${part}`))) {
          for (const part of on) this.pressed.spend(board, part);
          continue;
        }
        if (!suits(a, this.vehicle) && on.every((part) => this.leads.has(`${board} ${part}`))) continue;
        if (before.has(name)) continue;
        back ||= this.away;
        if (this.away) continue;
        this.use(kind);
        if (this.fresh.some((d) => d.board === board) || board === this.stranger?.board) continue; // that has only woken it up, or opens the menu
        const same = all.filter(([, others]) => others.some((part) => on.includes(part))).map(([b]) => b);
        if ((!menu || IN_MENUS.has(a)) && this.isMeant(a, same)) pressed.push(a);
      }
    }
    for (const a of pressed) this.events.emit('press', a);
    if (back) this.events.emit('back', null);
  }

  /** While the first part of a pair is held, the second one means nothing by itself. */
  private holdLeads(board: string, all: readonly [Action, string[]][]): void {
    for (const [, parts] of all) {
      for (const part of parts) {
        const lead = leadOf(part);
        if (!lead) continue;
        this.leads.add(`${board} ${lead}`);
        if (this.devices.read(board, lead) > PRESSED) this.second.add(`${board} ${partsOf(part)[1]!}`);
      }
    }
  }

  /** The player holds the button that gives others their second meaning, and wants to know which is which. */
  get asks(): boolean {
    return this.driving && !this.flying && this.second.size > 0;
  }

  private lookAround(on: boolean): void {
    const { look } = this;
    [look.x, look.y] = on ? this.pressed.looks() : [0, 0];
    look.back = on && this.isHeld('lookBack');
    look.zoom = on ? this.amount('zoomIn') - this.amount('zoomOut') : 0;
  }

  /** Call before every step of the simulation. */
  update(): void {
    const { drive } = this;
    const on = this.driving && !this.flying;
    drive.handbrake = on && this.isHeld('handbrake');
    if (this.vehicle === '4x4') drive.cable = on ? this.amount('cableIn') - this.amount('cableOut') : 0;
    this.grips.drive(drive, on);
    if (this.flying) drive.brake = HANDS_OFF_BRAKE;
  }

  /** Auto-drive begins: everything counts as let go, wherever it is. */
  letGo(): void {
    this.grips.letGo();
  }

  /** Somebody has taken the steering or the brakes since then. A wheel that lies there turned, or trembles, is nobody. */
  get taken(): boolean {
    return this.grips.taken;
  }

  /** Call once per frame after the cameras have read the mouse. */
  endFrame(): void {
    this.look.dx = this.look.dy = this.look.wheel = 0;
  }

  dispose(): void {
    this.stop.abort();
  }
}

/** Keyboard, mouse, gamepads and steering wheels, turned into what the driver and the cameras want. */
import { suits, type Action } from '../config/controls';
import { Emitter } from '../core/events';
import { Controls } from './Controls';
import { Devices } from './Devices';
import { Grips, PUT_DOWN } from './Grips';
import type { Using } from './InHand';
import { PRESSED, Pressed, RELEASED } from './Pressed';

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
}

/** Where the player wants to look. */
export interface Look {
  /** Mouse drag since the last frame, pixels, and notches of its wheel. */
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
export interface Driven { readonly steeringLock: number; readonly dash: { readonly truck?: unknown } }

/**
 * While the player flies the camera around, the vehicle is held with a light foot on the brake; Game sees to it that it stops. This is
 * light enough not to count as the driver taking over, so auto-drive keeps going and can be watched from the air.
 */
const HANDS_OFF_BRAKE = 0.2;
/** Buttons that are also good for something in a menu. */
const IN_MENUS = new Set<Action>(['pause', 'map', 'help', 'stats']);
/** Keys that take the vehicle in hand. */
const DRIVES = new Set<Action>(['throttle', 'brake', 'left', 'right', 'handbrake']);

export class Input {
  /** `press`: a key or button of this action went down. `using`: the player has picked up something else. */
  readonly events = new Emitter<{ press: Action; using: Using }>();
  readonly devices: Devices;
  /** What the player has used last. Messages show its keys or buttons. */
  using: Using = 'keys';
  readonly drive: DriveInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Consumed by the cameras. */
  readonly look: Look = { dx: 0, dy: 0, wheel: 0, held: false, x: 0, y: 0, back: false, zoom: 0 };
  /** False while a menu is open: actions still fire but driving input is released. */
  driving = true;
  /** True while the free camera has the movement keys. */
  flying = false;
  /**
   * A menu, the map or the help is open, not only fog. What is pressed then belongs to the menu, and does nothing on the road until it has been let
   * go once.
   */
  menu = false;
  private readonly pressed: Pressed;
  private readonly grips: Grips;
  /** Keys that are down. */
  private readonly held: Set<string>;
  private readonly codes = new Map<string, Action[]>();
  /** Actions that were pressed on a device in the last frame, as "board action". */
  private down = new Set<string>();
  /** Seconds since a gamepad or wheel was last used. */
  private idle = Infinity;
  private readonly stop = new AbortController();

  constructor(target: HTMLElement, readonly controls = new Controls(), devices?: Devices) {
    this.devices = devices ?? new Devices(controls);
    this.pressed = new Pressed(controls, this.devices);
    this.held = this.pressed.held;
    this.grips = new Grips(controls, this.devices, this.pressed);
    this.learn();
    controls.events.on('change', (board) => { if (board === 'keys') this.learn(); });
    const signal = this.stop.signal;
    window.addEventListener('keydown', (e) => {
      const actions = this.codes.get(e.code);
      if (!actions || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea')) return;
      if (this.driving) e.preventDefault();
      if (e.repeat) return;
      // with a wheel in hand one still reaches for a key now and then: that is no reason to show keys everywhere
      if (this.menu || this.idle > PUT_DOWN || actions.some((a) => DRIVES.has(a))) this.use('keys');
      this.pressed.press(e.code, this.menu);
      for (const a of actions) if (this.isMeant(a, actions)) this.events.emit('press', a);
    }, { signal });
    window.addEventListener('keyup', (e) => this.pressed.release(e.code), { signal });
    window.addEventListener('blur', () => {
      this.held.clear();
      this.pressed.away = true;
    }, { signal });
    window.addEventListener('focus', () => { this.pressed.away = false; }, { signal });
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
      this.look.wheel += Math.sign(e.deltaY);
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
    this.grips.vehicle = vehicle.dash.truck ? 'truck' : 'car';
  }

  /** The window is not in front, so nobody drives. */
  get away(): boolean {
    return this.pressed.away;
  }

  /** The gamepad or the wheel has the steering or the pedals. */
  has(kind: Using): boolean {
    return this.grips.hands.holder === kind || this.grips.feet.holder === kind;
  }

  /** A key may do one thing in the car and another in the truck. */
  private isMeant(a: Action, all: readonly Action[]): boolean {
    const { vehicle } = this.grips;
    return suits(a, vehicle) || !all.some((b) => b !== a && suits(b, vehicle));
  }

  /** How far an action is pressed, 0 to 1. Keys are always 0 or 1. */
  amount(a: Action): number {
    return this.pressed.amount(a);
  }

  isHeld(a: Action): boolean {
    return this.pressed.key(a) > 0 || (this.pressed.boards().some(({ board }) => this.down.has(`${board} ${a}`)) && this.amount(a) > RELEASED);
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
    const { menu, away } = this; // what is pressed in this frame belongs to the menu, even if that closes it
    this.idle += dt;
    this.devices.ignored = away;
    this.devices.poll(dt);
    this.pressOnDevices(menu);
    this.pressed.watch(menu);
    if (!away) for (const kind of this.grips.update(dt, this.driving && !this.flying)) this.use(kind);
    if (this.using === 'pad' && Math.max(this.amount('throttle'), this.amount('brake')) > PRESSED) this.idle = 0; // held still, but held
    this.lookAround(!menu && !away);
  }

  private pressOnDevices(menu: boolean): void {
    const before = this.down;
    this.down = new Set();
    const pressed: Action[] = [];
    for (const { board, kind } of this.pressed.boards()) {
      const all = Object.entries(this.controls.of(board)) as [Action, string[]][];
      for (const [a, parts] of all) {
        const name = `${board} ${a}`;
        const on = parts.filter((part) => this.devices.read(board, part) > (before.has(name) ? RELEASED : PRESSED));
        if (!on.length) continue;
        this.down.add(name);
        if (before.has(name) || this.away) continue;
        this.use(kind);
        const same = all.filter(([, others]) => others.some((part) => on.includes(part))).map(([b]) => b);
        if ((!menu || IN_MENUS.has(a)) && this.isMeant(a, same)) pressed.push(a);
      }
    }
    for (const a of pressed) this.events.emit('press', a);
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

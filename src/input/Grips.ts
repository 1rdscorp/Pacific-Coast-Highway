/**
 * Who has the steering and who has the pedals, of keys, gamepads and steering wheels, and what they do with them. The curves are in feel.ts, who takes
 * over from whom is in InHand.ts, and who takes over from auto-drive in LetGo.ts.
 */
import { FEEL } from '../config/controls';
import type { VehicleKind } from '../vehicles/Vehicle';
import type { Controls } from './Controls';
import type { Device, Devices } from './Devices';
import { between, brakingOf, steeringOf, wheelOf } from './feel';
import { InHand, type Place, type Places, type Using } from './InHand';
import type { DriveInput } from './Input';
import { LetGo } from './LetGo';
import { isHalf } from './parts';
import type { Pressed } from './Pressed';

/** Keys take over from auto-drive when they do more than this. The free camera holds the brake just as far down, and shall not. */
const TAKES_OVER = 0.2;
/** A gamepad or wheel that has not moved for so many seconds has been put down. */
export const PUT_DOWN = 4;
const RADIANS = Math.PI / 180;
const DEVICES = ['pad', 'wheel'] as const;

export class Grips {
  readonly hands = new InHand();
  readonly feet = new InHand();
  /** Somebody has taken the steering or the brakes since `letGo`. */
  taken = false;
  /** What is driven, and how far its steering wheel turns from the middle to the end stop, radians. */
  vehicle: VehicleKind = 'car';
  lock = 8;
  private readonly handsOff = new LetGo();
  private readonly footOff = new LetGo();
  /** One of those two has been moved. */
  private moved = false;

  constructor(private readonly controls: Controls, private readonly devices: Devices, private readonly pressed: Pressed) {}

  /**
   * Once per frame: whoever has touched the steering or the pedals last has them. `live` is false while keys do something else, and `fresh` are devices
   * that have just been found. Returns what has moved.
   */
  update(dt: number, live: boolean, fresh: readonly Device[]): Using[] {
    const { hands, feet, pressed } = this;
    for (const { kind } of fresh) for (const all of [hands, feet, this.handsOff, this.footOff]) all.begin(kind);
    const steers = live && pressed.plain('left') + pressed.plain('right') > 0;
    const [steering, before] = [this.steering(FEEL.moved), feet.holder];
    hands.update(dt, steers, steering);
    feet.update(dt, live && pressed.plain('throttle') + pressed.plain('brake') > 0, this.pedals());
    // whoever sits down at the pedals of a wheel wants to steer with it as well, and whoever brakes with a key has left a wheel that lies still
    if (feet.holder === 'wheel' && before !== 'wheel' && hands.holder === 'keys' && !steers && steering.has('wheel')) hands.holder = 'wheel';
    if (feet.holder === 'keys' && before === 'wheel' && hands.holder === 'wheel' && hands.still('wheel') > PUT_DOWN) hands.holder = 'keys';
    const [hand, foot] = [this.handsOff.moved(dt, this.steering(FEEL.takesOver)), this.footOff.moved(dt, this.brakes())];
    this.moved = hand || foot;
    return DEVICES.filter((kind) => hands.still(kind) === 0 || feet.still(kind) === 0);
  }

  /** What the driver does. With `on` false that is nothing. */
  drive(d: DriveInput, on: boolean): void {
    const { controls, pressed } = this;
    const [hand, foot] = [this.hands.holder, this.feet.holder];
    d.steering = !on || hand === 'keys' ? 'keys' : hand === 'pad' ? 'stick' : 'wheel';
    d.pedals = !on || foot === 'keys' ? 'keys' : 'real';
    d.quick = { hands: controls.dial('keySteering'), feet: controls.dial('keyPedals') };
    d.reverse = foot === 'wheel' && !controls.dial('brakeReverses') ? 'selector' : 'brake';
    d.steer = !on ? 0 : hand === 'keys' ? pressed.plain('right') - pressed.plain('left') : this.steer(hand);
    const [throttle = 0, brake = 0] = foot === 'keys' ? [pressed.plain('throttle'), pressed.plain('brake')] : this.pedals().get(foot)?.at ?? [];
    d.throttle = on ? throttle : 0;
    d.brake = !on ? 0 : foot === 'keys' ? brake : brakingOf(brake, this.vehicle, foot === 'wheel' ? controls.dial('brakePressure') : 1);
    const keys = d.handbrake || (hand === 'keys' && Math.abs(d.steer) > TAKES_OVER) || (foot === 'keys' && d.brake > TAKES_OVER);
    this.taken = on && !pressed.away && (this.moved || keys);
  }

  /** Auto-drive begins: everything counts as let go, wherever it is. `taken` then tells when somebody takes hold of it again. */
  letGo(): void {
    this.handsOff.mark(this.steering(FEEL.takesOver));
    this.footOff.mark(this.brakes());
    this.moved = this.taken = false;
  }

  private steer(hand: 'pad' | 'wheel'): number {
    const { controls, devices } = this;
    const each = this.pressed.boards(hand).map(({ board }) => {
      const at = this.at(board);
      return hand === 'pad' ? steeringOf(at, controls.dial('stickDeadZone'), controls.dial('stickSteering'))
        : wheelOf(at, (devices.rotation(board) / 2) * RADIANS, this.lock, controls.dial('wheelSteering'));
    });
    return furthest(each);
  }

  /** Where the stick or the steering wheel of this board is, -1 left to 1 right. */
  private at(board: string): number {
    return this.pressed.graded(board, 'right') - this.pressed.graded(board, 'left');
  }

  /** Where the sticks and the steering wheels are that have told so, and what counts as a movement of theirs. */
  private steering(moved: { stick: number; wheel: number; wheelLeast?: number }): Places {
    const places = new Map<Using, Place>();
    for (const kind of DEVICES) {
      const boards = this.pressed.boards(kind).filter(({ board }) => {
        const { left, right } = this.controls.of(board);
        return [...left, ...right].some((part) => !this.devices.isPlain(board, part) && this.devices.knows(board, part));
      });
      if (!boards.length) continue;
      const at = furthest(boards.map(({ board }) => this.at(board)));
      const half = Math.max(...boards.map(({ board }) => this.devices.rotation(board))) / 2;
      places.set(kind, kind === 'pad' ? { at: [Math.sign(at) * this.pressed.beyond(Math.abs(at))], step: moved.stick } : { at: [at], step: Math.max(moved.wheelLeast ?? 0, moved.wheel / half) });
    }
    return places;
  }

  /** Where the triggers and the pedals are: throttle and brake, 0 to 1. */
  private pedals(): Places {
    const way = (kind: Device['kind'], a: 'throttle' | 'brake') => {
      const { rest, end } = FEEL[kind === 'pad' ? 'trigger' : 'pedal'];
      const feel = (at: number, part: string) => (kind === 'pad' && isHalf(part) ? this.pressed.beyond(at) : between(at, rest, end)); // a stick has its dead zone here as well
      return Math.max(...this.pressed.boards(kind).map(({ board }) => this.pressed.graded(board, a, feel)));
    };
    return new Map(DEVICES.filter((kind) => this.pressed.boards(kind).length).map((kind) => [kind, { at: [way(kind, 'throttle'), way(kind, 'brake')], step: FEEL.moved.pedal }]));
  }

  private brakes(): Places {
    return new Map([...this.pedals()].map(([kind, { at }]) => [kind, { at: [at[1]!], step: FEEL.takesOver.pedal }]));
  }
}

const furthest = (all: number[]): number => all.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);

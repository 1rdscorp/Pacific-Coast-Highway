/**
 * Finds out how a steering wheel works that the game does not know: the player turns it to both sides and presses the pedals, and this
 * watches what moves, on every device that is plugged in, because the pedals may be one of their own. The controls screen shows what to do.
 *
 * Nothing that a device says is taken on trust. Every step compares with where things were when it began. The axis that has moved furthest counts,
 * once it is held still or has been let go, and never the first one that twitches. A quarter turn tells how far the wheel turns in all: no browser
 * does.
 */
import type { Action, Bindings } from '../config/controls';
import { USUAL_ROTATION } from '../config/wheels';
import { AxisTrack } from './AxisTrack';
import type { Controls, DeviceSettings } from './Controls';
import type { Device, Devices } from './Devices';

/** What the player is asked for, in this order. `rest`: let go of everything. The pedals and paddles may be skipped. */
export type SetupStep = 'rest' | 'left' | 'right' | 'throttle' | 'brake' | 'shiftUp' | 'shiftDown' | 'done';

const ORDER: SetupStep[] = ['rest', 'left', 'right', 'throttle', 'brake', 'shiftUp', 'shiftDown', 'done'];
const ASKS: Record<SetupStep, string> = {
  rest: 'Press each pedal once. Then put the wheel straight and let go of everything.',
  left: 'Turn the wheel a quarter turn to the left, and hold it there.',
  right: 'Now turn it a quarter turn to the right, and hold it there.',
  throttle: 'Press the gas pedal all the way down, then let it go.',
  brake: 'Press the brake pedal all the way down, then let it go.',
  shiftUp: 'Pull the right paddle, or press the button for shifting up.',
  shiftDown: 'Pull the left paddle, or press the button for shifting down.',
  done: 'That is all. Check how far your wheel turns, then keep it.',
};

/** Seconds: everything has to lie still after the pedals have been pressed, the wheel has to be held, and a pedal has to stay up, for so long. */
const REST = 1.5;
const HOLD = 0.7;
const SETTLES = 0.35;
/** An axis that has not been still for that long, in the first so many seconds, never is. */
const RESTLESS = { still: 0.4, seconds: 5 };
/** Seconds of waiting: for a movement before the first rest, and for that rest, before it says that something moves; then for the wheel or a pedal. */
const PATIENCE = { stir: 6, rest: 8, moves: 14 };
/** A quarter turn is at least this much of an axis, out of 2 from end to end: that is a wheel that turns five times round. */
const LEAST_TURN = 0.05;
/** The wheel counts as straight again when it has come back to this share of how far it was turned. */
const STRAIGHT = 0.35;
/** The wheel has been turned all the way. */
const AT_END = 0.95;
/** A pedal is pressed when it goes at least this far. */
const LEAST_PRESS = 0.3;
/** An axis that rests further out than this rests at its end, and is a pedal. */
const OUTSIDE = 0.6;
/** The quarter turns to the left and to the right may differ by this much. */
const UNEVEN = 2;
/** A wheel that lies this near the middle lies in the middle. */
const MIDDLE = 0.02;
const PRESSED = 0.5;
/** How far wheels usually turn, degrees. What is measured goes to the nearest of them if that is within 9%, because nobody turns by exactly 90 degrees. */
const USUAL = [180, 270, 360, 540, 720, 900, 1080, 1440, 1800, 2160, 2520];
const NEAR = 0.09;
const PEDALS = { throttle: 'gas', brake: 'brake' } as const;

/** A part of a device that does something, and what it reads at rest and all the way. */
interface Part { device: Device; part: string; ends?: [rest: number, full: number] }

export class WheelSetup {
  step: SetupStep = 'rest';
  /** How far the player has got with this step, 0 to 1, for a bar on the screen. */
  amount = 0;
  /** What went wrong, in words, or null. */
  trouble: string | null = null;
  /** The device that the wheel turned out to be, once it has moved. */
  wheel: Device | null = null;
  /** How far the wheel turns from one end to the other, degrees. The player may put that right before `save`. */
  rotation = USUAL_ROTATION;
  private readonly tracks = new Map<string, AxisTrack>();
  /** Axes that never lie still, by the names of their tracks. */
  private readonly restless = new Set<string>();
  /** Buttons that were down when the step began, as "device button". */
  private down = new Set<string>();
  private readonly found = new Map<Action, Part>();
  private steering: { track: AxisTrack; left: number } | null = null;
  private seconds = 0;
  /** Somebody has touched something since the beginning. */
  private stirred = false;
  /** The wheel has to come back this near to where it lay before a turn counts again. */
  private returning: number | null = null;
  /** What the player has been asked to do again. The second time it is taken as it is. */
  private readonly doubted = new Set<'all the way' | 'the other way'>();

  constructor(protected readonly devices: Devices, protected readonly controls: Controls) {}

  /** What the player should do now, for the screen. */
  get ask(): string {
    return this.devices.list.length ? ASKS[this.step] : 'Press any button on your wheel, so that the browser notices it.';
  }

  /** Call at every frame while the screen is open. Goes on to the next step by itself once this one is clear. */
  update(dt: number): void {
    if (!this.devices.list.length) return;
    this.seconds += dt;
    if (this.steering && !this.deviceOf(this.steering.track)) {
      this.restart();
      this.trouble = 'The wheel was pulled out. Once more from the beginning.';
    }
    this.watch(dt);
    if (this.step === 'rest') this.waitForRest();
    else if (this.step === 'left' || this.step === 'right') this.waitForTurn(this.step);
    else if (this.step === 'throttle' || this.step === 'brake') this.waitForPedal(this.step);
    else if (this.step === 'shiftUp' || this.step === 'shiftDown') this.waitForButton(this.step);
  }

  private watch(dt: number): void {
    for (const device of this.devices.list) {
      this.devices.gamepad(device)?.axes.forEach((value, axis) => {
        const name = `${device.index} ${axis} ${device.id}`;
        const track = this.tracks.get(name);
        if (track) track.update(dt, value);
        else this.tracks.set(name, new AxisTrack(device.index, device.id, axis, value));
      });
    }
  }

  /** What can have to do with the wheel. Once that is known, a gamepad that lies beside it has not. */
  private get things(): readonly Device[] {
    return this.devices.list.filter((d) => !this.steering || d.board !== 'pad' || d.index === this.steering.track.device);
  }

  /** Undefined once it was pulled out. */
  private deviceOf({ device, id }: AxisTrack): Device | undefined {
    return this.things.find((d) => d.index === device && d.id === id);
  }

  /** Every axis that can be of use. */
  private get axes(): AxisTrack[] {
    return [...this.tracks].filter(([name, t]) => !this.restless.has(name) && this.deviceOf(t)).map(([, t]) => t);
  }

  /** Buttons that are down now, as "device button". Those of a shifter stay down for as long as a gear is in. */
  private get buttons(): string[] {
    return this.things.flatMap((d) => (this.devices.gamepad(d)?.buttons ?? []).flatMap(({ value }, k) => (value > PRESSED ? [`${d.index} ${k}`] : [])));
  }

  /** The buttons that have gone down since the step began. */
  private get pressed(): { device: Device; button: number }[] {
    const now = this.buttons;
    for (const name of this.down) if (!now.includes(name)) this.down.delete(name);
    return now.filter((name) => !this.down.has(name)).map((name) => name.split(' ').map(Number)).map(([index, button]) => ({ device: this.things.find((d) => d.index === index)!, button: button! }));
  }

  private go(step: SetupStep, trouble: string | null = null): void {
    this.step = step;
    this.trouble = trouble;
    this.amount = step === 'done' ? 1 : 0;
    this.seconds = 0;
    for (const t of this.tracks.values()) t.begin();
    this.down = new Set(this.buttons);
  }

  private next(): void {
    this.go(ORDER[ORDER.indexOf(this.step) + 1]!);
  }

  private waitForRest(): void {
    if (this.seconds > RESTLESS.seconds) for (const [name, t] of this.tracks) if (t.longest < RESTLESS.still) this.restless.add(name);
    this.stirred ||= this.axes.some((t) => t.moved > LEAST_TURN) || this.pressed.length > 0;
    const still = Math.min(REST, ...this.axes.map((t) => t.still));
    this.amount = this.stirred ? still / REST : Math.min(1, this.seconds / PATIENCE.stir);
    if (still >= REST && (this.stirred || this.seconds > PATIENCE.stir)) {
      for (const t of this.tracks.values()) t.rests();
      this.next();
    } else if (this.seconds > PATIENCE.rest && still < REST) this.trouble = 'Something is still moving. Take your hands and feet off.';
  }

  /** Asks for the turn to the left again, once the wheel is straight. */
  private again(track: AxisTrack, why: string): void {
    this.returning = Math.max(LEAST_TURN, STRAIGHT * Math.abs(track.off));
    this.steering = null;
    this.go('left', `${why} Put the wheel straight, then turn it a quarter turn to the left.`);
  }

  private waitForTurn(step: 'left' | 'right'): void {
    const { steering, axes } = this;
    const [wheels, pedals] = [axes.filter((t) => Math.abs(t.lay) < OUTSIDE), axes.filter((t) => Math.abs(t.lay) >= OUTSIDE)].map((all) => all.sort((a, b) => Math.abs(b.off) - Math.abs(a.off)));
    this.amount = 0;
    if (this.returning !== null) {
      if (Math.abs(wheels![0]?.off ?? 0) < this.returning) this.returning = null;
      return;
    }
    // to the right of where it lay it has to be on the other side than before
    const turn = wheels!.find((t) => Math.abs(t.off) >= LEAST_TURN && !(step === 'right' && t === steering!.track && Math.sign(t.off) === Math.sign(steering!.left)));
    if (!turn) {
      if (Math.abs(pedals![0]?.off ?? 0) > PRESSED) this.trouble = 'That was a pedal. Turn the wheel.';
      else if (this.seconds > PATIENCE.moves) this.trouble = 'The browser sees nothing turn. Is the wheel in PC mode? Its maker\'s software may help.';
      return;
    }
    this.wheel = this.deviceOf(turn)!;
    this.amount = Math.min(1, turn.still / HOLD);
    if (turn.still < HOLD) return;
    if (Math.abs(turn.value) > AT_END && this.doubt('all the way')) this.again(turn, 'That was all the way.');
    else if (step === 'left' && turn.off > 0 && this.doubt('the other way')) this.again(turn, 'That looked like a turn to the right.');
    else if (step === 'left') {
      this.steering = { track: turn, left: turn.off };
      this.next();
    } else if (turn !== steering!.track) this.again(turn, 'That was another part than before.');
    else this.measure(turn, steering!.left);
  }

  /** Once for each thing that is unlikely but possible, such as a wheel that turns only half way round. */
  private doubt(what: 'all the way' | 'the other way'): boolean {
    const first = !this.doubted.has(what);
    this.doubted.add(what);
    return first;
  }

  /** The wheel has been held a quarter turn to the left, that far off the middle, and now one to the right. */
  private measure(track: AxisTrack, left: number): void {
    const [a, b] = [Math.abs(left), Math.abs(track.off)];
    if (Math.max(a, b) > UNEVEN * Math.min(a, b)) {
      this.again(track, 'The two turns were not alike.');
      return;
    }
    const degrees = 360 / (a + b);
    const usual = USUAL.reduce((p, q) => (Math.abs(Math.log(q / degrees)) < Math.abs(Math.log(p / degrees)) ? q : p));
    this.rotation = Math.abs(usual / degrees - 1) < NEAR ? usual : Math.round(degrees / 10) * 10;
    const half = (end: number): Part => ({
      device: this.deviceOf(track)!, part: `a${track.axis}${end > 0 ? '+' : '-'}`, ...(Math.abs(track.lay) < MIDDLE ? {} : { ends: [round(track.lay), Math.sign(end)] }),
    });
    this.found.set('left', half(left));
    this.found.set('right', half(-left));
    this.next();
  }

  private waitForPedal(step: 'throttle' | 'brake'): void {
    const steers = this.steering!.track;
    const pedals = this.axes.filter((t) => t !== steers);
    const furthest = Math.max(0, ...pedals.map((t) => t.moved));
    this.amount = Math.min(1, furthest / 2);
    const way = (t: AxisTrack) => (t.pressed && t.still > SETTLES ? Math.abs(t.pressed.full - t.pressed.rest) : 0);
    const best = pedals.reduce<AxisTrack | null>((a, b) => (way(b) > Math.max(LEAST_PRESS, a ? way(a) : 0) ? b : a), null);
    const [trigger] = this.pressed;
    if (best) {
      const { rest, full } = best.pressed!;
      const part = `${Math.abs(rest) > OUTSIDE ? 'A' : 'a'}${best.axis}${full < rest ? '-' : '+'}`;
      this.keep(step, { device: this.deviceOf(best)!, part, ends: [round(rest), round(full)] });
    } else if (trigger && !this.devices.isPlain(trigger.device.board, `b${trigger.button}`)) { // a wheel that looks like a gamepad has triggers for pedals
      this.keep(step, { device: trigger.device, part: `b${trigger.button}` });
    } else if (trigger) this.trouble = `That was a button. Press the ${PEDALS[step]} pedal.`;
    else if (steers.moved > PRESSED && furthest < LEAST_PRESS) this.trouble = `That was the wheel. Press the ${PEDALS[step]} pedal.`;
    else if (this.seconds > PATIENCE.moves && furthest < LEAST_PRESS) this.trouble = 'The browser sees no pedal move. If they have a plug of their own, pull it out and put it in again.';
  }

  private waitForButton(step: 'shiftUp' | 'shiftDown'): void {
    const [first] = this.pressed;
    if (first) this.keep(step, { device: first.device, part: `b${first.button}` });
  }

  private keep(step: 'throttle' | 'brake' | 'shiftUp' | 'shiftDown', part: Part): void {
    const taken = [...this.found].some(([a, q]) => a !== step && q.device.index === part.device.index && q.part === part.part);
    if (taken) this.go(step, 'That was the same as before.');
    else {
      this.found.set(step, part);
      this.next();
    }
  }

  /** There is no such pedal, or no such button. */
  skip(): void {
    const { step } = this;
    if (step === 'rest' || step === 'left' || step === 'right' || step === 'done') return;
    this.found.delete(step);
    this.next();
  }

  /** From the first step again. */
  restart(): void {
    this.found.clear();
    this.restless.clear();
    this.doubted.clear();
    this.tracks.clear();
    this.steering = this.wheel = this.returning = null;
    this.stirred = false;
    this.rotation = USUAL_ROTATION;
    this.go('rest');
  }

  /** Keeps what has been found. Only after `done`. */
  save(): void {
    if (this.step !== 'done') return;
    const { controls, devices } = this;
    for (const id of new Set([...this.found.values()].map((p) => p.device.id))) {
      const mine = [...this.found].filter(([, p]) => p.device.id === id);
      const before = controls.device(id);
      const found: Partial<Bindings> = Object.fromEntries(mine.map(([action, { part }]) => [action, [part]]));
      const ends: DeviceSettings['ends'] = Object.fromEntries(mine.flatMap(([, p]) => (p.ends ? [[p.part, p.ends]] : [])));
      controls.setDevice(id, { kind: 'wheel', found: { ...before.found, ...found }, ends: { ...before.ends, ...ends }, ...(id === this.wheel?.id ? { rotation: this.rotation } : {}) });
      devices.renew(); // it has a board of its own from here on
      for (const [action] of mine) controls.reset(id, action); // whatever the player had given it before
    }
  }
}

const round = (v: number): number => Math.round(v * 1000) / 1000;

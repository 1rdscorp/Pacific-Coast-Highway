/**
 * Finds out how a steering wheel works that the game does not know: the player turns it to both sides and presses the pedals, and this
 * watches what moves, on every device that is plugged in, because the pedals may be one of their own. The controls screen shows what to do.
 * Pedals can also be set up without any wheel.
 *
 * Nothing that a device says is taken on trust. Every step compares with where things lay before. The axis that has moved furthest counts, once it is held
 * still or has been let go, and never the first one that twitches. A quarter turn tells how far the wheel turns in all: no browser does.
 *
 * Nobody gets stuck. Whatever does not fit is answered in words. What a wheel may not have goes by itself after a while, because somebody with nothing
 * but a wheel in hand has no button left to say so. And from every step there is a way back to the one before.
 */
import type { Action, Bindings } from '../config/controls';
import { USUAL_ROTATION } from '../config/wheels';
import { AxisTrack, LEAST_TURN } from './AxisTrack';
import type { Controls, DeviceSettings } from './Controls';
import type { Device, Devices } from './Devices';
import { isButton, read } from './parts';
import { Stay } from './Stay';

/** Not every wheel has pedals and paddles, or a button left for the menu. */
type Optional = 'throttle' | 'brake' | 'shiftUp' | 'shiftDown' | 'pause';
/** What the player is asked for. `rest`: let go of everything. */
export type SetupStep = 'rest' | 'left' | 'right' | Optional | 'done';

const ORDER: readonly SetupStep[] = ['rest', 'left', 'right', 'throttle', 'brake', 'shiftUp', 'shiftDown', 'pause', 'done'];
/** Pedals with a plug of their own have nothing else to show. */
const FOR_PEDALS: readonly SetupStep[] = ['rest', 'throttle', 'brake', 'done'];
/** The two turns belong together, and so do the two paddles. The way back leads to the first of the two. */
const SECOND: readonly SetupStep[] = ['right', 'shiftDown'];
const FOR_BUTTONS: readonly SetupStep[] = ['shiftUp', 'shiftDown', 'pause'];
const ASKS: Record<SetupStep, string> = {
  rest: 'Press each pedal all the way down once. Then put the wheel straight and let go of everything.',
  left: 'Turn the wheel a quarter turn to the left, and hold it there.',
  right: 'Now turn it to the right, a quarter turn past straight ahead, and hold it there.',
  throttle: 'Press the gas pedal all the way down, then let it go.',
  brake: 'Press the brake pedal as hard as in an emergency, then let it go.',
  shiftUp: 'Pull the right paddle, or press the button for shifting up.',
  shiftDown: 'Pull the left paddle, or press the button for shifting down.',
  pause: 'Press the button that should open the menu.',
  done: 'That is all. Does the wheel in the picture turn as far as yours? If not, move the slider.',
};
/** The same without a wheel. The browser may not have noticed that there is one. */
const ASKS_FOR_PEDALS: Partial<Record<SetupStep, string>> = {
  rest: 'Press each pedal all the way down once, then let go. If you have a wheel as well, press any button on it.',
  done: 'That is all. Press your pedals once more: the ones in the picture should go down as far.',
};
/** The same once more after something else has come: what is wanted, what that was if it has been found already, and what it is called if it is left out. */
const WORDS: Record<Optional, { wanted: string; taken: string; missing: string }> = {
  throttle: { wanted: 'Press the gas pedal.', taken: 'That is the gas pedal already.', missing: 'the gas pedal' },
  brake: { wanted: 'Press the brake pedal.', taken: 'That is the brake pedal already.', missing: 'the brake pedal' },
  shiftUp: { wanted: 'Pull the right paddle.', taken: 'That one shifts up already.', missing: 'shifting up' },
  shiftDown: { wanted: 'Pull the left paddle.', taken: 'That one shifts down already.', missing: 'shifting down' },
  pause: { wanted: 'Press a button for the menu.', taken: 'That one opens the menu already.', missing: 'the menu button' },
};
/** What may be the reason if nothing turns. */
const NOTHING_TURNS = 'The browser sees nothing turn. Is the wheel in PC mode? Its maker\'s software may help.';
const COARSE = 'Chrome on Linux does not see small movements of this wheel. Turn it further, or use Firefox.';
const isOptional = (step: string): step is Optional => step in WORDS;
const listed = (what: Optional[]): string => new Intl.ListFormat('en').format(what.map((step) => WORDS[step].missing));

/** Seconds: everything has to lie still after the pedals have been pressed, the wheel has to be held, and a pedal has to stay up, for so long. */
const REST = 1.5;
const HOLD = 0.7;
const SETTLES = 0.35;
/** A button that is pressed twice by mistake shall not press anything in the menu when the last step is over: for so many seconds nothing does. */
const SLIP = 0.8;
/** An axis that has not been still for that long, in the first so many seconds, never is. */
const RESTLESS = { still: 0.4, seconds: 5 };
/**
 * Seconds of waiting: for a movement before the first rest, and for that rest, before it says that something moves; for the wheel to go on to the right
 * from where it stands; for a pedal to come up again; for the wheel or a pedal to move at all; and for what is optional, before it goes on without.
 */
const PATIENCE = { stir: 6, rest: 8, leaves: 5, holds: 3, moves: 14, optional: 30 };
/**
 * The wheel counts as straight again when it has come back to this share of how far it was turned, as turned from this share of a quarter turn on, and it
 * stands still as long as it moves by less than this share of one.
 */
const STRAIGHT = 0.35;
const TURNED = 0.8;
const STANDS = 0.1;
/** The wheel has been turned all the way. */
const AT_END = 0.95;
/** A pedal is pressed when it goes at least this far. If that is less than this share of its way, the player may only have tapped it. */
const LEAST_PRESS = 0.3;
const TAPPED = 0.5;
/** An axis that rests further out than this rests at its end, and is a pedal. */
const OUTSIDE = 0.6;
/** The quarter turns to the left and to the right may differ by this much. */
const UNEVEN = 2;
/**
 * The middle between the two turns is that of the axis, unless it is further off than this, degrees: nobody turns by exactly as much to both sides. How the
 * wheel lay at first does not tell by itself. It may not have been quite straight.
 */
const MIDDLE = 10;
const PRESSED = 0.5;
/** How far wheels usually turn, degrees. What is measured goes to the nearest of them if that is within 9%, because nobody turns by exactly 90 degrees. */
const USUAL = [180, 270, 360, 540, 720, 900, 1080, 1440, 1800, 2160, 2520];
const NEAR = 0.09;
/** The triggers of a gamepad. On a wheel that looks like one to the browser they are the pedals. */
const TRIGGERS = [6, 7];

/** A part of a device that does something, and what it reads at rest and all the way. */
interface Part { readonly device: Device; readonly part: string; readonly ends?: [rest: number, full: number] | undefined }
interface Pressed { device: Device; button: number }
/** Without its place in the browser's list, because some wheels are in there twice. */
const nameOf = ({ device, button }: Pressed): string => `${device.id} ${button}`;
/** Something that the menus know about the buttons of a device. */
type Told = (device: Device, part: string) => boolean;

export class WheelSetup {
  step: SetupStep = 'rest';
  /** All that there are for what is plugged in, in their order. */
  steps: readonly SetupStep[];
  /** How far the player has got with this step, 0 to 1, for a bar on the screen. */
  amount = 0;
  /** What went wrong, in words, or null. */
  trouble: string | null = null;
  /** How far the wheel turns from one end to the other, degrees. The player may put that right before `save`. */
  rotation = USUAL_ROTATION;
  private readonly tracks = new Map<string, AxisTrack>();
  /** Axes that never lie still, by the names of their tracks. */
  private readonly restless = new Set<string>();
  /** Buttons that were down when the step began. */
  private down: Set<string>;
  private readonly found = new Map<Action, Part>();
  private steering: { track: AxisTrack; left: number } | null = null;
  /** Seconds since this step began, or since something has happened that has to do with it. */
  private seconds = 0;
  /** Which buttons are down, for how many seconds that has not changed, and what is plugged in. */
  private holding = '';
  private quiet = 0;
  private there = '';
  /** For how many seconds somebody has touched something since the beginning. */
  private stirred = 0;
  /** After a turn that did not count, the wheel is straight again when it is no further than this from where it lay. It has to come back there first. */
  private straight = 0;
  private returning = false;
  /** Where it stands while it should be on its way to the right. */
  private readonly stands = new Stay();
  /** What the player has been asked to do again. The second time it is taken as it is. */
  private readonly doubted = new Set<'all the way' | 'the other way' | 'throttle' | 'brake'>();

  /**
   * `needed` tells whether the menus need a button: it cannot open them as well. Unless it is `ignored` there at the moment it works the menu around this,
   * and is no wrong answer.
   */
  constructor(
    private readonly devices: Devices, private readonly controls: Controls,
    private readonly needed: Told = () => false, private readonly ignored: Told = () => false,
  ) {
    this.down = new Set(this.buttons.map(nameOf));
    this.steps = this.fitting;
  }

  /** What the player should do now, for the screen. */
  get ask(): string {
    if (!this.things.length && this.step !== 'done') return 'Press any button on your wheel, so that the browser notices it.';
    return (this.steps === FOR_PEDALS && ASKS_FOR_PEDALS[this.step]) || ASKS[this.step];
  }

  /** Seconds until it goes on without what it asks for, or null if that cannot be left out. */
  get wait(): number | null {
    return isOptional(this.step) ? Math.max(0, PATIENCE.optional - this.seconds) : null;
  }

  /** Every button is an answer now, or may be the last answer once more. */
  get wantsButtons(): boolean {
    return FOR_BUTTONS.includes(this.step) || (this.step === 'done' && this.seconds < SLIP);
  }

  /** It has waited so long for the wheel or a pedal that the player may need another way out. */
  get waitsInVain(): boolean {
    return this.seconds > PATIENCE.moves;
  }

  /** What has been left out, in words, or null. */
  get missing(): string | null {
    const all = (Object.keys(WORDS) as Optional[]).filter((step) => this.steps.includes(step) && !this.found.has(step));
    return all.length ? listed(all) : null;
  }

  /** It has found out what the wheel is, and not only pedals. */
  get steers(): boolean {
    return this.found.has('left');
  }

  /** Whether this device can have to do with the wheel. A usual gamepad that lies beside it has not. */
  concerns({ board }: Device): boolean {
    return board !== 'pad';
  }

  /** What the player does with the wheel and the pedals at the moment, by what has been found: degrees to the right, and the pedals from 0 to 1. */
  get now(): { turned: number; gas: number; brake: number } {
    const way = (action: Action): number => {
      const { device, part, ends } = this.found.get(action) ?? {};
      const pad = device && this.devices.gamepad(device);
      return pad ? read(pad, part!, ends && { [part!]: ends }) : 0;
    };
    return { turned: ((way('right') - way('left')) * this.rotation) / 2, gas: way('throttle'), brake: way('brake') };
  }

  /** Call at every frame while the screen is open. Goes on to the next step by itself once this one is clear. */
  update(dt: number): void {
    this.seconds += dt;
    this.lookAtPlugs();
    if (!this.things.length) return;
    this.watch(dt);
    const { step } = this;
    if (step === 'rest') this.waitForRest(dt);
    else if (step === 'left' || step === 'right') this.waitForTurn(dt, step);
    else if (step === 'throttle' || step === 'brake') this.waitForPedal(step);
    else if (step !== 'done') this.waitForButton(step);
    if (isOptional(step) && this.step === step && this.wait === 0) {
      this.skip();
      this.trouble = `Went on without ${WORDS[step].missing}.`;
    }
  }

  private lookAtPlugs(): void {
    const there = this.things.map((d) => `${d.index} ${d.id}`).join();
    if (there === this.there) return;
    this.there = there;
    this.seconds = 0; // the player is busy with that
    for (const [name, track] of this.tracks) if (!this.deviceOf(track)) this.tracks.delete(name);
    if (this.step === 'done') return;
    const { fitting } = this;
    const lost = this.steering !== null && !this.deviceOf(this.steering.track);
    if (!lost && fitting === this.steps) return;
    this.steps = fitting;
    this.restart();
    if (lost) this.trouble = 'The wheel was unplugged. Start again from the beginning.';
  }

  /** The steps for what is plugged in now. */
  private get fitting(): readonly SetupStep[] {
    const { things, devices } = this;
    return things.length && !things.some((d) => devices.steers(d)) ? FOR_PEDALS : ORDER;
  }

  private watch(dt: number): void {
    const holding = this.buttons.map(nameOf).join();
    this.quiet = holding === this.holding ? this.quiet + dt : 0;
    this.holding = holding;
    for (const device of this.things) {
      const pad = this.devices.gamepad(device);
      pad?.axes.forEach((value, axis) => this.follow(dt, device, `a${axis}`, value));
      pad?.buttons.forEach(({ value }, button) => { if (this.isTrigger({ device, button })) this.follow(dt, device, `b${button}`, 2 * value - 1); });
    }
  }

  /** An axis, or a trigger, which goes from -1 to 1 here as most pedals do. */
  private follow(dt: number, device: Device, name: string, value: number): void {
    const { id, index } = device;
    const key = `${index} ${name} ${id}`;
    const track = this.tracks.get(key);
    if (track) track.update(dt, value);
    else this.tracks.set(key, new AxisTrack(index, id, name, isButton(name) ? -1 : value, this.devices.isCoarse(id)));
  }

  private get things(): readonly Device[] {
    return this.devices.list.filter((d) => this.concerns(d));
  }

  /** Undefined once it was pulled out. */
  private deviceOf({ device, id }: AxisTrack): Device | undefined {
    return this.things.find((d) => d.index === device && d.id === id);
  }

  /** Every axis and trigger that can be of use. */
  private get axes(): AxisTrack[] {
    return [...this.tracks].filter(([name, t]) => !t.isPad && !this.restless.has(name) && this.deviceOf(t)).map(([, t]) => t);
  }

  /** The one that the wheel turns has been found, and this is it. Some wheels are in the browser's list twice. */
  private isWheel({ id, name }: AxisTrack): boolean {
    const wheel = this.steering?.track;
    return wheel?.id === id && wheel.name === name;
  }

  /** Buttons that are down now. Those of a shifter stay down for as long as a gear is in. */
  private get buttons(): Pressed[] {
    return this.things.flatMap((device) => (this.devices.gamepad(device)?.buttons ?? []).flatMap(({ value }, button) => (value > PRESSED ? [{ device, button }] : [])));
  }

  /** The first of those that have gone down since the step began. */
  private get pressed(): Pressed | undefined {
    const now = this.buttons;
    const names = now.map(nameOf);
    for (const name of this.down) if (!names.includes(name)) this.down.delete(name);
    return now.find((_, i) => !this.down.has(names[i]!));
  }

  /** A pedal that is a button to the browser, because the wheel looks like a gamepad to it. */
  private isTrigger({ device, button }: Pressed): boolean {
    return !this.devices.isPlain(device.board, `b${button}`) || (TRIGGERS.includes(button) && this.devices.gamepad(device)?.mapping === 'standard');
  }

  private isCommand({ device, button }: Pressed): boolean {
    return this.needed(device, `b${button}`) && !this.ignored(device, `b${button}`);
  }

  private go(step: SetupStep, trouble: string | null = null): void {
    this.step = step;
    this.trouble = trouble;
    this.amount = 0;
    this.seconds = 0;
    this.returning = true;
    this.stands.begin(0);
    for (const t of this.tracks.values()) t.begin();
    this.down = new Set(this.buttons.map(nameOf));
  }

  private next(): void {
    this.go(this.steps[this.steps.indexOf(this.step) + 1]!);
  }

  /** The player has done something else than was asked for. */
  private wrong(what: string, wanted: string): void {
    const trouble = `${what} ${wanted}`;
    if (trouble === this.trouble) return;
    this.trouble = trouble;
    this.seconds = 0;
  }

  private waitForRest(dt: number): void {
    if (this.seconds > RESTLESS.seconds) for (const [name, t] of this.tracks) if (t.longest < RESTLESS.still) this.restless.add(name);
    if (this.stirred || this.pressed || this.axes.some((t) => t.moved > LEAST_TURN)) this.stirred += dt;
    const nobody = !this.stirred && this.seconds > PATIENCE.stir;
    const rests = Math.min(nobody ? REST : this.stirred, this.quiet, ...this.axes.map((t) => t.rests));
    this.amount = Math.min(1, this.stirred ? rests / REST : this.seconds / PATIENCE.stir);
    if (rests >= REST) {
      for (const t of this.tracks.values()) t.lies();
      this.straight = 0;
      this.next();
    } else if (this.seconds > PATIENCE.rest) this.trouble = 'Something is still moving. Take your hands and feet off.';
  }

  private isStraight(track: AxisTrack): boolean {
    return Math.abs(track.off) < Math.max(track.leaves, this.straight);
  }

  /** Asks for the turn to the left once more. It counts as soon as the wheel is straight. */
  private again(track: AxisTrack | undefined, why = ''): void {
    this.straight = STRAIGHT * Math.abs(track?.off ?? 0);
    const turned = track && !this.isStraight(track);
    this.steering = null;
    this.go('left', [why, turned && 'Put the wheel straight first.'].filter(Boolean).join(' ') || null);
  }

  private waitForTurn(dt: number, step: 'left' | 'right'): void {
    const { steering, axes } = this;
    const wheels = axes.filter((t) => Math.abs(t.lay) < OUTSIDE).sort((a, b) => Math.abs(b.off) - Math.abs(a.off));
    this.amount = 0;
    if (step === 'left') {
      if (wheels.every((t) => this.isStraight(t))) this.returning = false;
      if (this.returning) return;
    } else this.stands.update(dt, steering!.track.off, STANDS * Math.abs(steering!.left));
    // to the right of where it lay it has to be on the other side than before
    const turn = wheels.find((t) => !this.isStraight(t) && !(this.isWheel(t) && Math.sign(t.off) === Math.sign(steering!.left)));
    if (!turn) {
      this.seeNoTurn(step);
      return;
    }
    this.seconds = 0;
    this.amount = Math.min(1, turn.held / HOLD);
    if (turn.held < HOLD) return;
    if (Math.abs(turn.value) > AT_END && this.doubt('all the way')) this.again(turn, 'That was all the way.');
    else if (step === 'left' && turn.off > 0 && this.doubt('the other way')) this.again(turn, 'That looked like a turn to the right.');
    else if (step === 'left') {
      this.steering = { track: turn, left: turn.off };
      this.next();
    } else if (!this.isWheel(turn)) this.again(turn, 'That was another part than before.');
    else this.measure(turn, steering!.left);
  }

  private seeNoTurn(step: 'left' | 'right'): void {
    const { pressed, axes } = this;
    const wheel = this.steering?.track;
    if (axes.some((t) => Math.abs(t.lay) >= OUTSIDE && t.moved > PRESSED)) this.wrong('That was a pedal.', 'Turn the wheel.');
    else if (pressed && !this.isCommand(pressed)) this.wrong('That was a button.', 'Turn the wheel.');
    else if (step === 'left' || !wheel) {
      if (this.waitsInVain) this.trouble = this.things.some(({ id }) => this.devices.isCoarse(id)) ? COARSE : NOTHING_TURNS;
    } else if (this.stands.seconds > PATIENCE.leaves) {
      this.trouble = this.isStraight(wheel) ? 'That is straight ahead. Turn it on to the right, a quarter turn.'
        : 'It is still turned to the left. Turn it to the right, past straight ahead.';
    }
  }

  /** Once for each thing that is unlikely but possible, such as a wheel that turns only half way round, or a brake pedal that hardly gives way. */
  private doubt(what: 'all the way' | 'the other way' | 'throttle' | 'brake'): boolean {
    const first = !this.doubted.has(what);
    this.doubted.add(what);
    return first;
  }

  /** The wheel has been held a quarter turn to the left, that far off the middle, and now one to the right. */
  private measure(track: AxisTrack, left: number): void {
    const [a, b] = [Math.abs(left), Math.abs(track.off)].map((way) => this.devices.real(track.id, way)) as [number, number];
    if (Math.max(a, b) > UNEVEN * Math.min(a, b)) {
      this.again(track, 'The two turns were not alike.');
      return;
    }
    const degrees = 360 / (a + b);
    const usual = USUAL.reduce((p, q) => (Math.abs(Math.log(q / degrees)) < Math.abs(Math.log(p / degrees)) ? q : p));
    this.rotation = Math.abs(usual / degrees - 1) < NEAR ? usual : Math.round(degrees / 10) * 10;
    const middle = track.lay + (left + track.off) / 2;
    const ends = (end: number): Part['ends'] => (Math.abs(middle) * (this.rotation / 2) < MIDDLE ? undefined : [round(track.lay), Math.sign(end)]);
    const half = (end: number): Part => ({ device: this.deviceOf(track)!, part: `${track.name}${end > 0 ? '+' : '-'}`, ends: ends(end) });
    this.found.set('left', half(left));
    this.found.set('right', half(-left));
    this.next();
  }

  /** What may be a pedal: everything but the wheel, that first which has moved furthest in this step. */
  private get pedals(): AxisTrack[] {
    return this.axes.filter((t) => !this.isWheel(t)).sort((a, b) => b.moved - a.moved);
  }

  /** The wheel has been turned in this step, and is not only on its way back from the last one. */
  private get turnedAgain(): boolean {
    if (!this.steering) return false;
    const { track, left } = this.steering;
    const [off, quarter] = [Math.abs(track.off), Math.abs(left)];
    if (off < STRAIGHT * quarter) this.returning = false;
    return !this.returning && off > TURNED * quarter;
  }

  private waitForPedal(step: 'throttle' | 'brake'): void {
    const { pedals, turnedAgain, pressed } = this;
    const { wanted } = WORDS[step];
    const [mover] = pedals;
    const far = mover?.moved ?? 0;
    this.amount = Math.min(1, far / 2);
    const way = (t: AxisTrack) => (t.pressed && t.still > SETTLES ? Math.abs(t.pressed.full - t.pressed.rest) : 0);
    const best = pedals.reduce<AxisTrack | null>((a, b) => (way(b) > Math.max(LEAST_PRESS, a ? way(a) : 0) ? b : a), null);
    if (best) {
      const { rest, full } = best.pressed!;
      const whole = Math.abs(Math.sign(full - rest) - rest); // from where it rests to the end of what it can tell
      const tapped = Math.abs(best.furthest(rest, full) - rest) < TAPPED * whole;
      if (tapped && this.doubt(step)) this.go(step, 'That was only a little of its way. Press it as far as it goes.');
      else this.keep(step, pedal(this.deviceOf(best)!, best, rest, full));
    } else if (far > LEAST_PRESS) {
      if (mover!.still < SETTLES) this.seconds = 0;
      else if (mover!.still > PATIENCE.holds) this.trouble = 'Now let it go.';
    } else if (pressed && !this.isCommand(pressed)) this.wrong('That was a button.', wanted);
    else if (turnedAgain) this.wrong('That was the wheel.', wanted);
    else if (this.waitsInVain) this.trouble = 'The browser sees no pedal move. If your pedals have a plug of their own, unplug them and plug them in again.';
  }

  private waitForButton(step: 'shiftUp' | 'shiftDown' | 'pause'): void {
    const { pedals: [mover], turnedAgain, pressed } = this;
    const { wanted } = WORDS[step];
    if (pressed) this.keep(step, { device: pressed.device, part: `b${pressed.button}` });
    else if (mover && mover.moved > LEAST_PRESS) this.wrong('That was a pedal.', wanted);
    else if (turnedAgain) this.wrong('That was the wheel.', wanted);
  }

  private keep(step: Optional, part: Part): void {
    const [taken] = [...this.found].find(([, q]) => q.device.id === part.device.id && q.part === part.part) ?? [];
    if (taken) this.go(step, isOptional(taken) ? `${WORDS[taken].taken} ${WORDS[step].wanted}` : `That was the wheel. ${WORDS[step].wanted}`);
    else if (step === 'pause' && this.needed(part.device, part.part)) this.go(step, 'The menus need that one. Press another button.');
    else {
      this.found.set(step, part);
      this.next();
    }
  }

  /** There is no such pedal, or no such button. */
  skip(): void {
    if (isOptional(this.step)) this.next();
  }

  /** To the step before, to do it once more. What has been found from there on is forgotten. False if there is none. */
  back(): boolean {
    const { steps } = this;
    const before = steps.indexOf(this.step) - 1;
    const to = steps[SECOND.includes(steps[before]!) ? before - 1 : before];
    if (!to) return false;
    for (const step of ORDER.slice(ORDER.indexOf(to))) this.found.delete(step as Action);
    if (to === 'rest') this.restart();
    else if (to === 'left') this.again(this.steering?.track);
    else this.go(to);
    return true;
  }

  /** From the first step again. */
  restart(): void {
    this.found.clear();
    this.restless.clear();
    this.doubted.clear();
    this.tracks.clear();
    this.steering = null;
    this.stirred = 0;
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
      const ends: DeviceSettings['ends'] = { ...before.ends };
      for (const [, { part, ends: own }] of mine) {
        if (own) ends[part] = own;
        else delete ends[part];
      }
      const steers = id === this.found.get('left')?.device.id;
      controls.setDevice(id, { kind: 'wheel', found: { ...before.found, ...found }, ends, ...(steers ? { measured: this.rotation, rotation: undefined } : {}) });
      devices.renew(); // it has a board of its own from here on
      for (const [action] of mine) controls.reset(id, action); // whatever the player had given it before
    }
  }
}

/** The pedal that rests at `rest` and has been pressed to `full`. Whenever it goes further while all this is still open, that is its end. */
function pedal(device: Device, track: AxisTrack, rest: number, full: number): Part {
  const { name } = track;
  const own = (v: number): number => round(isButton(name) ? (v + 1) / 2 : v);
  return {
    device, part: isButton(name) ? name : `${Math.abs(rest) > OUTSIDE ? 'A' : 'a'}${name.slice(1)}${full < rest ? '-' : '+'}`,
    get ends(): [number, number] { return [own(rest), own(track.furthest(rest, full))]; },
  };
}

const round = (v: number): number => Math.round(v * 1000) / 1000;

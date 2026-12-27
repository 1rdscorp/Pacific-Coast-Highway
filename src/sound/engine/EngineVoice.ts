/**
 * The sound of one running engine, worked out from what happens in it: every firing pushes on the mounts, knocks on the block and,
 * a little later, bursts out through the exhaust, and every stroke in between draws in air. It knows nothing of the browser: it fills
 * arrays, in an audio worklet as well as in a test.
 */
import type { EngineSpec, EngineState } from './EngineSpec';
import { Chance, Echoes, Muffle, type Piece, Pipe, Pulses, shape, Tones, Whistle } from './parts';

/** Gas that bursts out when the valve opens, and is then pushed out by the piston. */
const BURST = shape((x) => (1 - Math.exp(-((x / 0.05) ** 2))) * Math.exp(-x / 0.13) * (1 - x) ** 2 + 0.16 * Math.sin(Math.PI * x) ** 2);
/** The same without the piston: the engine brake opens the valve when the cylinder is smallest. */
const BANG = shape((x) => (1 - Math.exp(-((x / 0.045) ** 2))) * Math.exp(-x / 0.16) * (1 - x) ** 2);
/** Air that a piston draws in. */
const DRAW = shape((x) => Math.sin(Math.PI * x) ** 2 * (1 - 0.35 * x));
/** The push of a firing on the crankshaft: up quickly, down slowly. */
const PUSH = shape((x) => (1 - Math.exp(-((x / 0.09) ** 2))) * Math.exp(-x / 0.24) * (1 - x) ** 2);

/** Longest piece that is worked out at once, samples. Loudness and pitch stay the same within it, and every firing begins one of its own. */
const PIECE = 32;
/** Seconds in which it follows the load. */
const FOLLOW = 0.012;
/** Length of a pulse for which its strength is given, seconds: a shorter one is stronger, because the same gas goes through it. */
const USUAL = 0.01;
/** The rushing of gas has little above this, hertz; and in the muffler the gusts of single pulses run together within so many seconds. */
const RUSH = 2600;
const CALM = 0.012;
/** From here on up the change of the flow is louder than the flow itself, hertz. */
const SPREAD = 200;
/** Below this less and less is given out, hertz: most loudspeakers can do nothing with it, and in headphones a hum that never ends tires. */
const LOWEST = 45;

/** Values that follow others slowly. They are kept in an array, because numbers that change all the time are slow inside an object. */
const enum Slow { rumble, wind, flow, gap, knock, tick, steadyFront, steadyRear, count }

interface Event { at: number; cylinder: number }
const piece = (): Piece => new Float64Array(PIECE);
const clamp = (x: number, low: number, high: number): number => Math.min(Math.max(x, low), high);

export class EngineVoice {
  /** Phase of the 720 degrees, 0 to 1. */
  private turn: number;
  private rpm: number;
  private load = 0;
  private brake = 0;
  private inside = 1;
  /** How fast the turbocharger turns, 0 to 1. */
  private spool = 0;
  /** Where the limiter is between giving the fuel back and doing so again, 0 to 1. */
  private beat = 0;
  private wander = 0;
  private wanderTo = 0;
  /** When in the cycle cylinders fire, open their exhaust valves and draw in air, and which of these comes next. */
  private readonly firings: Event[];
  private readonly openings: Event[];
  private readonly strokes: Event[];
  private readonly next = [0, 0, 0];
  private nextTick = 0;
  /** Phase at which the next of all these is due. */
  private due = 0;
  /** How hard each cylinder has fired, for its exhaust later, and how hard the engine brake has used it. */
  private readonly fired: Float64Array;
  private readonly braked: Float64Array;

  private readonly bursts = new Pulses(BURST);
  private readonly bangs = new Pulses(BANG);
  private readonly draws = new Pulses(DRAW);
  private readonly pushes = new Pulses(PUSH);
  private readonly pipe: Pipe;
  private readonly muffler: Muffle;
  private readonly exhaustTones: Tones;
  private readonly intakeTones: Tones;
  private readonly blockTones: Tones;
  private readonly rushTones: Tones;
  private readonly ground: Echoes;
  private readonly cabin: { edge: Muffle; tones: Tones; roar: Tones; echoes: Echoes } | null = null;
  private readonly whines: Whistle[];
  private readonly shaking = new Whistle();
  private readonly whistle = new Whistle();
  private readonly chance: Chance;
  private readonly slow = new Float64Array(Slow.count);

  private readonly hissA = piece();
  private readonly hissB = piece();
  private readonly gas = piece();
  private readonly tail = piece();
  private readonly air = piece();
  private readonly drawn = piece();
  private readonly hit = piece();
  private readonly metal = piece();
  private readonly sings = piece();
  private readonly push = piece();
  private readonly body = piece();
  private readonly heard = piece();
  private readonly outFront = piece();
  private readonly outRear = piece();

  constructor(readonly spec: EngineSpec, readonly rate: number, seed = 1) {
    const { fires, exhaust, intake, block, inside, outside, whine } = spec;
    this.chance = new Chance(seed);
    this.rpm = spec.idleRpm;
    const after = (degrees: number): Event[] => fires.map((at, cylinder) => ({ at: ((at + degrees) % 720) / 720, cylinder })).sort((a, b) => a.at - b.at);
    this.firings = after(0);
    this.openings = after(exhaust.opens);
    // every cylinder draws in air a turn after it has fired
    this.strokes = after(370);
    // two engines of a kind do not run in step
    this.turn = (this.chance.even() + 1) / 2;
    this.fired = new Float64Array(fires.length).fill(spec.idling);
    this.braked = new Float64Array(fires.length);
    this.pipe = new Pipe(...exhaust.pipe, rate);
    this.muffler = new Muffle(exhaust.muffler, rate);
    this.exhaustTones = new Tones(exhaust.tones, rate);
    this.intakeTones = new Tones(intake?.tones ?? [], rate);
    this.blockTones = new Tones(block.tones, rate);
    this.rushTones = new Tones([[5200, 0.8, 1]], rate);
    this.ground = new Echoes(outside.echoes, rate);
    if (inside) this.cabin = { edge: new Muffle(inside.edge, rate), tones: new Tones(inside.tones, rate), roar: new Tones(inside.roar, rate), echoes: new Echoes(inside.echoes, rate) };
    this.whines = (whine ?? []).map(() => new Whistle());
  }

  /**
   * Fills `front` with what comes from the engine itself and `rear` with what comes out of the exhaust, from sample `from` to `to`,
   * while the engine goes from what it did before to `state`. For the driver's ears everything is in `front`.
   */
  render(front: Float32Array, rear: Float32Array, from: number, to: number, state: EngineState): void {
    const { rate, spec } = this;
    const goal = clamp(state.rpm, 1, spec.topRpm * 1.5);
    const load = clamp(state.load, -1, 1);
    const brake = clamp(state.brake, 0, 1);
    const faster = (goal - this.rpm) / (to - from);
    const further = (state.inside - this.inside) / (to - from);
    let at = from;
    while (at < to) {
      const turnStep = (this.rpm * (1 + this.wander)) / 120 / rate;
      if (this.turn >= this.due) this.happens(turnStep);
      const n = Math.min(PIECE, to - at, Math.max(1, Math.ceil((this.due - this.turn) / turnStep)));
      const seconds = n / rate;
      const follow = 1 - Math.exp(-seconds / FOLLOW);
      this.load += ((this.burns(state.cut, seconds) ? load : -1) - this.load) * follow;
      this.brake += (brake - this.brake) * follow;
      this.rpm += faster * n;
      this.inside += further * n;
      // idle is never quite even; pulling makes it nearly so
      if (this.chance.even() > 1 - 12 * seconds) {
        this.wanderTo = this.chance.normal() * spec.hunt * (0.1 + Math.max(0, 1 - Math.max(this.load, 0) * 3) * Math.max(0, 2 - this.rpm / spec.idleRpm));
      }
      this.wander += (this.wanderTo - this.wander) * seconds * 5;
      this.work(n, turnStep, state.boost);
      for (let i = 0; i < n; i++) {
        front[at + i] = this.outFront[i]!;
        rear[at + i] = this.outRear[i]!;
      }
      this.turn += turnStep * n;
      at += n;
    }
    this.rpm = goal;
    this.inside = state.inside;
  }

  /** Whether it gets the fuel that it wants. Its limiter takes it away and gives it back in an even beat, however slowly the game looks at it. */
  private burns(cut: number, seconds: number): boolean {
    const { limiter } = this.spec;
    if (!limiter || cut < 0.5) {
      this.beat = 0;
      return true;
    }
    this.beat = (this.beat + limiter.beats * seconds) % 1;
    return this.beat < limiter.burns;
  }

  /** Works out the next `n` samples, within which nothing begins. */
  private work(n: number, turnStep: number, boost: number): void {
    const { spec, rate, load, rpm, slow, chance } = this;
    const { hissA, hissB, gas, tail, air, drawn, hit, metal, sings, push, body, heard, outFront, outRear } = this;
    const { exhaust, intake, mounts, block, outside, turbo } = spec;
    const inside = spec.inside ? this.inside : 0;
    const outdoors = 1 - inside;
    const speed = rpm / spec.topRpm;
    const pulling = Math.max(load, 0);
    chance.fill(hissA, n);
    chance.fill(hissB, n);

    // the exhaust: pulses, and gas that rushes with them, through pipe and muffler
    gas.fill(0);
    this.bursts.add(gas, n);
    if (spec.brake) this.bangs.add(gas, n);
    const soft = 1 - Math.exp((-2 * Math.PI * RUSH) / rate);
    const calm = 1 - Math.exp(-1 / (CALM * rate));
    let rumble = slow[Slow.rumble]!;
    let wind = slow[Slow.wind]!;
    for (let i = 0; i < n; i++) {
      const g = gas[i]!;
      const strong = Math.abs(g);
      rumble += (hissB[i]! - rumble) * soft;
      wind += (strong - wind) * calm;
      gas[i] = g + exhaust.rush * rumble * (0.4 * strong + 0.8 * wind);
    }
    slow[Slow.rumble] = rumble;
    slow[Slow.wind] = wind;
    this.pipe.pass(gas, n);
    tail.fill(0);
    this.muffler.add(gas, tail, n);
    this.exhaustTones.add(gas, tail, n);
    // far off one hears the change of the flow
    const spread = rate / (2 * Math.PI * SPREAD);
    let flow = slow[Slow.flow]!;
    for (let i = 0; i < n; i++) {
      const now = tail[i]!;
      tail[i] = (now - flow) * spread + exhaust.near * now;
      flow = now;
    }
    slow[Slow.flow] = flow;

    // the intake, which the throttle opens
    drawn.fill(0);
    if (intake) {
      const breath = intake.closed + (1 - intake.closed) * Math.min(1, spec.idling * 0.3 + pulling * (1.6 - 0.6 * pulling));
      air.fill(0);
      this.draws.add(air, n);
      for (let i = 0; i < n; i++) air[i] = air[i]! * breath * (1 + intake.rush * hissA[i]!);
      this.intakeTones.add(air, drawn, n);
    }

    // the metal
    const hum = block.hum * (0.3 + 0.7 * speed) * (0.7 + 0.3 * pulling);
    const knockFades = Math.exp(-1000 / (block.knockTime * rate));
    const tickFades = Math.exp(-1000 / (block.tickTime * rate));
    let knock = slow[Slow.knock]!;
    let tick = slow[Slow.tick]!;
    for (let i = 0; i < n; i++) {
      hit[i] = hissA[i]! * (knock + tick + hum);
      knock *= knockFades;
      tick *= tickFades;
    }
    slow[Slow.knock] = knock;
    slow[Slow.tick] = tick;
    metal.fill(0);
    this.blockTones.add(hit, metal, n);

    // gears, belts and turbocharger
    sings.fill(0);
    if (spec.whine) {
      const loud = speed * (0.25 + 0.75 * Math.abs(load));
      for (let k = 0; k < spec.whine.length; k++) this.whines[k]!.add(sings, n, turnStep * 2 * spec.whine[k]![0], spec.whine[k]![1] * loud);
    }
    if (turbo) {
      const blows = boost >= 0 ? boost : pulling;
      const wanted = Math.min(1, 0.12 + 0.2 * speed + 0.75 * blows * Math.min(1, speed * 1.4) + 0.55 * this.brake * speed);
      this.spool += (wanted - this.spool) * (1 - Math.exp(-n / rate / turbo.lag));
      const loud = this.spool ** 3;
      this.whistle.add(sings, n, ((this.spool * turbo.topRpm * turbo.blades) / 60 / rate) * (1 + 0.02 * rumble), turbo.whistle * loud);
      for (let i = 0; i < n; i++) hissB[i] = hissB[i]! * turbo.rush * loud;
      this.rushTones.add(hissB, sings, n);
    }

    push.fill(0);
    this.pushes.add(push, n);
    outFront.fill(0);
    if (inside > 0 && spec.inside && this.cabin) {
      const cabin = spec.inside;
      if (mounts.shake > 0) this.shaking.add(push, n, turnStep * 4, mounts.shake * speed * speed);
      const [share, edge] = cabin.leak;
      const fades = 1 - Math.exp((-2 * Math.PI * edge) / rate);
      let gap = slow[Slow.gap]!;
      for (let i = 0; i < n; i++) {
        const b = cabin.mounts * push[i]! + cabin.exhaust * tail[i]! + cabin.intake * drawn[i]! + cabin.block * metal[i]!;
        gap += (b - gap) * fades;
        body[i] = b;
        heard[i] = share * gap;
      }
      slow[Slow.gap] = gap;
      this.cabin.edge.add(body, heard, n);
      this.cabin.tones.add(body, heard, n);
      this.cabin.roar.add(tail, heard, n);
      for (let i = 0; i < n; i++) outFront[i] = heard[i]! + cabin.whine * sings[i]!;
      this.cabin.echoes.add(heard, outFront, n);
      for (let i = 0; i < n; i++) outFront[i] = outFront[i]! * inside;
    }
    outRear.fill(0);
    if (outdoors > 0) {
      for (let i = 0; i < n; i++) {
        outFront[i] = outFront[i]! + outdoors * (outside.block * metal[i]! + outside.intake * drawn[i]! + outside.whine * sings[i]!);
        tail[i] = tail[i]! * outdoors * outside.exhaust;
        outRear[i] = tail[i]!;
      }
      this.ground.add(tail, outRear, n);
    }

    // an engine that is running down gets silent
    const runs = Math.min(1, rpm / (0.4 * spec.idleRpm));
    const settle = (2 * Math.PI * LOWEST) / rate;
    let steadyFront = slow[Slow.steadyFront]!;
    let steadyRear = slow[Slow.steadyRear]!;
    for (let i = 0; i < n; i++) {
      const a = outFront[i]! * runs;
      const b = outRear[i]! * runs;
      steadyFront += (a - steadyFront) * settle;
      steadyRear += (b - steadyRear) * settle;
      outFront[i] = a - steadyFront;
      outRear[i] = b - steadyRear;
    }
    slow[Slow.steadyFront] = steadyFront;
    slow[Slow.steadyRear] = steadyRear;
  }

  /** Starts what begins at this point of the cycle, to a fraction of a sample, and finds out when something begins next. */
  private happens(turnStep: number): void {
    const { next, firings, openings, strokes, spec } = this;
    if (this.turn >= 1) {
      this.turn -= 1;
      next.fill(0);
      this.nextTick = 0;
    }
    const { turn } = this;
    while (next[0]! < firings.length && turn >= firings[next[0]!]!.at) this.fire(firings[next[0]!]!.cylinder, (turn - firings[next[0]!++]!.at) / turnStep);
    while (next[1]! < openings.length && turn >= openings[next[1]!]!.at) this.burst(openings[next[1]!]!.cylinder, (turn - openings[next[1]!++]!.at) / turnStep);
    while (next[2]! < strokes.length && turn >= strokes[next[2]!]!.at) this.draw(strokes[next[2]!]!.cylinder, (turn - strokes[next[2]!++]!.at) / turnStep);
    const { ticks, tick } = spec.block;
    if (turn * ticks >= this.nextTick) {
      this.nextTick = Math.floor(turn * ticks) + 1;
      const loud = tick * (0.55 + 0.45 * Math.min(1, (this.rpm / spec.topRpm) * 1.5));
      this.slow[Slow.tick] = this.slow[Slow.tick]! + loud * Math.max(0.1, 1 + 0.5 * this.chance.normal());
    }
    this.due = Math.min(firings[next[0]!]?.at ?? 1, openings[next[1]!]?.at ?? 1, strokes[next[2]!]?.at ?? 1, this.nextTick / ticks);
  }

  /** `late` is how many samples ago it should have begun. */
  private fire(cylinder: number, late: number): void {
    const { spec, load, chance, slow } = this;
    const { rough, mounts, block, idling, brake } = spec;
    const burns = load >= 0 ? idling + (1 - idling) * load : idling * (1 + load);
    const varies = rough.light + (rough.heavy - rough.light) * Math.min(1, burns * 1.5);
    const strong = Math.max(0, spec.strength[cylinder]! * (1 + varies * chance.normal()));
    this.fired[cylinder] = burns * strong;
    // even without fuel the air is squeezed, which pushes too
    this.pushes.start((burns * strong + mounts.coasting) * mounts.strength[cylinder]!, this.lasts(mounts.degrees, 60), -late);
    if (burns > 0.01) {
      const [light, half, full] = block.knock;
      const loud = load < 0.5 ? light + (half - light) * Math.max(0, load) * 2 : half + (full - half) * (load * 2 - 1);
      slow[Slow.knock] = slow[Slow.knock]! + loud * Math.min(1, burns / idling) * Math.max(0.1, strong * (1 + 0.6 * varies * chance.normal() + 0.25 * chance.even()));
    }

    // the engine brake opens the exhaust valve just as the piston has squeezed the air most
    this.braked[cylinder] = 0;
    if (!brake || this.brake < 0.02) return;
    const step = Math.min(brake.steps.length, Math.max(1, Math.ceil(this.brake * brake.steps.length - 0.1)));
    if (!brake.steps[step - 1]!.includes(cylinder)) return;
    const bang = Math.min(1, (this.brake * brake.steps.length) / step) * (this.rpm / 2000) * spec.strength[cylinder]! * (1 + 0.05 * chance.normal());
    this.braked[cylinder] = bang;
    const length = this.lasts(brake.degrees, brake.longest);
    this.bangs.start((brake.strength[step - 1]! * bang * USUAL * this.rate) / length, length, this.detour(cylinder) - late);
    slow[Slow.knock] = slow[Slow.knock]! + brake.knock * bang;
  }

  private burst(cylinder: number, late: number): void {
    const { spec, load, chance, rpm } = this;
    const { exhaust, idling } = spec;
    // while it is only pushed along the pulses fade, and what is left of them may even suck
    const pushed = load < 0 ? -load * exhaust.coasting * (0.4 + (0.6 * rpm) / spec.topRpm) * (1 + 0.15 * chance.normal()) * spec.strength[cylinder]! : 0;
    // the engine brake has let most of the air out already
    const size = (this.fired[cylinder]! + pushed + 0.02 * idling) * (this.braked[cylinder]! > 0 ? 0.4 : 1);
    const length = this.lasts(exhaust.degrees, exhaust.longest) * (1 + 0.04 * chance.normal());
    this.bursts.start((size * USUAL * this.rate) / length, length, this.detour(cylinder) - late);
  }

  private draw(cylinder: number, late: number): void {
    const { spec, chance } = this;
    if (!spec.intake) return;
    const length = this.lasts(spec.intake.degrees, 40);
    this.draws.start((spec.strength[cylinder]! * (1 + 0.05 * chance.normal()) * USUAL * this.rate) / length, length, this.detour(cylinder) / 2 - late);
  }

  /** Samples that something takes that lasts so many degrees, but no longer than so many milliseconds. */
  private lasts(degrees: number, longest: number): number {
    return this.rate / ((6 * this.rpm) / degrees + 1000 / longest);
  }

  /** Samples that the gas of a cylinder needs longer than that of others. */
  private detour(cylinder: number): number {
    return (this.spec.detour[cylinder]! / 1000) * this.rate;
  }
}

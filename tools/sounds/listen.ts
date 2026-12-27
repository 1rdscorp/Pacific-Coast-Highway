/**
 * Plays a drive in the page, faster than real time, and keeps what the loudspeakers would give: the whole, and every voice alone. tests/e2e/listen.mjs starts it and writes that into files.
 * Nothing is painted meanwhile.
 */
import type { Game } from '../../src/game/Game';
import type { DriveInput } from '../../src/input/Input';
import { limiter } from '../../src/sound/Desk';
import { DRIVES, type Drive, type Step } from './drives';

export interface Wish {
  drive: string | Drive;
  seconds?: number;
  /** Instead of the place where the drive begins; and which way it goes: 1 with the route, -1 back. */
  from?: string | number;
  way?: 1 | -1;
  /** View at the start. */
  view?: Step['view'];
  fps?: number;
}
export interface Heard {
  rate: number;
  /** The two channels of the whole. */
  whole: Float32Array[];
  /** The two channels of every voice alone, before the limiter. */
  voices: Record<string, Float32Array[]>;
  /** For every frame: seconds, speed, engine speed, how loud all that lasts is at the ear in real life (dBA), and what the voices give to it. */
  log: { t: number; mph: number; rpm: number; load: number; gear: number; dBA: number; levels: number[] }[];
}

const RATE = 48000;
/** Frames after which the page may fetch what it needs. */
const BREATHE = 10;
/** Nobody waits longer than this until a truck rolls, seconds. */
const LONGEST = 90;
const pause = (): Promise<void> => new Promise((done) => { setTimeout(done); });

export async function listen(game: Game, wish: Wish): Promise<Heard> {
  const drive = typeof wish.drive === 'string' ? DRIVES[wish.drive] : wish.drive;
  if (!drive) throw new Error(`There is no drive called ${wish.drive as string}. There are: ${Object.keys(DRIVES).join(', ')}`);
  const { fps = 60, seconds = drive.seconds, from = drive.from, way = 1 } = wish;
  if (typeof from === 'string') game.start(from, way);
  else {
    game.ui.playing();
    game.goTo(from, way);
  }
  await (window as unknown as { inPage: { arrive(): Promise<void> } }).inPage.arrive();
  const idle = { painter: game.renderer.render, scenery: game.world!.update };
  game.renderer.render = game.world!.update = () => {};

  const plan = new Plan(game, drive, wish.view ?? 'seat');
  await plan.gather(drive.rolls ?? 0);
  const names: string[] = [];
  // two channels for the whole and two for every voice; a browser can do 32
  const count = 2 + 2 * game.sound.voices;
  const context = new OfflineAudioContext(count, seconds * RATE, RATE);
  const channels = new ChannelMergerNode(context, { numberOfInputs: count });
  context.destination.channelInterpretation = 'discrete';
  channels.connect(context.destination);
  const stereo = (sound: AudioNode, pair: number): void => {
    const split = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
    sound.connect(new GainNode(context, { channelCount: 2, channelCountMode: 'explicit' })).connect(split); // a mono sound has to come out on both sides
    for (const side of [0, 1]) split.connect(channels, side, pair * 2 + side);
  };
  const whole = new GainNode(context);
  stereo(limiter(whole), 0);
  const mix = await game.sound.record(context, (name) => {
    const alone = new GainNode(context);
    names.push(name);
    alone.connect(whole);
    stereo(alone, names.length);
    return alone;
  });

  const log: Heard['log'] = [];
  const frame = (k: number): void => {
    plan.before(k / fps);
    game.frame(1 / fps);
    plan.after();
    const { engineNote, speed, dash } = game.vehicle!;
    log.push({ t: k / fps, mph: speed * 2.237, rpm: engineNote.rpm, load: engineNote.load, gear: dash.gear, dBA: mix.total, levels: [...mix.levels] });
  };
  for (let k = 1; k < seconds * fps; k++) {
    void context.suspend(k / fps).then(async () => {
      if (k % BREATHE === 0) await pause();
      frame(k);
      void context.resume();
    });
  }
  frame(0);
  await pause();
  const heard = await context.startRendering();
  plan.end();
  game.renderer.render = idle.painter;
  game.world!.update = idle.scenery;
  const pair = (k: number): Float32Array[] => [heard.getChannelData(2 * k), heard.getChannelData(2 * k + 1)];
  return { rate: RATE, whole: pair(0), voices: Object.fromEntries(names.map((name, k) => [name, pair(k + 1)])), log };
}

/** Does what the plan of a drive says. */
class Plan {
  private readonly now: Step = { at: 0 };
  private next = 0;
  private readonly drives: (x: number, z: number, heading: number, speed: number, out: DriveInput) => void;

  constructor(private readonly game: Game, private readonly drive: Drive, view: NonNullable<Step['view']>) {
    const pilot = game.autopilot!;
    this.drives = pilot.drive;
    game.cameras!.mode = view;
    game.setAutodrive(true);
    pilot.drive = (x, z, heading, speed, out) => {
      this.drives.call(pilot, x, z, heading, speed, out);
      this.pedals(speed * 2.237, out);
    };
  }

  /** Drives until the vehicle is as fast as it should be when the recording begins. One that should stand then is not touched, or a truck would let go of its parking brake. */
  async gather(mph: number): Promise<void> {
    if (mph <= 0) return;
    const { game, now } = this;
    now.mph = mph + 3;
    for (let k = 0; k < LONGEST * 60 && game.vehicle!.speed * 2.237 < mph; k++) {
      game.frame(1 / 60);
      this.after();
      if (k % BREATHE === 0) await pause();
    }
    now.mph = undefined;
  }

  before(t: number): void {
    const { game, now } = this;
    for (let step = this.drive.steps[this.next]; step && step.at <= t; step = this.drive.steps[++this.next]) {
      const { view, press, watch, throttle, brake, mph } = step;
      if (throttle !== undefined || brake !== undefined || mph !== undefined) Object.assign(now, { throttle: now.throttle, brake: now.brake, ...step, mph });
      if (step.horn !== undefined) now.horn = step.horn;
      if (view) game.cameras!.mode = view;
      if (press) {
        game.autodrive = false; // it does not let anybody touch the gears and the engine brake
        game.input.events.emit('press', press);
      }
      if (watch) this.stand(...watch);
    }
  }

  private pedals(mph: number, out: DriveInput): void {
    const { now } = this;
    if (now.mph === 'auto') return;
    delete out.retarder; // auto-drive would work the engine brake by itself
    out.reverse = 'selector'; // or whoever brakes while standing drives backwards
    if (now.mph !== undefined) {
      const wish = (now.mph - mph) * 0.12 + 0.12;
      out.throttle = Math.min(1, Math.max(0, wish));
      out.brake = Math.min(0.5, Math.max(0, -wish * 0.3));
    } else {
      out.throttle = now.throttle ?? 0;
      out.brake = now.brake ?? 0;
    }
  }

  /** The horn is read from the input at every frame. */
  after(): void {
    const { game, now } = this;
    if (now.horn !== undefined) Object.defineProperty(game.input, 'horn', { configurable: true, get: () => now.horn });
    game.autodrive = true; // it would give up after standing for a while
  }

  /** The free camera waits beside the road. */
  private stand(ahead: number, right: number): void {
    const { game } = this;
    const { s, direction } = game.where();
    const p = game.section!.road.offset(s + ahead * direction, right * direction);
    game.cameras!.mode = 'fly';
    game.camera.position.set(game.origin.toLocalX(p.x), p.y + 1.7, game.origin.toLocalZ(p.z));
    game.camera.updateMatrixWorld(true);
  }

  end(): void {
    delete (this.game.input as { horn?: boolean }).horn;
    this.game.autopilot!.drive = this.drives;
    this.game.setAutodrive(false);
  }
}

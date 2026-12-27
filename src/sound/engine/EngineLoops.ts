/**
 * The engine sound for browsers without an audio thread of our own: loops of some engine speeds, idling, pulling and rolling, which are
 * played faster and slower and blended. It lacks the small unevenness of the real thing, and the notes of the body move with the speed.
 */
import type { EngineSpec, EngineState } from './EngineSpec';
import { follow, type EngineSound } from './EngineSound';
import { EngineVoice } from './EngineVoice';

/** Turns of 720 degrees in one loop: few are heard as a rhythm. At least so many, and at least so many seconds. */
const CYCLES = 12;
const SECONDS = 1.2;
/** Neighbouring loops differ in speed by about this factor. */
const APART = 1.55;
/** Loads for which there are loops. */
const LOADS = [-1, 0, 1] as const;

export interface Loop { front: Float32Array<ArrayBuffer>; rear: Float32Array<ArrayBuffer> }

/** One loop whose end joins its beginning: it is a whole number of turns long, and what follows the end is faded over the beginning. */
export function makeLoop(spec: EngineSpec, rate: number, rpm: number, load: number, brake: number, inside: number, seed: number): Loop {
  const cycle = (120 / rpm) * rate;
  const length = Math.round(Math.max(CYCLES, Math.ceil((SECONDS * rate) / cycle)) * cycle);
  const fade = Math.round(cycle * 2);
  const before = Math.round(rate * 0.3);
  const voice = new EngineVoice({ ...spec, hunt: 0 }, rate, seed);
  const total = before + length + fade;
  const [front, rear] = [new Float32Array(total), new Float32Array(total)] as const;
  const state: EngineState = { rpm, load, brake, inside, boost: -1, cut: 0 };
  // it goes from idling to its speed within the first call, which is not in the loop
  voice.render(front, rear, 0, 128, state);
  voice.render(front, rear, 128, total, state);
  const close = (x: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> => {
    const loop = x.slice(before, before + length);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      // the pulses are the same at both ends, so a plain fade keeps them as loud as they are
      loop[i] = loop[i]! * t + x[before + length + i]! * (1 - t);
    }
    return loop;
  };
  return { front: close(front), rear: close(rear) };
}

/** Speeds for which loops are made, rpm. */
export function loopSpeeds(spec: EngineSpec): number[] {
  const steps = Math.ceil(Math.log(spec.topRpm / spec.idleRpm) / Math.log(APART));
  return Array.from({ length: steps + 1 }, (_, i) => spec.idleRpm * (spec.topRpm / spec.idleRpm) ** (i / steps));
}

/** Loops that have been made, so that ten cars of a kind need them only once. */
const made = new WeakMap<EngineSpec, Map<string, AudioBuffer>>();

/** What a loop was made for. */
type Made = Pick<EngineState, 'rpm' | 'load' | 'brake' | 'inside'>;
interface Player { made: Made; source: AudioBufferSourceNode; gain: GainNode }

async function loopFor(context: BaseAudioContext, spec: EngineSpec, rpm: number, load: number, brake: number, inside: number, seed: number): Promise<AudioBuffer> {
  const loops = made.get(spec) ?? new Map<string, AudioBuffer>();
  made.set(spec, loops);
  const key = [context.sampleRate, rpm, load, brake, inside].join();
  let buffer = loops.get(key);
  if (!buffer) {
    const { front, rear } = makeLoop(spec, context.sampleRate, rpm, load, brake, inside, seed);
    buffer = new AudioBuffer({ numberOfChannels: 2, length: front.length, sampleRate: context.sampleRate });
    buffer.copyToChannel(front, 0);
    buffer.copyToChannel(rear, 1);
    loops.set(key, buffer);
    await new Promise((done) => setTimeout(done)); // the game goes on in between
  }
  return buffer;
}

export class EngineLoops implements EngineSound {
  readonly front: GainNode;
  readonly rear: GainNode;
  /** Done when all of its loops are there. Until then it plays those that are. */
  readonly ready: Promise<void>;
  private readonly players: Player[] = [];
  private readonly speeds: number[];
  private stopped = false;

  constructor(private readonly context: BaseAudioContext, private readonly spec: EngineSpec, seed: number) {
    this.front = new GainNode(context);
    this.rear = new GainNode(context);
    this.speeds = loopSpeeds(spec);
    this.ready = this.fill(seed);
  }

  /** Works out one loop after the other and lets the game go on in between. */
  private async fill(seed: number): Promise<void> {
    const { context, spec, speeds } = this;
    for (const inside of spec.inside ? [1, 0] : [0]) {
      for (const rpm of speeds) {
        for (const load of LOADS) this.add(await loopFor(context, spec, rpm, load, 0, inside, seed), { rpm, load, brake: 0, inside });
        if (spec.brake && rpm > spec.idleRpm) this.add(await loopFor(context, spec, rpm, -1, 1, inside, seed), { rpm, load: -1, brake: 1, inside });
        if (this.stopped) return;
      }
    }
  }

  private add(buffer: AudioBuffer, made: Made): void {
    if (this.stopped) return;
    const { context } = this;
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    const gain = new GainNode(context, { gain: 0 });
    const split = new ChannelSplitterNode(context, { numberOfOutputs: 2 });
    source.connect(gain).connect(split);
    split.connect(this.front, 0);
    split.connect(this.rear, 1);
    source.start();
    this.players.push({ made, source, gain });
  }

  set({ rpm, load, brake, inside: wish }: Readonly<EngineState>, dt: number): void {
    const now = this.context.currentTime;
    const inside = this.spec.inside ? wish : 0;
    for (const { made: m, source, gain } of this.players) {
      const share = near(this.speeds, rpm, m.rpm) * near(LOADS, load, m.load) * (m.brake ? brake : m.load < 0 ? 1 - brake : 1) * (m.inside ? inside : 1 - inside);
      gain.gain.setTargetAtTime(Math.sqrt(share), now, follow(dt));
      source.playbackRate.setTargetAtTime(rpm / m.rpm, now, follow(dt));
    }
  }

  stop(): void {
    this.stopped = true;
    for (const { source, gain } of this.players) {
      source.stop();
      gain.disconnect();
    }
  }
}

/** Share of the loop made for `mine` in the blend at `x`: 1 there, and 0 from its neighbours on. */
function near(points: readonly number[], x: number, mine: number): number {
  const i = points.indexOf(mine);
  const at = Math.min(Math.max(x, points[0]!), points.at(-1)!);
  const [low, high] = [points[i - 1] ?? mine, points[i + 1] ?? mine];
  if (at === mine) return 1;
  if (at < mine) return low === mine ? 1 : Math.max(0, (at - low) / (mine - low));
  return high === mine ? 1 : Math.max(0, (high - at) / (high - mine));
}

/**
 * All sounds that are played as they are, or over and over: the files in public/sounds, which sounds.json lists, and those that the browser makes itself (workshop.ts). They come one after the other, so that
 * neither the map nor the picture has to wait for them. Whoever needs one asks for it by its name, and is silent until it is there. If the connection is lost they come later.
 */
import { loadFile, loadJson, ONCE } from '../core/files';
import { WaitingLine } from '../core/WaitingLine';
import { gainOf } from './hearing';
import type { Recordings as Known } from './types';
import { RATE, workOut, WORKS } from './workshop';

/** One line of sounds.json. */
export interface Listed {
  /** What it is, for people. */
  about: string;
  /** Samples a second. */
  rate: number;
  /** dB by which it is played louder than it was stored: for whoever puts in a file of his own. */
  louder: number;
  /** Of a sound that goes on for ever: how long it takes until it begins again, seconds. */
  loop?: number;
  /** Fingerprint of the file that came with the game. Any other file is somebody's own, which tools/sounds/build.py and the tests leave alone. */
  made?: string;
}
export type SoundList = Record<string, Listed>;

/** What the list is called, and for how long the sounds that the browser makes wait for it, milliseconds: it may have files for some of them. */
const LIST = 'sounds.json';
const PATIENCE = 5000;
/** So often somebody looks whether the pause after a lost connection is over, milliseconds. */
const LOOKS = 1000;
/** A loop has so many seconds of itself at both ends, because MP3 adds a little silence there, and not every browser takes that off again. */
export const PAD = 0.1;
/** A file that is so much longer or shorter than the list says is somebody's own: its end is laid over its beginning for so many seconds, and both ends are cut off, where the silence is. */
const OWN = { differs: 0.06, over: 0.5, cut: 0.05 };

export class Recordings implements Known {
  private readonly sounds = new Map<string, AudioBuffer>();
  private begun: Promise<void> | null = null;

  /** `folder` ends with a slash. */
  constructor(private readonly folder: string, private readonly complain: (message: string) => void = (message) => console.warn(message)) {}

  get(name: string): AudioBuffer | null {
    return this.sounds.get(name) ?? null;
  }

  /** Fetches and makes everything, once. Never fails: what is missing or broken is silent. Done when all is there that will ever be, so not before a lost connection is back. */
  load(): Promise<void> {
    return (this.begun ??= this.fetch());
  }

  private async fetch(): Promise<void> {
    let list: SoundList = {};
    const listed = this.inTurn([LIST], async () => { list = await loadJson<SoundList>(`${this.folder}${LIST}`); });
    await Promise.race([listed, pause(PATIENCE)]);
    // whatever is in the list as well is something for which somebody has put in a file
    const worked = workOut(WORKS.filter((name) => !(name in list)), ({ name, channels }) => { if (!this.sounds.has(name)) this.sounds.set(name, bufferOf(channels, RATE)); });
    await listed;
    await this.inTurn(Object.keys(list), async (name) => { this.sounds.set(name, await this.read(name, list[name]!)); });
    await worked;
  }

  /** Gets one after the other, however long that takes. */
  private async inTurn(names: string[], get: (name: string) => Promise<void>): Promise<void> {
    const line = new WaitingLine(names);
    while (!line.empty) {
      const name = line.next;
      if (name === null) {
        await pause(LOOKS);
        continue;
      }
      try {
        await get(name);
        line.came();
      } catch (e) {
        if (line.failed(e)) continue;
        this.complain(name === LIST ? `The list of sounds is missing or broken, so most of them are missing. ${said(e)}` : `The sound "${name}" is missing. ${said(e)}`);
      }
    }
  }

  private async read(name: string, { rate, louder, loop }: Listed): Promise<AudioBuffer> {
    const file = await loadFile(`${this.folder}${name}.mp3`, ONCE);
    const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(file.buffer);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, k) => buffer.getChannelData(k));
    const ready = loop === undefined ? channels : channels.map((c) => turnOver(c, buffer.sampleRate, loop));
    if (louder) for (const c of ready) for (let k = 0; k < c.length; k++) c[k]! *= gainOf(louder);
    return loop === undefined ? buffer : bufferOf(ready, buffer.sampleRate);
  }
}

function bufferOf(channels: Float32Array<ArrayBuffer>[], sampleRate: number): AudioBuffer {
  const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0]!.length, sampleRate });
  channels.forEach((c, k) => buffer.copyToChannel(c, k));
  return buffer;
}

/** What is to be played over and over, without a seam. */
export function turnOver(file: Float32Array, rate: number, seconds: number): Float32Array<ArrayBuffer> {
  const whole = file.length / rate;
  if (Math.abs(whole - seconds - 2 * PAD) < OWN.differs) {
    const from = Math.round(PAD * rate);
    return file.slice(from, from + Math.round(seconds * rate));
  }
  const over = Math.min(Math.round(OWN.over * rate), file.length >> 2);
  const cut = Math.min(Math.round(OWN.cut * rate), over >> 1);
  const kept = file.slice(cut, file.length - cut);
  const out = kept.slice(0, kept.length - over);
  for (let k = 0; k < over; k++) { // equal power, because most of what goes on for ever is noise
    const share = ((k + 0.5) / over) * (Math.PI / 2);
    out[k] = kept[k]! * Math.sin(share) + kept[out.length + k]! * Math.cos(share);
  }
  return out;
}

const pause = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });
const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));

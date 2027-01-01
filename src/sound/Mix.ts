/**
 * Everything that sounds at once. Each voice says how loud it is at the ear in real life; the sum of that decides how loud the loudspeakers have to be (hearing.ts); and then each voice sets itself to that.
 * It works the same way in the game and in a script that writes the sound into a file.
 */
import type { CameraMode } from '../cameras/CameraRig';
import { Desk } from './Desk';
import { Ear, together, used } from './hearing';
import type { Heard, Recordings, Voice, VoiceContext } from './types';

export type Makers = Record<string, (context: VoiceContext) => Voice>;

/** Below this there is nothing, dBA. */
const QUIET = -100;
/** A voice that has failed is made anew when the player comes to another place, but no more often than this in all. */
const CHANCES = 3;

export class Mix {
  readonly ear = new Ear();
  /** All that lasts, dBA at the ear; and what each voice gives to it, in the order of the list. */
  total = 0;
  readonly levels: number[] = [];
  readonly names: string[];
  private readonly voices: (Voice | null)[] = [];
  /** How often each of them has failed, and those that get another chance. */
  private readonly failed: number[] = [];
  private readonly again: number[] = [];
  /** One for all, unless every voice has its own. */
  private readonly desks: Desk[];
  private view: CameraMode | null = null;
  private jumps = true;

  /** `outs` is for scripts: every voice gets a desk of its own that ends there, so that one can look at each of them alone. */
  constructor(context: BaseAudioContext, private readonly makers: Makers, private readonly recordings: Recordings, outs?: (name: string) => AudioNode) {
    this.names = Object.keys(makers);
    this.desks = outs ? this.names.map((name) => new Desk(context, outs(name))) : [new Desk(context)];
  }

  /** All voices are there. */
  get complete(): boolean {
    return this.voices.length === this.names.length;
  }

  /** Done when all of those that are there can sound. */
  get ready(): Promise<unknown> {
    return Promise.all(this.voices.map((voice) => voice?.ready));
  }

  /** Makes the next voice. Their noises take a moment to work out, so only one is made per picture. */
  grow(): void {
    if (this.complete) {
      const k = this.again.pop();
      if (k !== undefined) this.make(k);
      return;
    }
    this.levels.push(-Infinity);
    this.failed.push(0);
    this.make(this.voices.push(null) - 1);
  }

  private make(k: number): void {
    try {
      this.voices[k] = this.makers[this.names[k]!]!({ desk: this.desks[k] ?? this.desks[0]!, recordings: this.recordings });
    } catch (e) {
      this.lose(k, e);
    }
  }

  /** Once per frame. */
  update(heard: Heard, dt: number): void {
    const { voices, levels, ear } = this;
    for (const desk of this.desks) desk.enclose(heard.enclosed);
    for (let k = 0; k < voices.length; k++) {
      let level = -Infinity;
      try {
        level = voices[k]?.listen(heard, dt) ?? level;
      } catch (e) {
        this.lose(k, e);
      }
      levels[k] = level > QUIET ? level : -Infinity;
    }
    this.total = together(levels);
    // nobody has to get used to another view or another place, or the first two seconds of it would be far too loud or too quiet
    const { vehicle } = heard;
    const usual = used(heard.view, vehicle.dash.truck ? 'truck' : vehicle.open ? 'open' : 'car');
    if (this.jumps || heard.view !== this.view) ear.jump(this.total, usual);
    else ear.follow(this.total, usual, dt);
    this.view = heard.view;
    this.jumps = false;
    for (let k = 0; k < voices.length; k++) {
      try {
        voices[k]?.sound(ear, this.total);
      } catch (e) {
        this.lose(k, e);
      }
    }
  }

  /** One voice that fails falls silent, until the player comes to another place. Neither the others nor the game go with it. */
  private lose(k: number, why: unknown): void {
    console.error(`The sound of "${this.names[k]}" has failed`, why);
    const voice = this.voices[k];
    this.voices[k] = null;
    this.failed[k]!++;
    try {
      voice?.dispose();
    } catch { /* it was broken already */ }
  }

  /** The player has come to another place. */
  jump(): void {
    this.jumps = true;
    this.again.length = 0;
    this.voices.forEach((voice, k) => { if (!voice && this.failed[k]! < CHANCES) this.again.push(k); });
  }

  show(on: boolean): void {
    for (const desk of this.desks) desk.show(on);
  }

  setVolume(slider: number): void {
    for (const desk of this.desks) desk.setVolume(slider);
  }

  dispose(): void {
    for (const voice of this.voices) voice?.dispose();
    this.voices.length = 0;
  }
}

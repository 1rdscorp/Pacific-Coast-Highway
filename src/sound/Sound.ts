/** The sound of the game: which voices there are, and when they are heard. The game never waits for it, and never fails with it. */
import { VOLUME } from '../config/sound';
import { clamp } from '../core/math';
import { Mix, type Makers } from './Mix';
import { Recordings } from './Recordings';
import type { Heard } from './types';
import { Wake } from './Wake';
import { AirBrakeSounds } from './voices/AirBrakeSounds';
import { Animals } from './voices/Animals';
import { Bumps } from './voices/Bumps';
import { CrashSounds } from './voices/CrashSounds';
import { Creaks } from './voices/Creaks';
import { CreekSounds } from './voices/CreekSounds';
import { Horns } from './voices/Horns';
import { Levers } from './voices/Levers';
import { Machines } from './voices/Machines';
import { OwnEngine } from './voices/OwnEngine';
import { PassingTraffic } from './voices/PassingTraffic';
import { Rain } from './voices/Rain';
import { Sea } from './voices/Sea';
import { Signals } from './voices/Signals';
import { TrailTyres } from './voices/TrailTyres';
import { Tyres } from './voices/Tyres';
import { Wind } from './voices/Wind';
import { WiperBlades } from './voices/WiperBlades';

/** Everything that sounds. A line adds a voice: its name, for scripts and messages, and what makes it. They are made in this order. */
const VOICES: Makers = {
  engine: (context) => new OwnEngine(context),
  traffic: (context) => new PassingTraffic(context),
  tires: (context) => new Tyres(context),
  wind: (context) => new Wind(context),
  sea: (context) => new Sea(context),
  bumps: (context) => new Bumps(context),
  rain: (context) => new Rain(context),
  wipers: (context) => new WiperBlades(context),
  signals: (context) => new Signals(context),
  horns: (context) => new Horns(context),
  air: (context) => new AirBrakeSounds(context),
  levers: (context) => new Levers(context),
  crashes: (context) => new CrashSounds(context),
  animals: (context) => new Animals(context),
  trail: (context) => new TrailTyres(context),
  creeks: (context) => new CreekSounds(context),
  machines: (context) => new Machines(context),
  creaks: (context) => new Creaks(context),
};

/** While the volume is being changed in a menu, the game is heard for so long, seconds: or nobody would know what they set. */
const SAMPLE = 1.5;

export class Sound {
  /** The player wants to hear nothing. */
  muted = false;
  mix: Mix | null = null;
  private level = clamp(VOLUME.start, 0, 1);
  private readonly wake: Wake;
  private readonly recordings: Recordings;
  private sample = 0;
  /** There would be something to hear at the moment. */
  private wanted = false;

  /** `off`: scripts that drive the game by themselves do so in silence. */
  constructor(private readonly off = false, assets = import.meta.env.BASE_URL) {
    this.recordings = new Recordings(`${assets}sounds/`);
    this.wake = new Wake((context) => this.begin(context), (on) => this.mix?.show(on));
  }

  /** Their names. */
  get voices(): string[] {
    return Object.keys(VOICES);
  }

  /** The slider, 0 to 1. */
  get volume(): number {
    return this.level;
  }

  set volume(slider: number) {
    this.level = clamp(slider, 0, 1);
    this.mix?.setVolume(this.level);
  }

  /** Nothing can be heard, because the player has switched the sound off or turned the volume all the way down. */
  get silent(): boolean {
    return this.muted || this.level === 0;
  }

  /** There would be something to hear now, but the browser waits for a key or a click before it allows that. */
  get heldBack(): boolean {
    return !this.off && this.wanted && this.wake.waits;
  }

  /** The player has turned something in a menu, where the game is silent, and wants to hear what that does. */
  try(): void {
    this.sample = SAMPLE;
  }

  /** Fetches the recordings, unless the player wants to hear nothing. The game calls this in every frame from its first picture on, so that nothing waits for them. */
  load(): void {
    if (!this.off && !this.silent) void this.recordings.load();
  }

  /** Once per frame. `running`: the drive goes on, and no menu covers it. */
  update(dt: number, heard: Heard, running: boolean): void {
    this.sample = Math.max(0, this.sample - dt);
    const wanted = (this.wanted = (running || this.sample > 0) && !this.silent);
    try {
      if (!this.off) {
        this.wake.want(wanted && this.mix !== null);
        this.wake.watch();
      }
      const { mix } = this;
      if (!mix) return;
      if (!this.silent) mix.grow();
      if (wanted) mix.update(heard, dt);
    } catch (e) {
      // a voice that breaks falls silent alone (Mix.ts). This was the mixing desk itself, for example because a number in config/sound.ts makes no sense: the game goes on in silence
      console.error('The sound of the game has failed', e);
      this.mix = null;
    }
  }

  /** The player comes to another place, or takes another vehicle. */
  jump(): void {
    this.mix?.jump();
  }

  private begin(context: BaseAudioContext): void {
    this.mix = new Mix(context, VOICES, this.recordings);
    this.mix.setVolume(this.level);
  }

  /**
   * For scripts: from now on all of it goes into this context, which can work faster than real time, and `update` is called for every moment of it. With `outs` every voice ends in a place of its own.
   * Done when all voices are there.
   */
  async record(context: OfflineAudioContext, outs?: (name: string) => AudioNode): Promise<Mix> {
    await this.recordings.load();
    this.mix = new Mix(context, VOICES, this.recordings, outs);
    while (!this.mix.complete) this.mix.grow();
    this.mix.show(true);
    await this.mix.ready;
    return this.mix;
  }
}

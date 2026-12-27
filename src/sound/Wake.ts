/**
 * When the sound may run. Browsers only allow it after a key, a click or a touch, and phones take it away whenever something else happens. It stops altogether, and costs nothing, while the game stands
 * still or nobody sees it.
 */
import { SMOOTH } from '../config/sound';

/** All of these can be the first thing that a player does. Escape does not count for browsers, and gamepads only do in some, therefore it is tried again each time. */
const DEEDS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
/** Silence before the clock is stopped, ms. */
const FADED = SMOOTH.fade * 5 * 1000;
/** Pictures without any progress of the clock before somebody shakes it. */
const STALLED = 60;

/** What the browser knows about whether the player has done anything yet. Older ones know nothing. */
const activation = (): { hasBeenActive: boolean } | undefined => (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation;
const active = (): boolean => activation()?.hasBeenActive ?? true;

export class Wake {
  context: AudioContext | null = null;
  private wanted = false;
  private timer = 0;
  private time = -1;
  private frames = 0;
  private broken = false;

  /** `begin` is called once, as soon as there may be sound: before that a browser would write a warning into its console. `show` lets the sound fade in or out. */
  constructor(private readonly begin: (context: AudioContext) => void, private readonly show: (on: boolean) => void) {
    for (const deed of DEEDS) window.addEventListener(deed, this.wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.wake);
  }

  /** The game goes on, or stands still. Nobody wants to hear a page that is hidden: when it is there again, the game has to ask anew, and what it plays then fades in. */
  want(on: boolean): void {
    const wanted = on && !document.hidden;
    if (wanted === this.wanted) return;
    this.wanted = wanted;
    this.show(wanted);
    if (wanted) this.wake();
    else this.rest();
  }

  /** Stops the clock as soon as everything has faded. */
  private rest(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { if (!this.wanted) void this.context?.suspend(); }, FADED);
  }

  /**
   * The browser has let nothing be heard so far. It waits for a key or a click. Once it knows of one, another would change nothing: the sound is about to begin, or there is nothing to play it with, for
   * which Firefox keeps it standing for ever.
   */
  get waits(): boolean {
    return !this.broken && (!this.context || (this.context.state === 'suspended' && !activation()?.hasBeenActive));
  }

  /** Call it at every picture. Safari can say that the sound runs while its clock stands still: then only stopping and starting it helps. */
  watch(): void {
    const c = this.context;
    if (!c) { // a button of a gamepad is a deed for some browsers, but no event tells of it
      if (!this.broken && 'userActivation' in navigator && active()) this.open();
      return;
    }
    if (c.state !== 'running' || !this.wanted) { this.frames = 0; return; }
    this.frames = c.currentTime === this.time ? this.frames + 1 : 0;
    this.time = c.currentTime;
    if (this.frames === STALLED) void c.suspend().then(() => c.resume()).catch(() => {});
  }

  /** A browser without sound, or a computer without anything to play it, is no reason for the game to stop. */
  private open(): void {
    try {
      this.context = new AudioContext({ latencyHint: 'interactive' });
      this.context.addEventListener('statechange', this.wake);
      // on an iPhone the switch for silent mode would silence the game, as it does the ringer; a game that was started by hand should play
      const session = (navigator as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      this.begin(this.context);
      // some browsers only let a sound go on by itself later if it has run during a key or a click. If nobody wants to hear anything now, it stops at once
      this.context.resume().catch(() => {});
      if (!this.wanted) this.rest();
    } catch (e) {
      this.broken = true;
      console.info('There will be no sound:', e);
    }
  }

  /** 'interrupted' is for a phone call, a closed laptop, or a page that was away. */
  private readonly wake = (): void => {
    if (!this.context && !this.broken && active()) this.open();
    const c = this.context;
    if (!c) return;
    if (document.hidden) {
      if (this.wanted) this.want(false);
      else if (c.state === 'running') this.rest(); // something has started it behind the back of the page
      return;
    }
    if (this.wanted && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {}); // the next key or click tries again
  };
}

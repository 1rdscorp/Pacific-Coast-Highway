/**
 * Keeps the screen from going dark while somebody drives. The computer only counts keys and the mouse as a sign of life, so with a gamepad or a
 * steering wheel alone it would think that nobody is there. Not every browser can do this, and none has to: then nothing happens.
 */

/** What this needs of navigator.wakeLock. */
interface Lock { release(): Promise<void>; addEventListener(name: 'release', done: () => void): void }
export interface Locks { request(type: 'screen'): Promise<Lock> }

/** After a refusal it asks again no sooner than after this many seconds. */
const PATIENCE = 20;

export class StayAwake {
  private lock: Lock | null = null;
  private asking = false;
  private wanted = false;
  private wait = 0;

  constructor(private readonly locks: Locks | undefined = browserLocks(), private readonly visible = () => globalThis.document?.visibilityState !== 'hidden') {}

  /** Once per frame, with whether somebody drives now. */
  update(dt: number, wanted: boolean): void {
    this.wanted = wanted;
    this.wait = Math.max(0, this.wait - dt);
    if (!wanted) void this.give();
    else if (!this.lock && !this.asking && this.wait === 0 && this.visible()) void this.take();
  }

  private async take(): Promise<void> {
    if (!this.locks) return;
    this.asking = true;
    try {
      const lock = await this.locks.request('screen');
      this.lock = lock;
      lock.addEventListener('release', () => { if (this.lock === lock) this.lock = null; }); // the browser takes it away when the page is hidden
      if (!this.wanted) await this.give();
    } catch { // the battery is low, or this page may not
      this.wait = PATIENCE;
    }
    this.asking = false;
  }

  private async give(): Promise<void> {
    const { lock } = this;
    this.lock = null;
    await lock?.release().catch(() => {});
  }
}

function browserLocks(): Locks | undefined {
  try {
    return navigator.wakeLock;
  } catch {
    return undefined;
  }
}

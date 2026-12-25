/**
 * Keeps the screen from going dark while somebody drives. The computer only counts keys and the mouse as a sign of life, so with a gamepad or a
 * steering wheel alone it would think that nobody is there. Not every browser can do this, and none has to: then nothing happens. Nor can the game do
 * anything about it in a frame whose page has not allowed it. There it does not even ask, or the browser would complain every time.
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

  /** `forbidden` finds out whether it makes no sense to ask at all. */
  constructor(
    private locks: Locks | undefined = browserLocks(), private readonly visible = () => globalThis.document?.visibilityState !== 'hidden',
    private readonly forbidden = pageForbids,
  ) {}

  /** Once per frame, with whether somebody drives now. */
  update(dt: number, wanted: boolean): void {
    this.wanted = wanted;
    this.wait = Math.max(0, this.wait - dt);
    if (!wanted) void this.give();
    else if (!this.lock && !this.asking && this.wait === 0 && this.visible()) void this.take();
  }

  private async take(): Promise<void> {
    const { locks } = this;
    if (!locks) return;
    this.asking = true;
    if (await this.forbidden()) this.locks = undefined;
    else await this.request(locks);
    this.asking = false;
  }

  private async request(locks: Locks): Promise<void> {
    try {
      const lock = await locks.request('screen');
      this.lock = lock;
      lock.addEventListener('release', () => { if (this.lock === lock) this.lock = null; }); // the browser takes it away when the page is hidden
      if (!this.wanted) await this.give();
    } catch { // the battery is low, or this page may not
      this.wait = PATIENCE;
    }
  }

  private async give(): Promise<void> {
    const { lock } = this;
    this.lock = null;
    await lock?.release().catch(() => {});
  }
}

async function pageForbids(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: 'screen-wake-lock' as PermissionName })).state === 'denied';
  } catch { // this browser does not tell
    return false;
  }
}

function browserLocks(): Locks | undefined {
  try {
    return navigator.wakeLock;
  } catch {
    return undefined;
  }
}

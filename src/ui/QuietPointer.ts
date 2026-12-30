/** Takes the mouse pointer off the picture while somebody drives and leaves the mouse alone. It comes back as soon as the mouse is moved, and in every menu. */

/** It stays for so long after the mouse was last used, seconds. */
const STAYS = 2;

export class QuietPointer {
  private idle = 0;
  private away = false;

  constructor(private readonly root: HTMLElement = document.documentElement, from: EventTarget = window) {
    const used = () => this.use();
    // browsers say that it has moved, too, when only the picture under it has changed
    from.addEventListener('pointermove', (e) => { if ((e as PointerEvent).movementX || (e as PointerEvent).movementY) this.use(); });
    for (const name of ['pointerdown', 'wheel']) from.addEventListener(name, used, { passive: true });
  }

  /** Once per frame. `driving`: no menu is open, so there is nothing to click at. */
  update(dt: number, driving: boolean): void {
    this.idle = driving ? this.idle + dt : 0;
    this.show(this.idle < STAYS);
  }

  private use(): void {
    this.idle = 0;
    this.show(true);
  }

  private show(on: boolean): void {
    if (on !== this.away) return;
    this.away = !on;
    this.root.classList.toggle('no-pointer', !on);
  }
}

/**
 * The truck's mirrors on the screen: on each side a housing with a tall flat glass and a wide-angle one below it. The page draws only
 * the housings. The pictures are painted on the canvas underneath (render/Mirrors.ts), wherever the stylesheet has put the glass.
 */
import type { MirrorPlaces } from '../render/Mirrors';
import type { MirrorSet, PanelName } from '../vehicles/Vehicle';
import { el } from './dom';

/** The page is asked again where the glass is after so many frames, in case something other than the window has moved it. */
const LOOK_AGAIN = 20;
/** The pictures reach this far under the rim, CSS pixels, so that no gap opens where the pixels of page and canvas do not line up. */
const UNDER_RIM = 2;

const forEach = <T>(make: () => T): Record<PanelName, T> => ({ left: make(), right: make(), left_wide: make(), right_wide: make() });

export class MirrorFrames {
  readonly housings: HTMLElement[];
  private readonly glass = forEach(() => el('i'));
  private readonly places: MirrorPlaces = forEach(() => ({ x: 0, y: 0, width: 0, height: 0 }));
  private shown = false;
  private measuredFor = '';
  private frame = 0;

  constructor() {
    this.housings = (['left', 'right'] as const).map((side) => (
      el('div', { class: `mirror ${side}`, 'aria-hidden': 'true', hidden: true }, this.glass[side], this.glass[`${side}_wide`])
    ));
  }

  /** Gives the glass the shape of the pictures on this vehicle. */
  fit(mirrors: MirrorSet): void {
    for (const [name, glass] of Object.entries(this.glass)) glass.style.aspectRatio = String(mirrors[name as PanelName]?.shape ?? 1);
    this.measuredFor = '';
  }

  /** Whether the stylesheet has room for them in this window, shown or not. */
  get hasRoom(): boolean {
    const [housing] = this.housings as [HTMLElement];
    housing.hidden = false;
    const { width } = housing.getBoundingClientRect();
    housing.hidden = !this.shown;
    return width > 0;
  }

  /** Call at every frame. Returns where the pictures belong, or null while there are none: there may be no room for them. */
  show(on: boolean): MirrorPlaces | null {
    if (on !== this.shown) {
      this.shown = on;
      for (const h of this.housings) h.hidden = !on;
      this.measuredFor = '';
    }
    if (!on) return null;
    const { innerWidth: width, innerHeight: height } = window;
    const now = `${width} ${height}`;
    if (now !== this.measuredFor || ++this.frame % LOOK_AGAIN === 0) this.measure(width, height);
    this.measuredFor = now;
    return this.places.left.width > 0 ? this.places : null;
  }

  private measure(width: number, height: number): void {
    for (const [name, place] of Object.entries(this.places)) {
      const box = this.glass[name as PanelName].getBoundingClientRect();
      // across the canvas from -1 to 1, and upwards
      place.x = (box.left + box.right) / width - 1;
      place.y = 1 - (box.top + box.bottom) / height;
      place.width = box.width && (box.width + 2 * UNDER_RIM) / width;
      place.height = (box.height + 2 * UNDER_RIM) / height;
    }
  }
}

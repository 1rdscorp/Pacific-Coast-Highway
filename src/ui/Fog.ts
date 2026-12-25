/** Fog that covers the view while the land around the camera is still arriving, and lifts when it is there. */
import type { MapSection } from '../map/MapSection';
import { el, Live } from './dom';

/** Land closer to the camera than this must have been downloaded before the fog lifts, metres. */
const CLEAR_VIEW = { near: 350, mid: 1500 };
/** The view must have been complete for this many updates in a row, about ten a second. */
const STEADY_UPDATES = 3;
/** Lift it anyway when nothing at all has arrived for this long: a dead connection must not leave the player in fog for ever. */
const SILENCE_SECONDS = 25;

/** Longer gaps between two updates do not count: the page was in the background, where nothing gets built. */
const LONGEST_GAP_MS = 500;

export class Fog {
  private holdUntil = 0;
  /** Milliseconds without any news of the map, when that last came, and when we last looked. */
  private quiet = 0;
  private news = 0;
  private lookedAt = 0;
  private readyUpdates = 0;
  /** Says what is taking so long. The stylesheet only shows it after a few seconds. */
  private readonly note = new Live(el('p', { class: 'fog-note', role: 'status' }));

  /** `root` is the fog already drawn by index.html, so it starts raised. */
  constructor(private readonly root: HTMLElement) {
    root.append(this.note.node);
  }

  get up(): boolean {
    return !this.root.classList.contains('lifted');
  }

  /** Covers the view at once, for at least `holdSeconds`, and waits for the land all over again. */
  raise(holdSeconds = 0): void {
    this.holdUntil = Math.max(this.holdUntil, performance.now() + holdSeconds * 1000);
    this.quiet = 0;
    this.readyUpdates = 0;
    this.root.classList.remove('lifted');
  }

  /**
   * Call regularly with the camera's place on the map, whether the land and road there have been built, and any
   * trouble with the map. Returns true at the moment the fog lifts.
   */
  watch(section: MapSection, { eye, built }: { eye: { x: number; z: number }; built: boolean }, trouble: string | null): boolean {
    const now = performance.now();
    this.quiet = section.lastNews === this.news ? this.quiet + Math.min(LONGEST_GAP_MS, now - this.lookedAt) : 0;
    this.news = section.lastNews;
    this.lookedAt = now;
    if (!this.up || now < this.holdUntil) return false;
    const share = section.arrived(eye.x, eye.z, CLEAR_VIEW);
    this.note.text(trouble ?? (share < 1 ? `Downloading the land ahead: ${Math.floor(share * 100)}%` : 'Building the land ahead'));
    this.readyUpdates = built && section.isReady(eye.x, eye.z, CLEAR_VIEW) ? this.readyUpdates + 1 : 0;
    if (this.readyUpdates < STEADY_UPDATES && this.quiet < SILENCE_SECONDS * 1000) return false;
    this.root.classList.add('lifted');
    return true;
  }
}

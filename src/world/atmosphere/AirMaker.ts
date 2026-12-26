/**
 * The air that the tables of the sky are made from (BodySky). When there is more haze or less, a new one is worked out in small steps, while the old one goes on being good enough. The new one
 * comes at once, so whatever reads it directly makes a step: the sky slides to it, and sunlight does without it (sunOnRoad in skyModel.ts).
 */
import { Air, type HazeAmount } from './skyModel';

/** Haze that has changed by this share can be seen. */
const CHANGE = 0.12;
/** So many are remembered: one for each kind of weather, and the last one on the way to another. */
const KEPT = 4;

export class AirMaker {
  current: Air;
  private readonly known: Air[] = [];
  private next: { air: Air; work: Generator<void> } | null = null;
  private readonly before: HazeAmount;

  constructor(haze: Readonly<HazeAmount>) {
    this.current = this.keep(new Air({ ...haze }).finish());
    this.before = { ...haze };
  }

  /** At once. */
  jump(haze: Readonly<HazeAmount>): void {
    this.next = null;
    this.current = this.find(haze) ?? this.keep(new Air({ ...haze }).finish());
  }

  /** Call once per frame. */
  follow(haze: Readonly<HazeAmount>): void {
    const still = !differs(this.before, haze, 0);
    Object.assign(this.before, haze);
    if (this.next || !differs(this.current.haze, haze, still ? 0 : CHANGE)) return;
    const known = this.find(haze);
    if (known) this.current = known;
    else {
      const air = new Air({ ...haze });
      this.next = { air, work: air.work() };
    }
  }

  /** One small step. False if there is nothing to do. */
  step(): boolean {
    if (!this.next) return false;
    if (this.next.work.next().done) {
      this.current = this.keep(this.next.air);
      this.next = null;
    }
    return true;
  }

  private find(haze: Readonly<HazeAmount>): Air | undefined {
    return this.known.find((air) => !differs(air.haze, haze, 0));
  }

  private keep(air: Air): Air {
    this.known.unshift(air);
    this.known.length = Math.min(this.known.length, KEPT);
    return air;
  }
}

const differs = (a: Readonly<HazeAmount>, b: Readonly<HazeAmount>, share: number): boolean =>
  Math.abs(a.density - b.density) > share * a.density || Math.abs(a.height - b.height) > share * a.height;

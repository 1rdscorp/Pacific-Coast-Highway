/**
 * Air in the tires: as much as for the road, less for rocks and dirt, and least for sand.
 *
 * With less air a tire is softer, so it wraps itself further round a stone, and its footprint is longer, so it does not sink into sand as deep. On asphalt it rolls harder and answers the steering
 * later. Parts of that go to the wheels (how stiff they are), the rest to the tires (`Tyre.fill`). It takes its time: air whistles out, and a compressor pumps it in again.
 */
import { PHYSICS } from '../../config/physics';
import { clamp } from '../../core/math';
import type { Tyre } from '../parts/Tyre';
import type { Wheel } from '../parts/Wheel';
import type { OffroadDash, TirePressure as Setting } from '../Vehicle';

export interface PressureNumbers {
  /** For each choice, pounds per square inch. */
  psi: Record<Setting, number>;
  /** How much softer a tire gets with each pound less, N/m. */
  softens: number;
}

const { below, out, pumps } = PHYSICS.offroad.pressure;
const ROW: readonly Setting[] = ['road', 'trail', 'sand'];
const SAYS: Record<Setting, (psi: number) => string> = {
  road: (psi) => `Pumping up the tires: ${psi} psi for the road`,
  trail: (psi) => `Letting air out: ${psi} psi for dirt and rocks`,
  sand: (psi) => `Letting air out: ${psi} psi for sand`,
};

export class TirePressure {
  private readonly tyres: readonly Tyre[];

  constructor(private readonly n: PressureNumbers, private readonly wheels: readonly Wheel[], private readonly dash: Pick<OffroadDash, 'tires'>) {
    this.tyres = [...new Set(wheels.map((w) => w.spec.tyre))];
  }

  /** The next one in the row: road, trail, sand and road again. Returns what the player is told. */
  next(speed: number): string {
    const { tires } = this.dash;
    if (Math.abs(speed) > below) return 'Stop to change the tire pressure';
    tires.set = ROW[(ROW.indexOf(tires.set) + 1) % ROW.length]!;
    return SAYS[tires.set](this.n.psi[tires.set]);
  }

  /** At once. */
  put(setting: Setting): void {
    this.dash.tires.set = setting;
    this.fill(this.n.psi[setting]);
  }

  /** What has been begun is done at once. */
  finish(): void {
    this.put(this.dash.tires.set);
  }

  /** Once per tick. */
  tick(dt: number): void {
    const { tires } = this.dash;
    const wanted = this.n.psi[tires.set];
    if (tires.psi !== wanted) this.fill(tires.psi + clamp(wanted - tires.psi, -out * dt, pumps * dt));
  }

  private fill(psi: number): void {
    const { n, dash: { tires }, wheels } = this;
    tires.psi = psi;
    tires.changing = psi !== n.psi[tires.set];
    for (const tyre of this.tyres) tyre.fill(psi, n.psi.road);
    for (const w of wheels) w.stiff = w.spec.tyreSpring - n.softens * (n.psi.road - psi);
  }
}

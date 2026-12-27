/** A queue of vehicles on the real road, close behind each other, whose first one a test drives itself. */
import { PHYSICS } from '../../src/config/physics';
import { TRAFFIC } from '../../src/config/traffic';
import type { TrafficModelId } from '../../src/config/trafficModels';
import type { RoadPath } from '../../src/map/RoadPath';
import { Arrivals } from '../../src/traffic/arrive';
import { Chance } from '../../src/traffic/Chance';
import type { Driver } from '../../src/traffic/Driver';
import { Highway } from '../../src/traffic/Highway';
import { move } from '../../src/traffic/move';
import type { Surroundings } from '../../src/traffic/Surroundings';
import { think } from '../../src/traffic/think';

export const DT = 1 / PHYSICS.world.ticksPerSecond;
export const MPH = 0.44704;

export const noon = (changes: Partial<Surroundings> = {}): Surroundings => ({
  hour: 12, sight: 5000, wet: 0, dark: false, murky: false, lamps: false, fresh: false, player: { s: 0, d: 0, way: 1, speed: 0, dazzles: false, signal: 'off' }, eye: { x: 0, y: 0, z: 0 }, ...changes,
});

/** The tables of the two lanes take a moment to make: a test with hundreds of platoons uses one road again and again. */
let known: { road: RoadPath; highway: Highway } | null = null;
export function emptyRoad(road: RoadPath): Highway {
  if (known?.road !== road) known = { road, highway: new Highway(road) };
  known.highway.clear();
  return known.highway;
}

export class Platoon {
  readonly highway: Highway;
  readonly cars: Driver[] = [];
  private readonly chance: Chance;

  /** `followers` behind a first one, which stands at `x` of the southbound lane, all at this speed, m/s. */
  constructor(road: RoadPath, seed: number, followers: number, x: number, private readonly speed: number, private readonly around = noon(), first: TrafficModelId = 'sedan2') {
    this.highway = emptyRoad(road);
    this.chance = new Chance(seed);
    const arrivals = new Arrivals(this.chance);
    arrivals.mix(around);
    for (let k = 0; k <= followers; k++) {
      const c = arrivals.one(this.highway.south, k ? undefined : first);
      c.x = x;
      c.speed = speed;
      c.settle();
      this.highway.add(c);
      this.cars.push(c);
      x -= c.long + c.me.stands + 1.1 * speed * c.me.gap;
    }
  }

  /** One tick. `lead` drives the first one: it gives its acceleration, m/s^2, or null to leave it alone at its speed. */
  tick(lead: (first: Driver) => number | null = () => null): void {
    const [first] = this.cars as [Driver];
    this.cars.forEach((c, k) => {
      if ((c.thinks -= DT) > 0) return;
      c.thinks += TRAFFIC.think;
      think(c, k, this.highway, this.around, this.chance, TRAFFIC.think);
      c.memory.add(c);
    });
    const wants = lead(first);
    first.want = first.accel = wants ?? (this.speed - first.speed) * 0.5;
    for (const c of this.cars) move(c, DT);
    this.highway.sort();
  }

  run(seconds: number, lead?: (first: Driver) => number | null): void {
    for (let t = 0; t < seconds; t += DT) this.tick(lead);
  }
}

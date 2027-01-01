/**
 * What an engine does besides pulling: it burns fuel, warms its water, pumps its oil and turns the miles over. Only the gauges show any
 * of this. Nothing here changes how a vehicle drives.
 *
 * The fuel follows from the work that the engine really does: what it gives to the gearbox, what it takes to turn itself, and what its
 * alternator and pumps take. Going down a hill with the foot off, the wheels turn the engine and it burns none. A part of the heat ends
 * up in the water. The thermostat lets more of that through to the radiator the hotter it is, so the needle rests where the two are
 * even: a little higher on a long climb, and up and down with the fan while the vehicle stands.
 */
import { clamp, METRES_PER_MILE } from '../../core/math';
import { table } from './Engine';

export interface VitalsNumbers {
  /** Gallons in a full tank, and how full it is when you get the vehicle, 0 to 1. It never gets emptier than `reserve`. */
  tank: number;
  fuel: number;
  reserve: number;
  /** Heat in a gallon of fuel, J, and the share of it that the pistons turn into work. */
  heat: number;
  efficiency: number;
  /** Power for alternator, pumps and fans, W. */
  accessories: number;
  /** Miles that it has been driven before you get it. */
  odometer: number;
  cooling: {
    /** Temperature of the water when you get the vehicle, and of the air outside, degrees Fahrenheit. */
    start: number;
    air: number;
    /** Share of the fuel's heat that goes into the water, and what it takes to make engine and water one degree hotter, J. */
    share: number;
    mass: number;
    /** The thermostat begins to open at the first of these temperatures and is wide open at the second. */
    thermostat: [number, number];
    /** What the radiator then gives off for every degree that the water is hotter than the air, W: standing, more for every m/s, and more with the fan. */
    radiator: { still: number; moving: number; fan: number };
    /** The fan starts and stops at these temperatures. The water never gets hotter than `most`. */
    fan: { on: number; off: number };
    most: number;
  };
  /** Only for a dashboard with a dial for it. */
  oil?: OilNumbers;
}

export interface OilNumbers {
  /** Pressure by engine speed, [rpm, psi], with the engine as hot as `at`, degrees Fahrenheit. */
  pressure: [number, number][];
  at: number;
  /** Colder oil is thicker: this share more for every degree less. A valve keeps the pressure from going over `most`, psi. */
  thicker: number;
  most: number;
}

/** What only the engine of a truck has. */
export interface DieselVitals {
  /** What the turbocharger gives at its best, by engine speed: [rpm, psi]. */
  boost: [number, number][];
}

/** An engine as the gauges see it. */
export interface Burner {
  readonly rpm: number;
  readonly spin: number;
  /** What it gives to the gearbox, N m. Negative when the wheels turn it. */
  readonly torque: number;
  /** What it takes to turn it without fuel: [rpm, N m]. */
  readonly n: { readonly drag: [number, number][] };
}

export class Vitals {
  /** In the tank, 0 to 1. */
  fuel: number;
  /** Of the water, degrees Fahrenheit. */
  coolant: number;
  /** Miles driven in its life. */
  odometer: number;
  /** Gallons burnt since you got it. */
  burnt = 0;
  private fan = false;

  constructor(private readonly n: VitalsNumbers) {
    this.fuel = n.fuel;
    this.coolant = n.cooling.start;
    this.odometer = n.odometer;
  }

  /** Once per tick, also while the vehicle is parked. `speed` in m/s. */
  tick(dt: number, engine: Burner, speed: number): void {
    const { n } = this;
    const pace = Math.abs(speed);
    this.odometer += (pace * dt) / METRES_PER_MILE;

    const work = Math.max(0, engine.torque + table(engine.n.drag, engine.rpm)) * engine.spin;
    const power = work > 0 ? (work + n.accessories) / n.efficiency : 0; // in the fuel
    const gallons = (power * dt) / n.heat;
    this.burnt += gallons;
    this.fuel = Math.max(n.reserve, this.fuel - gallons / n.tank);

    const { share, mass, air, thermostat: [opens, wide], radiator, fan, most } = n.cooling;
    if (this.coolant > fan.on) this.fan = true;
    else if (this.coolant < fan.off) this.fan = false;
    const open = clamp((this.coolant - opens) / (wide - opens), 0, 1);
    const lost = open * (radiator.still + radiator.moving * pace + (this.fan ? radiator.fan : 0)) * (this.coolant - air);
    this.coolant = Math.min(most, this.coolant + ((power * share - lost) * dt) / mass);
  }

  /** Oil pressure at this engine speed, psi, if anybody has said how the engine pumps it. */
  oil(rpm: number): number | undefined {
    return this.n.oil && oilPressure(this.n.oil, rpm, this.coolant);
  }
}

/** Oil pressure of the engine, psi. The oil is taken to be as warm as the water. */
export function oilPressure({ pressure, at, thicker, most }: OilNumbers, rpm: number, coolant: number): number {
  return Math.min(most, table(pressure, rpm) * (1 + thicker * (at - coolant)));
}

/** Pressure from a turbocharger that gives this share of its best, 0 to 1, psi. */
export const boostPressure = (best: DieselVitals['boost'], rpm: number, share: number): number => table(best, rpm) * share;

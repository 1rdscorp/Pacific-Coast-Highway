/**
 * What a truck's dashboard has on top of a car's: the air for the brakes, their heat, the engine brake and the trailer. Each has
 * one row of the same build, so the eye soon knows where to look: its name, its picture, its reading.
 */
import type { TruckDash } from '../vehicles/Vehicle';
import { Bar } from './Bar';
import { drawing, el, Live } from './dom';
import { LEGS, TRACTOR, van } from './silhouettes';
import { Afterglow, steady } from './steady';

/** The scale of the heat goes on beyond the point where the brakes have lost half, by this factor. */
const HEAT_SCALE = 1.22;
/** The heat is read in steps of so many degrees. */
const DEGREES = 10;
/** The engine brake lets go for a moment at every change of gear. That is not worth telling, seconds. */
const GEAR_CHANGE = 0.9;
const COUPLING: Record<TruckDash['trailer'], string> = { on: 'On', busy: 'Wait', off: 'Off' };
/** The drawing leaves room for the tractor to pull ahead. The stylesheet moves it, and the legs of the trailer. */
const RIG = '<svg class="rig" viewBox="0 0 246 42" preserveAspectRatio="xMinYMid" aria-hidden="true">'
  + `<g class="trailer">${van(true)}<g class="up">${LEGS.up}</g><g class="down">${LEGS.down}</g></g><g class="tractor">${TRACTOR}</g></svg>`;

export class TruckGauges {
  readonly plate: HTMLElement;
  /** The two tanks have one bar each, as a real gauge has two needles. The figure is that of the emptier one. */
  private readonly front = new Bar();
  private readonly rear = new Bar();
  private readonly applied = new Bar();
  private readonly heat = new Bar();
  private readonly steps = el('span', { class: 'steps' });
  private readonly readings = {
    air: new Live(el('b')), applied: new Live(el('b')), heat: new Live(el('b')),
    engine: new Live(el('b', { class: 'word' })), trailer: new Live(el('b', { class: 'word' })),
  };
  /** The step of the engine brake in words, for those who cannot see the picture. */
  private readonly step = new Live(el('span', { class: 'visually-hidden' }));
  private readonly holding = new Afterglow(GEAR_CHANGE);
  private figures = { air: 0, applied: 0, heat: 0 };
  /** What the plate looks like now: the zones on its scales, steps that are lit, and the trailer. */
  private zones = '';
  private lit = -1;
  private coupling = '';

  constructor() {
    const { air, applied, heat, engine, trailer } = this.readings;
    const row = (name: string, says: string, picture: Element, ...reading: (Node | string)[]) =>
      el('p', { class: name }, el('span', {}, says), picture, ...reading);
    this.plate = el('div', { class: 'truck' },
      row('air', 'Air tanks', el('span', { class: 'scale' }, this.front.node, this.rear.node), air.node, el('small', {}, 'psi')),
      row('braking', 'Braking', this.applied.node, applied.node, el('small', {}, 'psi')),
      row('heat', 'Brake heat', el('span', { class: 'scale' }, this.heat.node), heat.node, el('small', {}, '°F')),
      row('engine', 'Engine brake', this.steps, engine.node, this.step.node),
      row('coupling', 'Trailer', drawing(RIG), trailer.node),
    );
  }

  update(dt: number, truck: TruckDash): void {
    const { air, lowAir, mostAir, drum, fades, half } = truck;
    const { readings, figures, plate } = this;
    const least = Math.min(air.front, air.rear);
    const hottest = half * HEAT_SCALE;
    this.markZones(lowAir / mostAir, fades / hottest, half / hottest);
    this.front.show(air.front / mostAir);
    this.rear.show(air.rear / mostAir);
    this.applied.show(air.applied / mostAir);
    this.heat.show(drum / hottest);
    readings.air.text(String((figures.air = steady(least, figures.air))));
    readings.applied.text(String((figures.applied = steady(air.applied, figures.applied))));
    readings.heat.text(String((figures.heat = steady(drum / DEGREES, figures.heat)) * DEGREES));

    // these change at the same moment as the warning lamps
    plate.classList.toggle('low-air', least < lowAir);
    plate.classList.toggle('fading', drum > fades);
    plate.classList.toggle('faded', drum > half);

    const holds = this.holding.update(truck.retarding, dt);
    plate.classList.toggle('holding', holds);
    this.light(truck.engineBrake || (holds ? 1 : 0), truck.engineBrakeSteps); // auto-drive works it without the switch
    readings.engine.text(holds ? 'Holding' : truck.engineBrake ? 'On' : 'Off');
    this.step.text(truck.engineBrake ? `, step ${truck.engineBrake} of ${truck.engineBrakeSteps}` : '');

    if (truck.trailer !== this.coupling) plate.dataset.trailer = this.coupling = truck.trailer;
    readings.trailer.text(COUPLING[truck.trailer]);
  }

  /** Where the zones begin that a driver should stay out of, as shares of the scales. They are the same all the time. */
  private markZones(low: number, fades: number, half: number): void {
    const zones = `${low} ${fades} ${half}`;
    if (zones === this.zones) return;
    this.zones = zones;
    for (const [name, share] of [['--low', low], ['--fades', fades], ['--half', half]] as const) this.plate.style.setProperty(name, `${share * 100}%`);
  }

  private light(steps: number, of: number): void {
    if (steps === this.lit && of === this.steps.childElementCount) return;
    this.lit = steps;
    this.steps.replaceChildren(...Array.from({ length: of }, (_, i) => el('i', { class: i < steps ? 'on' : null })));
  }
}

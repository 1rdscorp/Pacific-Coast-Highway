/** The first choice of a drive: the vehicle. One card for each, and the chosen one shows while its vehicle is still on the way. */
import { is4x4, VEHICLES, type VehicleId } from '../vehicles/catalog';
import { el, Live } from './dom';
import { sideView } from './silhouettes';
import { vehicleWord } from './words';

export class VehiclePicker {
  readonly root: HTMLElement;
  chosen: VehicleId;
  private readonly cards = VEHICLES.map(({ id, name, note }) => {
    const input = el('input', { type: 'radio', name: 'vehicle', value: id, onchange: () => this.pick(id) });
    const line = new Live(el('span', {}, note));
    return { id, note, input, line, label: el('label', { class: is4x4(id) ? 'four' : null }, input, sideView(id), el('b', {}, name), line.node, el('i', { class: 'road' })) };
  });
  /** Tells people who cannot see the cards what is happening. */
  private readonly status = new Live(el('p', { class: 'visually-hidden', role: 'status' }));

  constructor(vehicle: VehicleId, private readonly onPick: (vehicle: VehicleId) => void) {
    this.root = el('fieldset', { class: 'vehicles' }, el('legend', { class: 'visually-hidden' }, 'Vehicle'), ...this.cards.map(({ label }) => label), this.status.node);
    this.chosen = vehicle;
    this.mark(null);
  }

  pick(vehicle: VehicleId): void {
    this.chosen = vehicle;
    this.onPick(vehicle);
  }

  /** Only the card of this one is chosen. */
  show(vehicle: VehicleId): void {
    this.chosen = vehicle;
    this.mark(null);
  }

  /** The chosen vehicle is on its way. */
  expect(vehicle: VehicleId): void {
    this.chosen = vehicle; // a delivery or a lesson may have asked for it
    this.mark(vehicle);
    this.status.text(`Loading the ${vehicleWord(vehicle)}`);
  }

  /** Nothing is on its way any more, and this is the vehicle that is there. */
  arrived(vehicle: VehicleId): void {
    this.show(vehicle);
    this.status.text(`The ${vehicleWord(vehicle)} is ready`);
  }

  private mark(coming: VehicleId | null): void {
    for (const { id, note, input, label, line } of this.cards) {
      input.checked = id === this.chosen;
      label.classList.toggle('coming', id === coming);
      line.text(id === coming ? 'Loading' : note);
    }
  }
}

/**
 * The warning lamps: what they say, and their symbols, which were drawn for this game in the shapes that drivers know from
 * any dashboard. Each symbol fills a square of 32 by 32. `line` marks what is drawn as a line instead of being filled in.
 */
import type { Lamp } from '../vehicles/Vehicle';
import { drawing, el } from './dom';

const CAR = 'M11.2 2.6h9.6L23.1 8h1.1A1.8 1.8 0 0 1 26 9.8v5.4a.8.8 0 0 1-.8.8h-1.1v1.6a.8.8 0 0 1-.8.8h-2a.8.8 0 0 1-.8-.8V16h-9'
  + 'v1.6a.8.8 0 0 1-.8.8h-2a.8.8 0 0 1-.8-.8V16H6.8a.8.8 0 0 1-.8-.8V9.8A1.8 1.8 0 0 1 7.8 8h1.1zM12.8 5l-1.3 3h9l-1.3-3z';

/** Brakes are a wheel between two brake shoes. Stability is a car that leaves a wavy trail. */
export const LAMPS: Record<Lamp, { says: string; symbol: string }> = {
  parkingBrake: {
    says: 'Parking brake on',
    symbol: '<circle class="line" cx="16" cy="16" r="9.8"/>'
      + '<path class="line" d="M5.4 6.4a14.3 14.3 0 0 0 0 19.2M26.6 6.4a14.3 14.3 0 0 1 0 19.2"/>'
      + '<text x="16.3" y="21.3" font-size="15">P</text>',
  },
  abs: {
    says: 'Anti-lock brakes working',
    symbol: '<circle class="line" cx="16" cy="16" r="11.9"/>'
      + '<path class="line" d="M3.2 7a15.7 15.7 0 0 0 0 18M28.8 7a15.7 15.7 0 0 1 0 18"/>'
      + '<text x="16" y="19.8" font-size="10.6" textLength="19.7">ABS</text>',
  },
  stability: {
    says: 'Stability control working',
    symbol: `<path fill-rule="evenodd" d="${CAR}"/>`
      + '<path class="line" d="M10.8 21.6c5.4 2.5-4.8 5.1.6 8.8M20.6 21.6c5.4 2.5-4.8 5.1.6 8.8"/>',
  },
  stabilityOff: {
    says: 'Stability control off',
    symbol: `<path fill-rule="evenodd" transform="translate(4.5 -1.2) scale(.72)" d="${CAR}"/>`
      + '<path class="line" d="M12.4 14.4c3.1 1.4-2.7 3 .4 5.1M19.3 14.4c3.1 1.4-2.7 3 .4 5.1"/>'
      + '<text x="16" y="31.3" font-size="12.2">OFF</text>',
  },
};
export const LAMP_NAMES = Object.keys(LAMPS) as Lamp[];

/** A lit lamp on its small dark plate. */
export const lampPlate = (name: Lamp): HTMLElement => el('span', { class: `lamp ${name}` },
  drawing(`<svg viewBox="0 0 32 32" aria-hidden="true">${LAMPS[name].symbol}</svg>`));

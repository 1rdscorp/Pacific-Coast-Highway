/**
 * The lamps on a dashboard: what they say, what their colour means, and their symbols, which were drawn for this game in the shapes that drivers know from
 * any dashboard. Each symbol fills a square of 32 by 32. `line` marks what is drawn as a line instead of being filled in.
 */
import type { Lamp } from '../vehicles/Vehicle';
import { drawing, el } from './dom';

const CAR = 'M11.2 2.6h9.6L23.1 8h1.1A1.8 1.8 0 0 1 26 9.8v5.4a.8.8 0 0 1-.8.8h-1.1v1.6a.8.8 0 0 1-.8.8h-2a.8.8 0 0 1-.8-.8V16h-9'
  + 'v1.6a.8.8 0 0 1-.8.8h-2a.8.8 0 0 1-.8-.8V16H6.8a.8.8 0 0 1-.8-.8V9.8A1.8 1.8 0 0 1 7.8 8h1.1zM12.8 5l-1.3 3h9l-1.3-3z';

/** The wheel between two brake shoes that stands for the brakes, with room for a sign inside. */
const BRAKE = '<circle class="line" cx="16" cy="16" r="11.9"/><path class="line" d="M3.2 7a15.7 15.7 0 0 0 0 18M28.8 7a15.7 15.7 0 0 1 0 18"/>';

/** A headlight from the side, whose rays are drawn to its left. */
const HEADLIGHT = '<path class="line" d="M17.2 7.2h1.6c6.4 0 10.4 3.9 10.4 8.8s-4 8.8-10.4 8.8h-1.6c-1.9-2.4-2.9-5.4-2.9-8.8s1-6.4 2.9-8.8z"/>';

/** Red: act at once. Yellow: take care. Green and blue: something is on. */
export type Tone = 'red' | 'yellow' | 'green' | 'blue';

/** An arrow to the left, over nearly all of its square. */
const ARROW = 'M1 16L14.6 3v7.2H31v11.6H14.6V29z';

/** The rays of the low beams fall to the road, those of the high beams go straight ahead. Stability is a car that leaves a wavy trail. */
export const LAMPS: Record<Lamp, { says: string; symbol: string; tone: Tone }> = {
  leftArrow: { says: 'Left turn signal on', symbol: `<path d="${ARROW}"/>`, tone: 'green' },
  rightArrow: { says: 'Right turn signal on', symbol: `<path transform="translate(32 0) scale(-1 1)" d="${ARROW}"/>`, tone: 'green' },
  lowBeams: {
    says: 'Headlights on',
    symbol: `${HEADLIGHT}<path class="line" d="M11 7.6l-8.4 3.2M10 13.2l-8.4 3.2M10 18.8L1.6 22M11 24.4l-8.4 3.2"/>`,
    tone: 'green',
  },
  highBeams: {
    says: 'High beams on',
    symbol: `${HEADLIGHT}<path class="line" d="M11 7.6H2.4M10 13.2H1.6M10 18.8H1.6M11 24.4H2.4"/>`,
    tone: 'blue',
  },
  parkingBrake: {
    says: 'Parking brake on',
    symbol: '<circle class="line" cx="16" cy="16" r="9.8"/>'
      + '<path class="line" d="M5.4 6.4a14.3 14.3 0 0 0 0 19.2M26.6 6.4a14.3 14.3 0 0 1 0 19.2"/>'
      + '<text x="16.3" y="21.3" font-size="15">P</text>',
    tone: 'red',
  },
  abs: {
    says: 'Anti-lock brakes working',
    symbol: `${BRAKE}<text x="16" y="19.8" font-size="10.6" textLength="19.7">ABS</text>`,
    tone: 'yellow',
  },
  stability: {
    says: 'Stability or traction control working',
    symbol: `<path fill-rule="evenodd" d="${CAR}"/>`
      + '<path class="line" d="M10.8 21.6c5.4 2.5-4.8 5.1.6 8.8M20.6 21.6c5.4 2.5-4.8 5.1.6 8.8"/>',
    tone: 'yellow',
  },
  stabilityOff: {
    says: 'Stability control off',
    symbol: `<path fill-rule="evenodd" transform="translate(4.5 -1.2) scale(.72)" d="${CAR}"/>`
      + '<path class="line" d="M12.4 14.4c3.1 1.4-2.7 3 .4 5.1M19.3 14.4c3.1 1.4-2.7 3 .4 5.1"/>'
      + '<text x="16" y="31.3" font-size="12.2">OFF</text>',
    tone: 'yellow',
  },
  antiLockOff: {
    says: 'Anti-lock and traction control off',
    symbol: '<path class="line" d="M7.2 2.6a13.4 13.4 0 0 0 0 14.8M24.8 2.6a13.4 13.4 0 0 1 0 14.8"/><circle class="line" cx="16" cy="10" r="8.2"/>'
      + '<text x="16" y="12.9" font-size="8" textLength="13.6">ABS</text><text x="16" y="31.3" font-size="12.2">OFF</text>',
    tone: 'yellow',
  },
  lowAir: {
    says: 'Air for the brakes is low',
    symbol: `${BRAKE}<text x="16" y="16" font-size="9.8" textLength="17">AIR</text><path class="line" d="M16 18.6v5.6M13 21.6l3 3 3-3"/>`,
    tone: 'red',
  },
  hotBrakes: {
    says: 'Brakes are hot and hold less',
    symbol: `${BRAKE}<path d="M12.5 9.9a2 2 0 0 1 4 0v7.6a3.9 3.9 0 1 1-4 0z"/><path class="line" d="M19.7 9.9h1.7M19.7 13.4h1.7M19.7 16.9h1.7"/>`,
    tone: 'yellow',
  },
};
/** These two blink. Each has a place that is always its own, and all the others share theirs: see `Telltales` and `Instruments`. */
export const ARROWS = ['leftArrow', 'rightArrow'] as const;
export const COMING_AND_GOING: readonly Lamp[] = (Object.keys(LAMPS) as Lamp[]).filter((name) => !ARROWS.some((arrow) => arrow === name));
/** ABS and stability control often work for an instant only. Their lamps stay on at least this long, seconds: two blinks. */
export const LEAST_LIT: Partial<Record<Lamp, number>> = { abs: 0.72, stability: 0.72 };

export const symbolOf = (name: Lamp): Element => drawing(`<svg viewBox="0 0 32 32" aria-hidden="true">${LAMPS[name].symbol}</svg>`);
/** A lit lamp on its small dark plate. */
export const lampPlate = (name: Lamp): HTMLElement => el('span', { class: `lamp ${name} ${LAMPS[name].tone}` }, symbolOf(name));

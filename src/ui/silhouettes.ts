/**
 * Side views of the vehicles, drawn for this game in the plain shapes of road signs. They take the colour of the text around them.
 * The unit is a tenth of a metre and the lower edge is the road, so the drawings have the proportions of the real thing.
 */
import { isTruck, type VehicleId } from '../vehicles/catalog';
import { drawing } from './dom';
import { latch } from './steady';

const tyres = (radius: number, y: number, ...places: number[]): string => places.map((x) =>
  `<circle cx="${x}" cy="${y}" r="${radius * 0.68}" fill="none" stroke="currentColor" stroke-width="${radius * 0.64}"/>`).join('');

export const CAR = '<path fill-rule="evenodd" d="M1.9 12.5C1 12.5.6 12 .5 11.2L.2 7C.1 5.6.4 4.9 1.5 4.7L6.8 4C10.3 2 13.6.3 19 .1 24.6-.1 28 .5 31 2l5.8 2.9'
  + 'c4.7.3 8.2.9 10.3 1.9 1.5.7 1.8 1.8 1.8 3.2v1.3c0 .8-.4 1.2-1.2 1.2h-4.2a4.2 4.2 0 1 0-8 0H15.2a4.2 4.2 0 1 0-8 0z'
  + `M9.9 4.5H20V1.4c-4.4.2-7.3 1.3-10.1 3.1zM21.3 1.4v3.1H33L30.1 3c-2.2-1.1-4.8-1.7-8.8-1.6z"/>${tyres(3.3, 11.2, 11.2, 39.5)}`;

/** Low and wide, with larger wheels behind. */
const SUPERCAR = '<path fill-rule="evenodd" d="M1.9 12.6C.9 11.6.1 9.6.1 8L.2 5.9l4.3-.2C9 4.7 12 3.6 16.1 3.4c3.4-.2 7.4-.5 9.4.3L32.3 7c1.2-.7 2.6-.9 4-.4 3 1 5.3 2.2 6.4 3.9.5.9.5 1.8 0 2.4l-1 .4h-3.2a3.8 3.8 0 1 0-7.6 0H11.4'
  + `a4 4 0 1 0-7.9-.5zM13.6 6.4h15.2l-4.1-1.9c-3.4-.7-7.6-.2-11.1 1.9z"/>${tyres(3.57, 10.93, 7.5)}${tyres(3.22, 11.28, 34.7)}`;

/** Tall and square, on wheels with thick tyres. */
const SUV = '<path fill-rule="evenodd" d="M2.2 11.4C1.2 11.2.8 10.6.8 9.6L1 4.2 2.6-2.2C2.9-3 3.5-3.4 4.5-3.5L21.5-3.6c1.8 0 3 .4 4.1 1.5l5 5 11.6 1.3c2 .3 3.3 1.3 3.5 3l.4 2.9c0 .9-.4 1.3-1.2 1.3h-2.4a4.9 4.9 0 1 0-9.7 0H14.3a4.9 4.9 0 1 0-9.7 0z'
  + `M4 2.8h6.4V-1.9H5.1zM12 2.8h7V-1.9h-7zM20.6 2.8h7.6l-3.7-3.7c-.7-.7-1.4-1-2.4-1h-1.5z"/>${tyres(3.9, 10.6, 9.5, 37.5)}`;
/** Short, without a roof: a tub, the frame of the windshield, the bars behind the seats, and a spare wheel at the back. */
const OPEN = '<path fill-rule="evenodd" d="M5 10.6V3.2h13.4l1.2 2h4.6L25 3.2l14.6.5c1.4.1 2.2.9 2.3 2.2l.2 3.4c0 .8-.4 1.2-1.1 1.2h-.5a5.2 5.2 0 1 0-9.9 0H18.4a5.2 5.2 0 1 0-9.9 0z"/>'
  + `<path d="M25.2 3.4l-3-7.3 1.5-.5 3.2 7.8zM7 3.4l.7-6.6c.1-1 .6-1.4 1.6-1.4h6l-.1 1.5H9.8L8.6 3.4zM13.6 3.4l.1-7.6h1.6l-.1 7.6z"/>${tyres(4.2, 10.3, 13.4, 36)}${tyres(2.7, 4.6, 3.4)}`;

/** Cab, sleeper, and the frame with the plate that carries the trailer, where they are when it is on. */
export const TRACTOR = '<path fill-rule="evenodd" d="M168.8 37.2v-33a2.4 2.4 0 0 1 2.4-2.4h5.6c4 0 6.7 1.5 9 4.6l5 6.9 7.7 8.3 14.9 2.7c4.6.8 6 2.9 6.3 6.7l.5 5.9'
  + 'a1.6 1.6 0 0 1-1.6 1.7h-2.3a6.9 6.9 0 1 0-13.4 0h-32.7a1.4 1.4 0 0 1-1.4-1.4zM185 13.6v7.3h11.3l-6.5-7.3zM174 13.6v5h6.5v-5z"/>'
  + `<path d="M141 31.2h5l2-1.9h10l2 1.9h9v3.6h-28z"/>${tyres(5.1, 36.9, 143.5, 156.7, 209.6)}`;

/** The legs on which the trailer stands without a tractor: pulled up, and down on the road. */
export const LEGS = { up: '<path d="M125 29.9h2.6v7H125z"/>', down: '<path d="M125 29.9h2.6v10.5h1.9V42h-6.4v-1.6h1.9z"/>' };

/** The trailer without its legs. An empty one is only an outline. */
export const van = (full: boolean): string =>
  `<path fill-rule="evenodd" d="M1.5.9H160a1.5 1.5 0 0 1 1.5 1.5V30H0V2.4A1.5 1.5 0 0 1 1.5.9z${full ? '' : 'M2.6 3.5v23.9h156.3V3.5z'}"/>`
  + `<path d="M21 29.9h32v3.5H21zM1.5 29.9h1.8v6.6H1.5z"/>${tyres(5.1, 36.9, 30.5, 43)}`;

const SMALL = { car: CAR, supercar: SUPERCAR, suv: SUV, open4x4: OPEN };

/** The drawing stands at the lower left of whatever room it is given. The air above the car keeps it smaller than a truck. */
export function sideView(vehicle: VehicleId): Element {
  const [box, parts] = isTruck(vehicle) ? ['0 0 221 42', van(vehicle === 'truck-full') + LEGS.up + TRACTOR] : ['0 -5 49 19.5', SMALL[vehicle as keyof typeof SMALL]];
  return drawing(`<svg class="side-view" viewBox="${box}" preserveAspectRatio="xMinYMax" aria-hidden="true">${parts}</svg>`);
}

/** The two 4x4s from the side and from behind, for the gauges that show how they stand: on the screen, and on their own display. */
const TYRES = '<path d="M1 7.2h4.2v7.4H1zM16.8 7.2H21v7.4h-4.2z"/>';
export const STANDS = {
  suv: {
    beside: SUV,
    behind: `${TYRES}<path fill-rule="evenodd" d="M2.2 11V3.4L4.6-2.4c.3-.7.9-1.1 1.7-1.1h9.4c.8 0 1.4.4 1.7 1.1l2.4 5.8V11zM5 3h12l-1.6-4.3H6.6z"/>`,
  },
  open: {
    beside: OPEN,
    behind: `${TYRES}<path fill-rule="evenodd" d="M2 10.4V3.8h1.8L4.6-4.4h12.8l.8 8.2H20v6.6zM5.6 3.8h10.8l-.6-6.6H6.2z"/><circle cx="11" cy="6.4" r="3.6"/>`,
  },
};
/** Whoever has rolled past his side has his wheels up as seen from the side, too. Around it, a little this way or that way changes nothing. `up` is whether they were up so far. */
const PAST = { on: 1.05, off: 0.95 };
export const wheelsUp = (roll: number, up: boolean): boolean => latch(Math.abs(roll) / (Math.PI / 2), up, PAST);
/** On the screen each turns about its own middle. */
const standing = (box: string, parts: string): string => `<svg viewBox="${box}" aria-hidden="true">${parts}</svg>`;
export const BESIDE = { suv: standing('0 -5 47 20', STANDS.suv.beside), open: standing('0 -5 47 20', STANDS.open.beside) };
export const BEHIND = { suv: standing('-4 -5.4 30 20.4', STANDS.suv.behind), open: standing('-4 -5.4 30 20.4', STANDS.open.behind) };

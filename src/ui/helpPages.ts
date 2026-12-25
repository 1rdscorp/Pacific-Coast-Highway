/** What the help panel says, page by page: every key, what the dashboard shows, and how to handle the truck. */
import type { Dash } from '../vehicles/Vehicle';
import { drawing, el } from './dom';
import { Instruments } from './Instruments';
import { allControls, ControlsList } from './keyList';
import { LAMP_NAMES, LAMPS, lampPlate } from './lamps';
import { withKeys } from './prompts';
import { LEGS, TRACTOR, van } from './silhouettes';
import type { Page } from './TabbedPanel';

/** The full truck on a long grade: hot brakes, and an engine brake that is at work. */
const EXAMPLE: Dash = {
  selector: 'D', gear: 7, rpm: 1700, redline: 2100, maxRpm: 2500,
  lamps: { parkingBrake: false, abs: false, stability: false, stabilityOff: false, antiLockOff: false, lowAir: false, hotBrakes: false },
  truck: {
    air: { front: 112, rear: 104, applied: 22 }, lowAir: 60, mostAir: 150, drum: 460, fades: 374, half: 558,
    engineBrake: 2, engineBrakeSteps: 3, retarding: true, trailer: 'on', oil: 60, boost: 0,
  },
  fuel: 0.7, coolant: 195, odometer: 0,
};
const SELECTOR: [letter: string, means: string][] = [
  ['P', 'Parked'], ['R', 'Reverse'], ['D', 'Drive, with the gear it is in'], ['M', 'You shift by hand'],
];
/** The rows of the truck's gauges, from top to bottom. */
const GAUGES: [name: string, says: string][] = [
  ['Air tanks', 'Air works the brakes. One bar is for the front, one for the rear. In the red, stop until they have filled up.'],
  ['Braking', 'How much air the pedal sends to the brakes.'],
  ['Brake heat', 'The hottest brake. In the yellow an emergency stop takes longer, in the red much longer.'],
  ['Engine brake', 'The step that is on. Green while it holds the truck back.'],
  ['Trailer', 'On, off, or wait while its legs move.'],
];

/** The small dials on the dashboards, by what is written on them. What cannot happen to engine and tank follows from `vitals` in src/config/physics.ts. */
const DIALS: [vehicle: string, says: string][] = [
  ['Car:', 'C to H is how hot the engine is, E to F the fuel. Neither can leave you stranded.'],
  ['Truck:', 'Water is how hot the engine is, oil and boost the pressure of the oil and the turbo, brake how hard you brake. Only the air can stop you: with front or rear '
    + 'air in the red, wait until it has filled up.'],
];

/** Small scenes from the roadside, 300 by 92 in the unit of the side views. */
const scene = (parts: string): Element => drawing(`<svg class="scene" viewBox="0 0 300 92" aria-hidden="true">${parts}</svg>`);
const HILLS = '<path class="far" d="M-40 64C-6 40 22 22 52 26s36 20 62 18 44-26 74-24 40 24 66 26 36-8 86-2v60H-40z"/>';
const ROAD = '<path class="land" d="M-60 42h440v80H-60z"/><path class="asphalt" d="M-60 42h440v9H-60z"/><path class="dashes" d="M-52 46.5h440"/>';
/** Between the trailer and the tractor: 1 points ahead, -1 back. */
const arrow = (turn: 1 | -1): string => `<path class="arrow" transform="translate(196 15) scale(${turn} 1)" d="M-16-3.2H2v-6.3L17 0 2 9.5V3.2h-18z"/>`;
const APART = `${ROAD}${van(true)}${LEGS.down}<path class="kingpin" d="M151 30h2.8v3.4H151z"/><g transform="translate(62 0)">${TRACTOR}</g>`;
const SCENES = {
  downhill: scene(`${HILLS}<g transform="rotate(5 150 42) translate(44 18)">${ROAD}${van(true)}${LEGS.up}${TRACTOR}</g>`),
  uncoupling: scene(`${HILLS}<g transform="translate(6 30)">${APART}${arrow(1)}</g>`),
  coupling: scene(`${HILLS}<g transform="translate(6 30)">${APART}${arrow(-1)}<circle class="here" cx="152.4" cy="31.6" r="5.4"/></g>`),
};

const section = (title: string, ...content: Node[]): HTMLElement => el('section', {}, el('h3', {}, title), ...content);
/** They may name {actions}. */
const steps = (...texts: string[]): HTMLElement => el('ol', {}, ...texts.map((text) => el('li', {}, ...withKeys(text))));
const terms = (list: [string, string][], kind: string): HTMLElement =>
  el('dl', { class: kind }, ...list.map(([term, says]) => el('div', {}, el('dt', {}, term), el('dd', {}, says))));

/** `change` opens the controls screen. */
export function helpPages(attribution: string[], change: () => void): Page[] {
  const sample = new Instruments();
  sample.update(9, 34, EXAMPLE); // so long that every needle has settled
  for (const { plate } of [sample, sample.truck]) plate.setAttribute('aria-hidden', 'true');
  return [
    {
      name: 'Controls',
      content: [
        ...allControls().map(({ title }, i, all) => section(title, new ControlsList(() => allControls()[i]!.rows).node,
          ...(i === all.length - 1 ? [el('button', { class: 'button outline small', type: 'button', onclick: change }, 'Change controls')] : []))),
        section('Sources', el('ul', {}, ...attribution.map((line) => el('li', {}, line.replace('(c)', '©'))))),
      ],
    },
    {
      name: 'Dashboard',
      content: [
        section('Speed and gears', sample.plate,
          el('p', {}, 'The bar is the engine speed, 1,000 turns a minute for each block. Red is too fast.'), terms(SELECTOR, 'letters')),
        section('In the driver\'s seat',
          el('p', {}, ...withKeys('When you can read the dashboard, speed, lamps and gauges leave the screen. {instruments} brings them back. '
            + 'The display between the dials shows the gear, and warnings in words.')), terms(DIALS, 'dials-in-words')),
        section('Warning lamps', el('ul', { class: 'legend' }, ...LAMP_NAMES.map((name) => el('li', {}, lampPlate(name), LAMPS[name].says)))),
        section('Postmiles (PM)', el('p', {}, 'The numbers on the white paddles beside the road: miles from the south end of the county.')),
        section('Truck gauges', sample.truck.plate, terms(GAUGES, 'gauges')),
      ],
    },
    {
      name: 'Truck',
      content: [
        section('Taking bends',
          el('p', {}, 'The speed limit is for cars. A full trailer tips over well below it: take bends at 30 mph, and tight ones at 25. '
            + 'Keep to the outside, because the trailer cuts the corner.')),
        section('Going downhill', SCENES.downhill,
          el('p', {}, 'On a long grade the brakes get so hot that they hold less and less.'),
          steps('Slow down before the grade begins.',
            'Press {engineBrake} for the engine brake: step 1, 2, 3, then off again.',
            'If that is not enough, brake firmly, then let go again. Brakes that are always on cannot cool.')),
        section('Uncoupling the trailer', SCENES.uncoupling,
          steps('Stop on level ground.',
            'Press {trailer}. The trailer sets its own brakes and lowers its legs.',
            'Wait until the gauge, or the display in the cabin, says that it is off.',
            'Pull ahead slowly.')),
        section('Backing up',
          el('p', {}, ...withKeys('The trailer goes the other way: to send its tail to the left, steer to the right. Correct early and gently. '
            + 'If it folds, pull ahead to straighten it. In the driver\'s seat, look into the door mirrors with {lookLeft} and {lookRight}, or hold {lookBack} to lean '
            + 'out of the window.'))),
        section('Coupling the trailer', SCENES.coupling,
          steps('Line up straight ahead of it. In the driver\'s seat, hold {lookBack} to see it.',
            'Back up slowly. The yellow box on the screen says where the kingpin is, the steel pin under the front of the trailer.',
            'Within 12 inches of the middle it locks by itself. Wait until the legs are up.',
            'Missed it? Pull ahead and try again, or press {reset} to get the whole truck back.')),
      ],
    },
  ];
}

/** What the help panel says, page by page: every key, what the dashboard shows, how to handle the truck, how to drive in rain, in fog and at night, and how to get along with the others. */
import { STARS, TRAIL } from '../config/modes';
import { PHYSICS } from '../config/physics';
import { DOWNHILL, LOCK, TIRE } from '../vehicles/cockpit/TrailDisplay';
import { allDark, type Dash, type OffroadDash } from '../vehicles/Vehicle';
import { DIFFICULTY, difficultySign } from './difficulty';
import { drawing, el } from './dom';
import { Instruments } from './Instruments';
import { allControls, automaticControls, ControlsList, ONLY_4X4, signalControls } from './keyList';
import { ARROWS, COMING_AND_GOING, LAMPS, lampPlate } from './lamps';
import { withKeys } from './prompts';
import { CAR, LEGS, TRACTOR, van } from './silhouettes';
import { STOPS } from './stoppingDistances';
import type { Page } from './TabbedPanel';

/** The full truck on a long grade: hot brakes, and an engine brake that is at work. */
const EXAMPLE: Dash = {
  selector: 'D', gear: 7, rpm: 1700, redline: 2100, maxRpm: 2500,
  lamps: allDark(),
  truck: {
    air: { front: 112, rear: 104, applied: 22 }, lowAir: 60, mostAir: 150, drum: 460, fades: 374, half: 558,
    engineBrake: 2, engineBrakeSteps: 3, retarding: true, trailer: 'on', boost: 0,
  },
  fuel: 0.7, coolant: 195, odometer: 0,
};
/** A 4x4 that crawls down a steep place, leaning to one side. */
const FOUR: OffroadDash = {
  shape: 'suv', drive: '4L', shifting: false, rearLocked: true, frontLocked: false, locking: false, descent: { on: true, holds: true, mph: 3 }, tires: { set: 'trail', psi: PHYSICS.suv.offroad.pressure.psi.trail, changing: false },
  swayBar: null, winch: { hooked: false, feet: 0, turns: null, load: 0 }, pitch: -0.3, roll: 0.17, marks: { pitch: [0.44, 0.61], roll: [0.44, 0.56] },
};
type Term = [name: string, says: string, sign?: string];
/** The rows of its gauges, and the signs that stand for them on the display in the cabin. */
const SWITCHES: Term[] = [
  ['Drive', '2H for the highway, 4H for dirt, 4L to crawl.'],
  ['Lockers', 'Both wheels of an axle turn together, also when one is in the air. Only in 4L.', LOCK],
  ['Descent', 'Keeps this speed downhill by itself. Only in 4L.', DOWNHILL],
  ['Tires', 'Soft for rock and sand, full for the road.', TIRE],
];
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

/** What costs points, from `COSTS` in src/config/modes.ts. */
const POINTS: [what: string, says: string][] = [
  ['Speeding', 'More than 5 mph over the limit, for longer than 3 seconds.'],
  ['Hard braking', '5 points every time. Look far ahead, and slow down early.'],
  ['Damage', 'A point for every percent. At 100% it is over.'],
  ['Hot brakes', 'As long as the gauge is in the yellow or red.'],
  ['Being late', 'A point for every 6 seconds.'],
  ['Cones', '8 points for each one that you knock over.'],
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
  rain: scene(`${HILLS}<g transform="translate(0 30)">${ROAD}<g transform="translate(108 18.6) scale(1.65)">${CAR}</g></g><path class="rain" d="${streaks()}"/>`),
  // a tyre that rolls to the right, up onto a wedge of water
  floating: scene('<path class="asphalt" d="M0 74h300v18H0z"/><path class="water" d="M118 74c26 0 32-4 44-9s26-3 138-3v12z"/><path class="tyre" d="M128 7a31 31 0 1 0 0 62 31 31 0 1 0 0-62zm0 12a19 19 0 1 1 0 38 19 19 0 1 1 0-38z"/>'
    + '<path class="arrow" transform="translate(206 38)" d="M-16-3.2H2v-6.3L17 0 2 9.5V3.2h-18z"/><path class="arrow" transform="translate(80 52) rotate(-90)" d="M-16-3.2H2v-6.3L17 0 2 9.5V3.2h-18z"/>'),
  // not to scale: at 45 mph three seconds are 200 feet
  distance: scene(`${HILLS}<g transform="translate(0 30)">${ROAD}<g transform="translate(16 28.6)">${CAR}</g><g transform="translate(206 0)">${van(false)}${LEGS.up}</g></g>`
    + '<path class="arrow" d="M76 58l11-7v4.6h97V51l11 7-11 7v-4.6H87V65z"/><text x="135.5" y="46">3 seconds</text>'),
  // two that have met head-on. Yellow lamps flash at all corners
  crash: scene(`${HILLS}<g transform="translate(0 30)">${ROAD}<g transform="translate(66 18.4) rotate(-3.5 14 22) scale(1.65)">${CAR}</g><g transform="translate(231 18.4) rotate(3.5 -14 22) scale(-1.65 1.65)">${CAR}</g></g>`
    + `<path class="flash" d="${[-1, 1].map((way) => `M${148.5 + way * 90} 56h${way * 7}m${way * -8.5}-6l${way * 5}-5m${way * -5} 17l${way * 5} 5`).join('')}"/>`),
};

/** Rain that the wind drives a little to the left, always the same. */
function streaks(): string {
  return Array.from({ length: 46 }, (_, k) => `M${(k * 61.8) % 312} ${(k * 37.7) % 84}l-2.4 9`).join('');
}

/** Whose picture the moon wears. Everything else that asks for a credit belongs to the map, and stands in its data. */
const MOON = 'Moon: NASA\'s Scientific Visualization Studio';

const section = (title: string, ...content: Node[]): HTMLElement => el('section', {}, el('h3', {}, title), ...content);
/** They may name {actions}. */
const steps = (...texts: string[]): HTMLElement => el('ol', {}, ...texts.map((text) => el('li', {}, ...withKeys(text))));
/** How far it takes to stop from 60 mph. */
const stops = (): HTMLElement => {
  const cell = ([feet, metres]: readonly [number, number]) => el('td', {}, `${feet} ft`, el('small', {}, `${metres} m`));
  return el('table', { class: 'stops' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'From 60 mph'), el('th', { scope: 'col' }, 'Dry'), el('th', { scope: 'col' }, 'Wet'))),
    el('tbody', {}, ...STOPS.map(([vehicle, dry, wet]) => el('tr', {}, el('th', { scope: 'row' }, vehicle), cell(dry), cell(wet)))));
};
const terms = (list: Term[], kind: string): HTMLElement =>
  el('dl', { class: kind }, ...list.map(([term, says, sign]) => el('div', {},
    el('dt', {}, term, sign ? drawing(`<svg viewBox="0 0 24 24" aria-hidden="true">${sign}</svg>`) : null), el('dd', {}, says))));

/** The keys of one group, as they are now. */
const keysIn = (title: string): HTMLElement => new ControlsList(() => allControls().find((group) => group.title === title)!.rows).node;

/** `change` opens the controls screen. */
export function helpPages(attribution: string[], change: () => void): Page[] {
  const sample = new Instruments();
  sample.update(9, 34, EXAMPLE); // so long that every needle has settled
  const byHand = new ControlsList(automaticControls);
  byHand.node.classList.add('in-a-row');
  sample.offroad.update(FOUR);
  for (const { plate } of [sample, sample.truck, sample.offroad]) plate.setAttribute('aria-hidden', 'true');
  return [
    {
      name: 'Controls',
      content: [
        ...allControls().flatMap(({ title }, i, all) => (title === ONLY_4X4 ? [] : [section(title, keysIn(title),
          ...(i === all.length - 1 ? [el('button', { class: 'button outline small', type: 'button', onclick: change }, 'Change controls')] : []))])),
        el('section', { class: 'sources' }, el('h3', {}, 'Sources'), el('p', {}, `${[...attribution, MOON].join('. ').replace('(c)', '©')}.`)),
      ],
    },
    {
      name: 'Dashboard',
      content: [
        section('Speed and gears', sample.plate,
          el('p', {}, 'The bar is the engine speed, 1,000 turns a minute for each block. Red is too fast.'), terms(SELECTOR, 'letters')),
        section('In the driver\'s seat',
          el('p', {}, ...withKeys('When you can read the dashboard, speed and gauges leave the screen. {instruments} brings them back. '
            + 'Warnings stand between the dials.')), terms(DIALS, 'dials-in-words')),
        section('Lamps', el('ul', { class: 'legend' }, el('li', {}, ...ARROWS.map(lampPlate), 'Turn signals, or both: hazard lights'),
          ...COMING_AND_GOING.map((name) => el('li', {}, lampPlate(name), LAMPS[name].says))),
          el('p', {}, 'A turn signal goes off by itself after a turn, but not after a lane change.')),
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
    {
      name: 'Off-Road',
      content: [
        section('Keys', keysIn(ONLY_4X4)),
        section('The trails',
          el('p', {}, 'Brown signs at the road show the way. ', ...(['easy', 'medium', 'difficult'] as const).flatMap((level) => [difficultySign(level), `${DIFFICULTY[level]}${level === 'difficult' ? '. ' : ', '}`]),
            'The clock runs from START to FINISH, and your best times are kept for each vehicle.'),
          el('p', {}, 'The trails are invented. In life this land is private, or closed to cars.')),
        section('Before you turn off',
          steps('Shift to 4H. Where it gets steep, stop and go on to 4L.', 'Let some air out of the tires. Fill them again for the highway.')),
        section('Rocks and ledges',
          steps('Stop, shift to 4L, then use the lockers.', 'Put a tire on the rock, not the middle of the vehicle.', 'Hold the gas steadily, slower than a walk. In 4L a light foot holds the speed by itself.')),
        section('Steep hills',
          el('p', {}, 'Go straight up and down. If you do not make it, do not turn around: back down in reverse.'),
          el('p', {}, ...withKeys('Going down in 4L, {hillDescent} keeps your speed once you let go of both pedals. To back up there, stop, press {shiftDown}, then give gas.'))),
        section('Water',
          el('p', {}, 'Go through at a walk, without stopping. No creek here is too deep. Just after it the brakes are weak.')),
        section('The winch',
          steps('{winch} hooks it onto a tree, a rock or a winch post ahead, or lets go.', 'Hold {cableIn} to pull, and give a little gas.', 'It also turns you back onto your wheels.')),
        section('How it stands', sample.offroad.plate,
          el('p', {}, 'Yellow: no further. Red: about to tip over. The small signs are those on the display in the cabin.'), terms(SWITCHES, 'gauges')),
        section('Stuck',
          el('p', {}, ...withKeys(`{reset} puts you back to where you last stood well. Against the clock that costs ${TRAIL.putBack} seconds.`))),
      ],
    },
    {
      name: 'Modes',
      content: [
        section('Free Drive',
          el('p', {}, 'Drive wherever you like, with the vehicle, the hour, the weather and the traffic that you have chosen. There are no points. Only when a 4x4 passes the START sign of a trail does a clock run, '
            + 'and it is gone when you leave the trail.')),
        section('Off-Road',
          el('p', {}, 'One of three trails in a 4x4, against the clock: from START past every checkpoint to FINISH. There are no points here either, only your time. The page Off-Road tells how to get through.')),
        section('Delivery',
          el('p', {}, ...withKeys('Bring the load to the place on the green sign before the time is up, and stop with all of the truck between the cones. The flag on the map, {map}, shows where that is.')),
          el('p', {}, 'Rain, fog and dense traffic give you more time. The clock starts when you set off, and stands still in the menu.')),
        section('Points', terms(POINTS, 'points-in-words'),
          el('p', {}, `You begin with 100. ${STARS.pass} are enough, ${STARS.two} earn two stars, and ${STARS.three} earn three.`)),
        section('Driving School',
          el('p', {}, 'Five lessons, on an empty road and in clear weather. The yellow box says what to do, and the plate beside your speed shows the speed that counts. Afterward your own weather and traffic are back.')),
        section('Backing a trailer',
          steps('Look at the bay from all around, with {viewOrbit}. Drag to turn the view.',
            'To send the trailer to the right, steer left. Go no faster than a walk.',
            'As soon as the trailer turns, steer the other way to follow it.',
            'If it folds, pull ahead until it is straight, and begin again.')),
        section('Starting again',
          el('p', {}, ...withKeys('{reset} puts you back on the road for 10 points, and brings you back to a place that you have passed. To start afresh or to give up, open the menu, {pause}.'))),
      ],
    },
    {
      name: 'Weather',
      content: [
        section('Time and weather',
          el('p', {}, ...withKeys('Choose both on the start screen or in the menu, {pause}. In the middle of a drive new weather moves in little by little. The small buttons beside '
            + 'the clock stop it, run it in real time, or let an hour go by in two minutes.'))),
        section('Wet roads', SCENES.rain,
          el('p', {}, 'In the rain your tires have a fifth less grip, and even less once they slide. Drive 5 to 10 mph slower with the car, and 15 with the '
            + 'truck. Steer gently, and brake early.'),
          stops()),
        section('Deep puddles', SCENES.floating,
          el('p', {}, 'Water stands in the wheel tracks where the road is level, at low points and along the edges. From about 45 mph on it lifts your tires off '
            + 'the road. Then steering and brakes do next to nothing. If only one side is in the water, the car pulls that way.'),
          steps('Let go of {throttle}.', 'Hold the steering wheel straight, and do not brake hard.', 'Wait until the tires grip again. That takes a second or less.')),
        section('The truck in the rain',
          el('p', {}, ...withKeys('The empty truck is the difficult one. Its tires carry little, so they slide and float first, and if they lock in a bend it '
            + 'folds up. Leave the anti-lock brakes on: {antiLock} switches them. The full truck tips over in bends as it does on a dry road.'))),
        section('Fog and darkness',
          el('p', {}, 'Go only as fast as you can stop within what you see. Low beams reach 250 feet, enough for 40 mph with a car and 35 with the truck. High beams reach '
            + '430 feet, but in thick fog they only blind you. Fog also leaves the road a little damp: allow a few more feet to stop.')),
        section('Lights and wipers',
          el('p', {}, 'They look after themselves. On a dark road high beams come on above 25 mph. You can also switch them by hand:'),
          byHand.node),
      ],
    },
    {
      name: 'Traffic',
      content: [
        section('How much traffic',
          el('p', {}, ...withKeys('Choose it on the start screen or in the menu, {pause}: from an empty road to a holiday weekend. It works at once, also in the middle of a drive.'))),
        section('Keeping your distance', SCENES.distance,
          el('p', {}, 'When the one ahead passes a sign, count three seconds until you pass it. Take twice as long on a wet road, and in the truck.')),
        section('After a crash', SCENES.crash,
          el('p', {}, ...withKeys('Press {reset}. It puts you back in your lane, and whoever is in the way there is gone, wrecks too.')),
          el('p', {}, 'After a light bump the others drive on. After a real crash they stay where they are, with their hazard lights on.')),
        section('Auto-drive',
          el('p', {}, ...withKeys('{autodrive} switches it on. Steer or brake to take over. It waits for a gap before it pulls out, keeps its distance, and slows down for rain, fog and darkness.')),
          el('p', {}, ...withKeys('It follows, but it does not overtake. If somebody blocks the road for good, take over and drive around them, or press {reset}.'))),
        section('Signals and horn', new ControlsList(signalControls).node,
          el('p', {}, 'Whoever slows down ahead with a blinking light is about to turn off or stop. No gap to pull out? Signal and wait: soon somebody lets you in.')),
        section('Letting others by',
          el('p', {}, 'If five or more follow you, pull into the next pullout and let them by: that is the law in California. If you stop in your lane, they honk and drive around you as soon as the '
            + 'other lane is free.')),
      ],
    },
  ];
}

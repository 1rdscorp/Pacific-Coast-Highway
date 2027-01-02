/**
 * Where a drive begins: free, on a trail against the clock, with a delivery, or with a lesson. For a free drive: pick a vehicle, a landmark, a side road or a trail, a direction, the time of day, the weather, the traffic,
 * the volume and the picture quality. Also the pause menu.
 */
import { onTheDay } from '../conditions/Conditions';
import type { PaceName, WeatherName } from '../config/conditions';
import { GRAPHICS, type QualityName } from '../config/graphics';
import type { TrafficLevel } from '../config/traffic';
import { METRES_PER_MILE } from '../core/math';
import { clock } from '../modes/Delivery';
import type { Byway } from '../map/Byway';
import type { MapSection } from '../map/MapSection';
import type { Catalog, Landmark } from '../map/types';
import type { Modes } from '../modes/Modes';
import type { ModeId } from '../modes/types';
import { is4x4, type VehicleId } from '../vehicles/catalog';
import { Brief } from './Brief';
import { creditLine } from './credit';
import { desktopButtons } from './DesktopButtons';
import { DIFFICULTY, difficultySign } from './difficulty';
import { el } from './dom';
import { ControlsList, firstControls } from './keyList';
import { ModePicker } from './ModePicker';
import { LiveLine, shortcut } from './prompts';
import shieldUrl from './shield.svg';
import { SoundPicker, type Loudness, type SoundActions } from './SoundPicker';
import { scoreMark, TaskList } from './TaskList';
import { TimePicker, type Outside } from './TimePicker';
import { TrafficPicker } from './TrafficPicker';
import { VehiclePicker } from './VehiclePicker';
import { WeatherPicker } from './WeatherPicker';
import type { WheelNews } from './WheelNews';
import { approach, bound, course, vehicleWord } from './words';

/** The two buttons that lead from here to the road. */
const WAYS_OUT = { resume: 'Resume', drive: 'Drive' };
const STARTS: Record<ModeId, string> = { free: WAYS_OUT.drive, offroad: 'Start the trail', delivery: 'Start the delivery', school: 'Start the lesson' };
export type WayOut = keyof typeof WAYS_OUT;

export interface StartActions extends SoundActions {
  /** Drive from the chosen landmark in the chosen direction. */
  drive(): void;
  resume(): void;
  map(): void;
  controls(): void;
  help(): void;
  quality(name: QualityName): void;
  vehicle(id: VehicleId): void;
  time(hours: number): void;
  pace(name: PaceName): void;
  weather(name: WeatherName): void;
  traffic(level: TrafficLevel): void;
  /** The player looks at what there is to do. */
  mode(mode: ModeId): void;
  /** Tells the player something that has no room in the menu. */
  say(text: string): void;
}

/** Who else is on the road. */
export interface Around { readonly trafficLevel: TrafficLevel }

export class StartScreen {
  readonly root: HTMLElement;
  private readonly landmarks: Landmark[];
  private readonly miles: HTMLElement[] = [];
  private readonly vehicles: VehiclePicker;
  private readonly buttons: Record<WayOut, HTMLButtonElement>;
  private readonly change: HTMLButtonElement;
  /** The button that has been pressed while the vehicle is still on its way. */
  private pressed: WayOut | null = null;
  private readonly listTitle = el('legend');
  private readonly time: TimePicker;
  private readonly weather: WeatherPicker;
  private readonly traffic: TrafficPicker;
  private readonly controls: ControlsList;
  private readonly sound: SoundPicker;
  private readonly modePicker: ModePicker;
  private readonly jobs: TaskList;
  private readonly lessons: TaskList;
  private readonly trails: TaskList;
  private readonly advice = new LiveLine();
  private readonly brief = new Brief();
  private readonly journey: HTMLElement;
  mode: ModeId = 'free';
  /** The vehicle that Off-Road has put a 4x4 in the place of. The player has not asked for that, so it comes back when he only looks, or passes by on the way to another mode. */
  private ousted: VehicleId | null = null;
  /** In the pause menu: what the player goes on in with his run, his delivery or his lesson, while he looks at another vehicle. */
  private rides: VehicleId | null = null;

  constructor(private readonly section: MapSection, catalog: Catalog, quality: QualityName, vehicle: VehicleId, private readonly actions: StartActions, loudness: Loudness, private readonly modes: Modes,
    private readonly wheelNews: WheelNews) {
    this.landmarks = section.features.landmarks;
    this.vehicles = new VehiclePicker(vehicle, (id) => {
      this.ousted = null;
      this.controls.write();
      actions.vehicle(id);
    });
    this.time = new TimePicker(actions, onTheDay(section.manifest.place));
    this.weather = new WeatherPicker((name) => actions.weather(name));
    this.traffic = new TrafficPicker((level) => actions.traffic(level), (text) => actions.say(text));
    this.sound = new SoundPicker(actions, loudness);
    this.controls = new ControlsList(() => firstControls(this.vehicles.chosen, this.mode === 'offroad'));
    const button = (way: WayOut, go: () => void) =>
      el('button', { class: 'button primary', type: 'button', onclick: go }, el('span', {}, WAYS_OUT[way]), el('i', { class: 'road' }));
    this.buttons = { resume: button('resume', () => actions.resume()), drive: button('drive', () => actions.drive()) };
    this.change = el('button', { class: 'button outline small', type: 'button', onclick: () => actions.controls() }, 'Change controls');
    const later = catalog.sections.filter((s) => s.status === 'planned').map((s) => s.name);
    const ready = catalog.sections.filter((s) => s.status === 'ready');

    const { jobs, lessons, trails } = modes;
    this.modePicker = new ModePicker(['free', ...(trails.length ? ['offroad'] as const : []), ...(jobs.length ? ['delivery'] as const : []), ...(lessons.length ? ['school'] as const : [])], (mode) => {
      this.turnTo(mode);
      actions.mode(mode);
      const { ousted, vehicles: { chosen } } = this;
      if (mode !== 'offroad') {
        if (ousted) this.vehicles.pick(ousted);
      } else if (!is4x4(chosen)) {
        this.vehicles.pick('suv');
        this.ousted = chosen;
      }
    });
    this.jobs = new TaskList('job', jobs.map(({ id, title, route }) => ({ id, title, blurb: route })), () => {});
    this.jobs.root.classList.add('jobs');
    this.lessons = new TaskList('lesson', lessons, () => this.explain());
    this.lessons.root.classList.add('lessons');
    this.trails = new TaskList('trail', trails.map(({ id, blurb }) => {
      const { name, length, level } = modes.trail(id)!;
      return { id, title: name, blurb: `${DIFFICULTY[level!]}, ${(length / METRES_PER_MILE).toFixed(1)} miles. ${blurb}`, sign: difficultySign(level!) };
    }), () => this.explain());
    this.trails.root.classList.add('trails');
    this.trails.root.append(el('p', { class: 'advice', 'aria-live': 'polite' }, this.advice.node));

    const { id, name, subtitle, direction: along } = section.manifest;
    const seaward = along === 'south' || along === 'east' ? 1 : -1; // traffic keeps right, and there the ocean is on the right
    const journey = el('div', { class: 'sign journey', onkeydown: (e) => this.enterLeaves(e as KeyboardEvent) },
      el('header', {},
        el('img', { class: 'shield', src: shieldUrl, alt: 'California Highway 1' }),
        el('h1', {}, 'Pacific Coast Highway'),
        el('p', {}, `${name}: ${subtitle}`),
        ready.length > 1 ? el('nav', { class: 'stretches', 'aria-label': 'Stretch of coast' },
          ...ready.map((s) => (s.id === id ? el('b', {}, s.name) : el('a', { href: `?map=${encodeURIComponent(s.id)}` }, s.name)))) : null,
      ),
      this.modePicker.root,
      this.vehicles.root,
      this.buttons.resume,
      this.trails.root, this.jobs.root, this.lessons.root,
      el('fieldset', { class: 'places' }, this.listTitle,
        el('span', { class: 'places-miles', 'aria-hidden': 'true' }, 'Miles of road left'),
        ...this.landmarks.map((l, i) => this.stop(l, i === 0)),
        ...this.sideRoads('Or on a side road', section.byways.filter(({ joins, level }) => joins && !level)),
        ...this.sideRoads('Or on a trail', section.byways.filter(({ level }) => level)),
      ),
      el('fieldset', { class: 'headings' },
        el('legend', { class: 'visually-hidden' }, 'Direction'),
        ...([1, -1] as const).map((d) => el('label', {},
          el('input', { type: 'radio', name: 'heading', value: course(along, d), checked: d > 0, onchange: () => this.showMiles() }),
          el('b', {}, bound(course(along, d))), el('span', {}, d === seaward ? 'Ocean beside you' : 'Ocean across the road'),
        )),
      ),
      el('div', { class: 'go' },
        this.buttons.drive,
        el('button', { class: 'button outline', type: 'button', onclick: () => actions.map() }, 'Map', shortcut('map')),
      ),
    );
    const conditions = el('section', { class: 'plate conditions', 'aria-label': 'Time, weather and traffic', onkeydown: (e) => this.enterLeaves(e as KeyboardEvent) },
      this.time.root, this.weather.root, this.traffic.root);
    const setup = el('aside', { class: 'plate setup', 'aria-label': 'Controls, sound and picture quality' },
      wheelNews.root,
      el('h2', {}, 'Controls'), this.controls.node,
      el('div', { class: 'more' },
        this.change,
        el('button', { class: 'button outline small', type: 'button', onclick: () => actions.help() }, 'Help', shortcut('help')),
      ),
      desktopButtons(),
      this.sound.root,
      el('fieldset', { class: 'quality' }, el('legend', {}, 'Picture', el('span', {}, ' quality')),
        ...Object.values(GRAPHICS).map(({ name: setting, label }) => {
          const [title, suits] = label.split(/ \(|\)/);
          return el('label', {},
            el('input', { type: 'radio', name: 'quality', value: setting, checked: setting === quality, title: suits!, onchange: () => actions.quality(setting) }),
            el('b', {}, title!), el('span', {}, suits!)); // that has no room in a low window, so it is in the title, too
        }),
      ),
    );
    this.root = el('section', { class: 'start', 'aria-label': 'Start', hidden: true }, journey, el('div', { class: 'beside' }, conditions, this.brief.root, setup),
      el('footer', {}, creditLine(),
        later.length ? el('p', {}, `Coming later: ${new Intl.ListFormat('en').format(later)}`) : null,
      ),
    );
    this.journey = journey;
    this.showMiles();
    this.turnTo('free');
  }

  /** What there is to do in this mode. */
  turnTo(mode: ModeId, task?: string): void {
    const { root, journey, jobs, lessons, trails, modes } = this;
    this.mode = mode;
    this.modePicker.show(mode);
    root.dataset.mode = journey.dataset.mode = mode;
    const list = this.tasks;
    if (task) list?.choose(task);
    const again = root.classList.contains('paused') ? 'Or start another one' : null;
    jobs.show(again ?? 'Haul a load on time, and in one piece', (id) => scoreMark(modes.best('delivery', id)));
    lessons.show(again ?? 'On an empty road, in clear weather', (id) => scoreMark(modes.best('school', id)));
    trails.show(again ?? 'Against the clock, from sign to sign', (id) => {
      const best = modes.bestTime(id, this.vehicles.chosen);
      return best === null ? [el('small', {}, 'New')] : [el('b', {}, clock(best)), el('small', {}, 'Best')];
    });
    this.explain();
    this.controls.write();
    this.wait(this.pressed);
  }

  private get tasks(): TaskList | null {
    return this.mode === 'delivery' ? this.jobs : this.mode === 'school' ? this.lessons : this.mode === 'offroad' ? this.trails : null;
  }

  /** The vehicle that is chosen. */
  get vehicle(): VehicleId {
    return this.vehicles.chosen;
  }

  /** The delivery, the lesson or the trail that is chosen. */
  get task(): string {
    return this.tasks?.chosen ?? '';
  }

  private explain(): void {
    const lesson = this.modes.lessons.find(({ id }) => id === this.lessons.chosen);
    this.brief.root.hidden = this.mode !== 'school' || !lesson;
    if (lesson) this.brief.show(lesson);
    this.advice.text(this.modes.trails.find(({ id }) => id === this.trails.chosen)?.advice ?? '');
  }

  private stop(l: Landmark, checked: boolean): HTMLElement {
    const miles = el('span', { class: 'place-miles' });
    this.miles.push(miles);
    return el('label', { class: 'place' },
      el('input', { type: 'radio', name: 'start-at', value: l.id, checked }),
      el('b', {}, l.name), el('span', { class: 'place-blurb' }, l.blurb),
      miles, el('span', { class: 'visually-hidden' }, 'miles of road left'),
    );
  }

  /** One line with smaller roads, on which one can begin as well. */
  private sideRoads(what: string, byways: readonly Byway[]): HTMLElement[] {
    if (!byways.length) return [];
    return [el('div', { class: 'side-roads', role: 'group', 'aria-label': what }, ...byways.map(({ id, short, level }) => el('label', {},
      el('input', { type: 'radio', name: 'start-at', value: id, title: level ? `${DIFFICULTY[level]} trail` : null }), el('b', {}, ...(level ? [difficultySign(level)] : []), short))))];
  }

  open(paused: boolean): void {
    const { resume, drive } = this.buttons;
    this.root.hidden = false;
    this.root.scrollTop = 0;
    this.root.classList.toggle('paused', paused);
    resume.hidden = !paused;
    this.listTitle.textContent = paused ? 'Or start again at' : 'Start at';
    drive.className = paused ? 'button outline' : 'button primary';
    this.turnTo(this.mode); // the best scores may have changed
  }

  /** Call it regularly while the menu is open: it shows the time, the weather and the traffic that there are, and whether the sound is on. */
  show(outside: Outside, { trafficLevel }: Around): void {
    this.time.show(outside);
    this.weather.show(outside.weather, outside.coming);
    this.traffic.show(trafficLevel);
    this.sound.show();
    this.wheelNews.show();
  }

  /** The button for the controls screen gets the focus. */
  focusControls(): void {
    this.change.focus();
  }

  /** Somebody drives off, and whatever he sits in is his vehicle from now on. */
  close(): void {
    this.root.hidden = true;
    this.ousted = null;
  }

  /** The 4x4 is only there because Off-Road needs one. */
  get borrowed(): boolean {
    return this.ousted !== null;
  }

  /** The player looks at another vehicle in the middle of a run, a delivery or a lesson in `rides`. That one stays on the road, and the button to go on says so, until he sets off with another drive. */
  look(vehicle: VehicleId, rides: VehicleId): void {
    this.rides = vehicle === rides ? null : rides;
    this.vehicles.show(vehicle);
    this.turnTo(this.mode); // the best times are those of this vehicle
  }

  /** The vehicle that is chosen is not the one on the road, because the player has only looked at it so far. */
  get looks(): boolean {
    return this.rides !== null;
  }

  /** He goes on in the one that he has. */
  keep(): void {
    if (!this.rides) return;
    this.vehicles.show(this.rides);
    this.rides = this.ousted = null;
    const { chosen } = this.modes;
    if (!chosen) return;
    this.turnTo(chosen.mode); // what he goes on with is what the menu shows when it opens again
    this.actions.mode(chosen.mode);
  }

  /** The chosen vehicle is on its way: its card shows that until it is there. */
  expect(vehicle: VehicleId): void {
    this.rides = null;
    this.vehicles.expect(vehicle);
    this.wait(this.pressed);
  }

  /** `vehicle` is what stands on the road now: the old one if the new one could not be loaded. */
  arrived(vehicle: VehicleId): void {
    this.vehicles.arrived(vehicle);
    this.turnTo(this.mode); // the best times are those of this vehicle
    this.wait(null);
  }

  /** Says on the button that was pressed what the drive has to wait for. With null, both say what they lead to. */
  wait(pressed: WayOut | null): void {
    this.pressed = pressed;
    for (const [way, button] of Object.entries(this.buttons) as [WayOut, HTMLButtonElement][]) {
      button.classList.toggle('coming', way === pressed);
      const goes = way === 'drive' ? STARTS[this.mode] : this.rides ? `${WAYS_OUT[way]} in the ${vehicleWord(this.rides)}` : WAYS_OUT[way];
      button.firstElementChild!.textContent = way === pressed ? `Waiting for the ${vehicleWord(this.vehicles.chosen)}` : goes;
    }
  }

  /** The id of the landmark, or of the smaller road, where the drive shall begin. */
  get place(): string {
    return this.chosen('start-at');
  }

  /** The chosen direction of travel: +1 along the route, -1 back. */
  get direction(): 1 | -1 {
    return this.chosen('heading') === this.section.manifest.direction ? 1 : -1;
  }

  private chosen(group: string): string {
    return this.root.querySelector<HTMLInputElement>(`input[name="${group}"]:checked`)!.value;
  }

  /** Length of road between each start and the end of the map in the chosen direction. */
  private showMiles(): void {
    const { direction } = this;
    const end = direction > 0 ? this.section.road.length : 0;
    this.landmarks.forEach((l, i) => {
      this.miles[i]!.textContent = (Math.abs(end - approach(l, direction)) / METRES_PER_MILE).toFixed(1);
    });
  }

  /** Enter on a choice drives off. In the pause menu that goes on with the drive, unless a place to start again has been chosen. */
  private enterLeaves(e: KeyboardEvent): void {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return;
    if (this.buttons.resume.hidden || ['start-at', 'heading', 'job', 'lesson', 'trail'].includes(e.target.name)) this.actions.drive();
    else this.actions.resume();
  }
}

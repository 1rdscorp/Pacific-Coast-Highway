/** What you see while driving: the vehicle's instruments; where you are; what comes next. Each sits on its own small sign. */
import { METRES_PER_MILE } from '../core/math';
import type { Difficulty } from '../map/types';
import { clock } from '../modes/Delivery';
import type { Dash } from '../vehicles/Vehicle';
import type { HudState } from './Ui';
import { el, Live } from './dom';
import { HintLine } from './HintLine';
import { Instruments } from './Instruments';
import { landing, shortcut } from './prompts';
import { difficultySign } from './difficulty';
import { kindOf, type VehicleKind } from '../vehicles/Vehicle';
import { bound, distance, feet, postmile } from './words';

const flyingHint = (): string => `Flying. Move as if driving, and drag to look. Press {${landing()}} to drive again.`;
/** So many lamps can be lit at once. */
const LAMPS = { car: 5, '4x4': 5, truck: 7 };

export interface DisplayActions { map(): void; help(): void; menu(): void }

export class DrivingDisplay {
  readonly hint = new HintLine();
  private readonly instruments = new Instruments();
  private readonly nextName = new Live(el('span'));
  private readonly nextMiles = new Live(el('b'));
  /** In a delivery or a lesson: the time that is left, and the points. */
  private readonly left = new Live(el('span'));
  private readonly points = new Live(el('span'));
  private readonly score = new Live(el('span', {}, this.points.node, el('small', {}, 'points')));
  /** And on a trail the time so far, and the best one. */
  private readonly best = new Live(el('small', { class: 'best' }));
  private readonly live = new Live(el('span', { class: 'live' }, this.left.node, this.score.node, this.best.node));
  /** How difficult the trail is. */
  private readonly marks = Object.fromEntries((['easy', 'medium', 'difficult'] as const).map((d) => [d, difficultySign(d)])) as Record<Difficulty, HTMLElement>;
  private readonly checkpoint = new Live(el('span'));
  private readonly nextSign = new Live(el('p', { class: 'sign next' }, el('span', {}, ...Object.values(this.marks), this.nextName.node), this.checkpoint.node, this.nextMiles.node, this.live.node));
  private readonly limitMph = new Live(el('b'));
  private readonly autodrive = new Live(el('p', { class: 'auto' }, 'Auto-drive'));
  private readonly postmile = new Live(el('b'));
  private readonly place = new Live(el('b'));
  private readonly course = new Live(el('span'));
  // The signs, for whoever looks for a place for them. `car` and `where` stand in two corners, and together in `signs` when the instruments are away.
  readonly root: HTMLElement;
  readonly next = this.nextSign.node;
  readonly tools: HTMLElement;
  readonly auto = this.autodrive.node;
  readonly limit = el('p', { class: 'plate limit' }, el('span', {}, 'SPEED LIMIT'), this.limitMph.node);
  readonly paddle = el('p', { class: 'plate paddle' }, el('span', {}, 'PM'), this.postmile.node);
  readonly spot = el('p', { class: 'spot' }, this.place.node, this.course.node);
  readonly car = el('div', { class: 'car' }, this.auto, this.instruments.truck.plate, this.instruments.offroad.plate, this.instruments.plate, this.limit, this.instruments.lamps);
  readonly where = el('div', { class: 'where' }, this.paddle, this.spot);
  readonly signs = el('div', { class: 'signs' }, this.car, this.where);
  private view: HudState['view'] | null = null;
  /** The instruments are on the screen. Otherwise the player reads them off the dashboard. */
  private shown = true;
  vehicle: VehicleKind | null = null;

  constructor(actions: DisplayActions) {
    const tool = (name: string, action: () => void, key: HTMLElement) => el('button', { type: 'button', onclick: action }, name, key);
    this.tools = el('nav', { class: 'tools', 'aria-label': 'Game' },
      tool('Map', actions.map, shortcut('map')),
      tool('Help', actions.help, shortcut('help')),
      tool('Menu', actions.menu, shortcut('pause')),
    );
    this.root = el('div', { class: 'display', hidden: true }, this.next, this.tools, this.hint.node, this.signs);
  }

  /** The signs in one of the two corners, with a place for every lamp that can be lit. */
  signsIn(corner: HTMLElement): HTMLElement[] {
    if (corner === this.where) return [this.paddle, this.spot];
    const { truck, offroad, plate, lamps } = this.instruments;
    return [this.auto, truck.plate, offroad.plate, plate, this.limit, ...([...lamps.children] as HTMLElement[]).slice(0, LAMPS[this.vehicle ?? 'car'])];
  }

  /** Which signs there are, and everything that their sizes depend on, in short. All figures are equally wide. */
  get looks(): string {
    const { root, vehicle, next, auto, spot, hint } = this;
    const mirrors = !!root.querySelector('.mirror:not([hidden])');
    return [vehicle, this.limit.hidden, next.hidden, next.textContent, auto.hidden, spot.textContent, hint.words, mirrors].join('|').replace(/\d/g, '0');
  }

  /** What moves fast: called at every frame. */
  gauges(dt: number, speedMph: number, dash: Dash, asks = false): void {
    const vehicle = kindOf(dash);
    if (vehicle !== this.vehicle) this.root.dataset.vehicle = this.vehicle = vehicle; // a truck's gauges need more room
    if (this.shown) this.instruments.update(dt, speedMph, dash, asks);
  }

  /** `warning` takes the place of the game's own hint. */
  update(state: HudState, warning: string | null): void {
    const flying = state.view === 'fly';
    this.limit.hidden = state.limitMph === null;
    if (state.limitMph !== null) this.limitMph.text(String(state.limitMph));
    this.root.classList.toggle('speeding', state.tooFast);
    this.autodrive.hide(!state.autodrive);
    this.paddle.hidden = Number.isNaN(state.postmile);
    if (!this.paddle.hidden) this.postmile.text(postmile(state.postmile));
    this.place.text(flying ? 'Free camera' : state.place);
    this.course.text(flying ? `${feet(state.altitude)} above the sea` : bound(state.course));

    const { task } = state;
    this.nextSign.hide(!state.next && !task);
    this.live.hide(!task);
    const trail = task?.trail;
    this.nextSign.node.classList.toggle('trail', !!trail);
    for (const [d, mark] of Object.entries(this.marks)) mark.hidden = d !== trail?.difficulty;
    this.checkpoint.hide(!trail);
    this.score.hide(!!trail);
    this.best.hide(!trail?.best);
    if (task) {
      this.nextName.text(task.next);
      this.nextMiles.hide(task.metres === null); // an empty one would leave a gap
      this.left.hide(task.left === null);
      if (task.metres !== null) this.nextMiles.text(distance(task.metres / METRES_PER_MILE));
      this.left.text(task.left === null ? '' : task.left >= 0 ? clock(task.left) : `${clock(-task.left)} late`);
      this.left.node.classList.toggle('late', task.left !== null && task.left < 0);
      this.points.text(String(task.score));
      if (trail) {
        this.left.hide(false);
        this.left.text(clock(trail.seconds));
        this.checkpoint.text(!trail.runs ? 'Start' : trail.at < trail.of ? `Checkpoint ${trail.at + 1} of ${trail.of}` : 'Finish');
        if (trail.best) this.best.text(`Best ${clock(trail.best)}`);
      }
    } else if (state.next) {
      this.nextMiles.hide(false);
      this.nextName.text(state.next.name);
      this.nextMiles.text(distance(state.next.miles));
    }

    this.hint.show(warning ?? (flying ? flyingHint() : state.hint ?? '')); // from the air nobody drives, so the hints for that can wait

    if (state.view !== this.view) this.root.dataset.view = this.view = state.view;
    if (state.instruments !== this.shown) {
      this.shown = state.instruments;
      this.root.classList.toggle('bare', !this.shown);
    }
  }
}

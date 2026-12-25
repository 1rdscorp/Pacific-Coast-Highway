/** What you see while driving: the vehicle's instruments; where you are; what comes next. Each sits on its own small sign. */
import type { Dash } from '../vehicles/Vehicle';
import type { HudState } from './Ui';
import { el, Live } from './dom';
import { HintLine } from './HintLine';
import { Instruments } from './Instruments';
import { placesOf, shortcut } from './prompts';
import { bound, distance, feet, postmile } from './words';

/** The key for the next view comes back to the vehicle as well, and gamepads have a button for that. */
const flyingHint = (): string => `Flying. Move as if driving, and drag to look. Press ${placesOf('fly', false).length ? '{fly}' : '{camera}'} to drive again.`;

export interface DisplayActions { map(): void; help(): void; menu(): void }

export class DrivingDisplay {
  readonly root: HTMLElement;
  private readonly instruments = new Instruments();
  private readonly nextName = new Live(el('span'));
  private readonly nextMiles = new Live(el('b'));
  private readonly nextSign = new Live(el('p', { class: 'sign next' }, this.nextName.node, this.nextMiles.node));
  private readonly limit = new Live(el('b'));
  private readonly auto = new Live(el('p', { class: 'auto' }, 'Auto-drive'));
  private readonly postmile = new Live(el('b'));
  private readonly place = new Live(el('b'));
  private readonly course = new Live(el('span'));
  private readonly hint = new HintLine();
  private view: HudState['view'] | null = null;
  /** The instruments are on the screen. Otherwise the player reads them off the dashboard. */
  private shown = true;
  vehicle: 'car' | 'truck' | null = null;

  constructor(actions: DisplayActions) {
    const tool = (name: string, action: () => void, key: HTMLElement) => el('button', { type: 'button', onclick: action }, name, key);
    this.root = el('div', { class: 'display', hidden: true },
      this.nextSign.node,
      el('nav', { class: 'tools', 'aria-label': 'Game' },
        tool('Map', actions.map, shortcut('map')),
        tool('Help', actions.help, shortcut('help')),
        tool('Menu', actions.menu, shortcut('pause')),
      ),
      this.hint.node,
      el('div', { class: 'car' },
        this.auto.node,
        this.instruments.truck.plate,
        this.instruments.plate,
        el('p', { class: 'plate limit' }, el('span', {}, 'SPEED LIMIT'), this.limit.node),
        this.instruments.lamps,
      ),
      el('div', { class: 'where' },
        el('p', { class: 'plate paddle' }, el('span', {}, 'PM'), this.postmile.node),
        el('p', { class: 'spot' }, this.place.node, this.course.node),
      ),
    );
  }

  /** What moves fast: called at every frame. */
  gauges(dt: number, speedMph: number, dash: Dash): void {
    const vehicle = dash.truck ? 'truck' : 'car';
    if (vehicle !== this.vehicle) this.root.dataset.vehicle = this.vehicle = vehicle; // a truck's gauges need more room
    if (this.shown) this.instruments.update(dt, speedMph, dash);
  }

  /** `warning` takes the place of the game's own hint. */
  update(state: HudState, warning: string | null): void {
    const flying = state.view === 'fly';
    this.instruments.limitMph = state.limitMph;
    this.limit.text(String(state.limitMph));
    this.auto.hide(!state.autodrive);
    this.postmile.text(postmile(state.postmile));
    this.place.text(flying ? 'Free camera' : state.place);
    this.course.text(flying ? `${feet(state.altitude)} above the sea` : bound(state.course));

    this.nextSign.hide(!state.next);
    if (state.next) {
      this.nextName.text(state.next.name);
      this.nextMiles.text(distance(state.next.miles));
    }

    this.hint.show(warning ?? state.hint ?? (flying ? flyingHint() : ''));

    if (state.view !== this.view) this.root.dataset.view = this.view = state.view;
    if (state.instruments !== this.shown) {
      this.shown = state.instruments;
      this.root.classList.toggle('bare', !this.shown);
    }
  }
}

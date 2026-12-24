/** What you see while driving: speed, gear and limit; where you are; what comes next. Each sits on its own small sign. */
import type { HudState } from './Ui';
import { el, Live } from './dom';
import { shortcut } from './keyList';
import { bound, distance, feet, postmile } from './words';

/** The speed turns yellow when this far over the limit, mph. */
const SPEEDING_MARGIN = 3;
const FLYING_HINT = 'Flying. Drag to look, use the driving keys to move, press F to go back to the car.';

export interface DisplayActions { map(): void; help(): void; menu(): void }

export class DrivingDisplay {
  readonly root: HTMLElement;
  private readonly nextName = new Live(el('span'));
  private readonly nextMiles = new Live(el('b'));
  private readonly nextSign = new Live(el('p', { class: 'sign next' }, this.nextName.node, this.nextMiles.node));
  private readonly speed = new Live(el('b'));
  private readonly gear = new Live(el('span', { class: 'gear' }));
  private readonly limit = new Live(el('b'));
  private readonly auto = new Live(el('p', { class: 'auto' }, 'Auto-drive'));
  private readonly postmile = new Live(el('b'));
  private readonly place = new Live(el('b'));
  private readonly course = new Live(el('span'));
  private readonly hint = new Live(el('p', { class: 'hint', role: 'status' }));
  private readonly speedPlate = el('p', { class: 'speed' }, this.speed.node, el('span', { class: 'unit' }, 'mph'), this.gear.node);
  private view: HudState['view'] | null = null;
  private speeding = false;

  constructor(actions: DisplayActions) {
    const tool = (name: string, action: () => void, key: HTMLElement) => el('button', { type: 'button', onclick: action }, name, key);
    this.root = el('div', { class: 'display', hidden: true },
      this.nextSign.node,
      el('nav', { class: 'tools', 'aria-label': 'Game' },
        tool('Map', actions.map, shortcut('map')),
        tool('Controls', actions.help, shortcut('help')),
        tool('Menu', actions.menu, shortcut('pause')),
      ),
      this.hint.node,
      el('div', { class: 'car' },
        this.auto.node,
        this.speedPlate,
        el('p', { class: 'plate limit' }, el('span', {}, 'SPEED LIMIT'), this.limit.node),
      ),
      el('div', { class: 'where' },
        el('p', { class: 'plate paddle' }, el('span', {}, 'PM'), this.postmile.node),
        el('p', { class: 'spot' }, this.place.node, this.course.node),
      ),
    );
  }

  /** `warning` takes the place of the game's own hint. */
  update(state: HudState, warning: string | null): void {
    const flying = state.view === 'fly';
    this.speed.text(String(Math.round(state.speedMph)));
    this.gear.text(state.gear);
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

    const hint = warning ?? state.hint ?? (flying ? FLYING_HINT : '');
    this.hint.hide(!hint);
    this.hint.text(hint);

    if (state.view !== this.view) this.root.dataset.view = this.view = state.view;
    const speeding = state.speedMph > state.limitMph + SPEEDING_MARGIN;
    if (speeding !== this.speeding) this.speedPlate.classList.toggle('speeding', (this.speeding = speeding));
  }
}

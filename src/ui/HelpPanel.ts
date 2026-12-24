/** Every control, what the signs and lamps on the display mean, and where the map data comes from. */
import { el } from './dom';
import { ALL_CONTROLS, controlsList, shortcut } from './keyList';
import { LAMP_NAMES, LAMPS, lampPlate } from './lamps';

export class HelpPanel {
  readonly root: HTMLElement;
  private readonly closeButton: HTMLButtonElement;

  constructor(attribution: string[], close: () => void) {
    this.closeButton = el('button', { class: 'button outline', type: 'button', onclick: close }, 'Close', shortcut('help'));
    this.root = el('section', { class: 'cover', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'help-title', hidden: true },
      el('div', { class: 'plate help' },
        el('header', {}, el('h2', { id: 'help-title' }, 'Controls'), this.closeButton),
        ...ALL_CONTROLS.map((group) => el('section', {}, el('h3', {}, group.title), controlsList(group.rows))),
        el('footer', {},
          el('section', {},
            el('h3', {}, 'Engine speed'), el('p', {}, 'The bar above the speed: each block is 1,000 turns a minute. The red end is too fast for the engine.'),
            el('h3', {}, 'Postmiles (PM)'), el('p', {}, 'The numbers on the white paddles beside the road: miles from the south end of the county.')),
          el('section', {}, el('h3', {}, 'Warning lamps'),
            el('ul', { class: 'legend' }, ...LAMP_NAMES.map((name) => el('li', {}, lampPlate(name), LAMPS[name].says)))),
          el('section', {}, el('h3', {}, 'Sources'), el('ul', {}, ...attribution.map((line) => el('li', {}, line.replace('(c)', '©'))))),
        ),
      ),
    );
  }

  open(): void {
    this.root.hidden = false;
    this.closeButton.focus();
  }

  close(): void {
    this.root.hidden = true;
  }
}

/** The help panel. What its pages say is in helpPages.ts. */
import { el } from './dom';
import { helpPages } from './helpPages';
import { wayBack } from './prompts';
import { TabbedPanel } from './TabbedPanel';

export class HelpPanel extends TabbedPanel {
  constructor(attribution: string[], actions: { close(): void; controls(): void }) {
    super('help', 'Help', helpPages(attribution, () => actions.controls()),
      el('button', { class: 'button outline', type: 'button', onclick: () => actions.close() }, 'Close', wayBack('help')));
  }

  /** With `back` the player comes from the controls screen, which a button on the first page has opened. */
  override open(name?: string, back = false): void {
    super.open(name);
    if (back) this.root.querySelector<HTMLElement>('.page:not([inert]) button')?.focus();
  }
}

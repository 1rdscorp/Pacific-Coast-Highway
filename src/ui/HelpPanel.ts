/** The help panel: a few pages with tabs, so that each of them can be taken in at a glance. What they say is in helpPages.ts. */
import { el } from './dom';
import { helpPages } from './helpPages';
import { shortcut } from './keyList';

export class HelpPanel {
  readonly root: HTMLElement;
  private readonly closeButton: HTMLButtonElement;
  private readonly sheet: HTMLElement;
  private readonly pages: { tab: HTMLButtonElement; page: HTMLElement }[];
  /** The page that is open. It is still open when the panel is needed again. */
  private at = 0;

  constructor(attribution: string[], close: () => void) {
    this.closeButton = el('button', { class: 'button outline', type: 'button', onclick: close }, 'Close', shortcut('help'));
    this.pages = helpPages(attribution).map(({ name, content }, i) => ({
      tab: el('button', { type: 'button', role: 'tab', id: `help-tab-${i}`, 'aria-controls': `help-page-${i}`, onclick: () => this.turnTo(i) }, name),
      page: el('div', { class: 'page', 'data-page': name, role: 'tabpanel', id: `help-page-${i}`, 'aria-labelledby': `help-tab-${i}` }, ...content),
    }));
    this.sheet = el('div', { class: 'pages' },
      el('header', {}, el('div', { class: 'tabs', role: 'tablist' }, ...this.pages.map(({ tab }) => tab)), this.closeButton),
      ...this.pages.map(({ page }) => page),
    );
    this.root = el('section', { class: 'cover', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Help', hidden: true, onkeydown: (e) => this.leaf(e as KeyboardEvent) },
      el('div', { class: 'plate help' }, this.sheet));
    this.turnTo(0);
  }

  private turnTo(at: number): void {
    this.at = at;
    this.pages.forEach(({ tab, page }, i) => {
      tab.setAttribute('aria-selected', String(i === at));
      tab.tabIndex = i === at ? 0 : -1; // the arrow keys reach the others
      page.inert = i !== at;
    });
    this.sheet.scrollTop = 0;
  }

  /** The left and right arrow keys turn the pages, wherever the focus is. */
  private leaf(e: KeyboardEvent): void {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const next = step && this.pages[this.at + step];
    if (!next) return;
    this.turnTo(this.at + step);
    if (document.activeElement?.matches('.tabs *')) next.tab.focus();
  }

  /** `name` is the page that it opens at, if not where it was closed. */
  open(name?: string): void {
    const at = this.pages.findIndex(({ page }) => page.dataset.page === name);
    if (at >= 0) this.turnTo(at);
    this.root.hidden = false;
    this.closeButton.focus();
  }

  close(): void {
    this.root.hidden = true;
  }
}

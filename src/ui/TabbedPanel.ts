/** A white plate with a few pages and tabs to turn them, over whatever was there. Help and the controls screen are made of it. */
import { el } from './dom';

export interface Page {
  name: string;
  /** What a narrow window has no room for in the name of the tab. */
  rest?: string;
  content: (Node | string)[];
}

export class TabbedPanel {
  readonly root: HTMLElement;
  /** Everything on the plate. It scrolls if it has to, and the tabs stay at its top. */
  private readonly sheet: HTMLElement;
  private readonly pages: { name: string; tab: HTMLButtonElement; page: HTMLElement }[];
  /** The page that is open. It is still open when the panel is needed again. */
  private at = 0;
  /** Called when another page has been opened. */
  turned: (() => void) | null = null;

  /** `id` sets its parts apart from those of other panels. `below` stays in sight under the tabs. */
  constructor(id: string, label: string, pages: Page[], private readonly closeButton: HTMLButtonElement, ...below: HTMLElement[]) {
    this.pages = pages.map(({ name, rest, content }, i) => ({
      name,
      tab: el('button', { type: 'button', role: 'tab', id: `${id}-tab-${i}`, 'aria-controls': `${id}-page-${i}`, onclick: () => this.turnTo(i) },
        name, rest ? el('span', { class: 'rest' }, rest) : null),
      page: el('div', { class: 'page', 'data-page': name, role: 'tabpanel', id: `${id}-page-${i}`, 'aria-labelledby': `${id}-tab-${i}` }, ...content),
    }));
    const header = el('header', {},
      el('div', { class: 'top' }, el('div', { class: 'tabs', role: 'tablist' }, ...this.pages.map(({ tab }) => tab)), closeButton),
      ...below);
    this.sheet = el('div', { class: 'pages' }, header, ...this.pages.map(({ page }) => page));
    // what gets the focus must not hide under the tabs, which stay in their place while the page scrolls
    new ResizeObserver(() => { this.sheet.style.scrollPaddingTop = `${header.offsetHeight}px`; }).observe(header);
    this.root = el('section', { class: 'cover', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, hidden: true, onkeydown: (e) => this.arrow(e as KeyboardEvent) },
      el('div', { class: `plate panel ${id}` }, this.sheet));
    this.turnTo(0);
  }

  /** The name of the page that is open. */
  get page(): string {
    return this.pages[this.at]!.name;
  }

  private turnTo(at: number): void {
    this.at = at;
    this.pages.forEach(({ tab, page }, i) => {
      tab.setAttribute('aria-selected', String(i === at));
      tab.tabIndex = i === at ? 0 : -1; // the arrow keys reach the others
      page.inert = i !== at;
    });
    this.sheet.scrollTop = 0;
    this.turned?.();
  }

  /** One page on or back, if there is one. */
  turn(step: 1 | -1): void {
    const next = this.pages[this.at + step];
    if (!next) return;
    const { page, tab } = this.pages[this.at]!;
    const follow = page.contains(document.activeElement) || document.activeElement === tab; // what is on the old page cannot keep the focus
    this.turnTo(this.at + step);
    if (follow) next.tab.focus();
  }

  /** To the page of this name. */
  goTo(name: string): void {
    const at = this.pages.findIndex((page) => page.name === name);
    this.turnTo(at);
    this.pages[at]!.tab.focus();
  }

  /** The left and right arrow keys turn the pages, unless a slider or something else on the page needs them. */
  private arrow(e: KeyboardEvent): void {
    if (e.defaultPrevented || (e.target as HTMLElement).matches('input')) return;
    if (e.key === 'ArrowLeft') this.turn(-1);
    else if (e.key === 'ArrowRight') this.turn(1);
  }

  /** `name` is the page that it opens at, if not where it was closed. */
  open(name?: string): void {
    const at = this.pages.findIndex((page) => page.name === name);
    if (at >= 0) this.turnTo(at);
    this.root.hidden = false;
    this.closeButton.focus({ preventScroll: true });
  }

  close(): void {
    this.root.hidden = true;
  }
}

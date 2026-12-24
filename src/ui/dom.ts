/** Small helpers for building the page. Text is always added as text, never as HTML. */

type Value = string | number | boolean | null | undefined | ((event: Event) => void);

/** el('button', { class: 'outline', onclick: close }, 'Close') makes <button class="outline">Close</button>. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, attributes: Record<string, Value> = {}, ...children: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, '');
    else if (value !== false && value !== null && value !== undefined) node.setAttribute(name, String(value));
  }
  node.append(...children.filter((c) => c !== null));
  return node;
}

/** Makes a drawing from its SVG source. Only for drawings that are part of the game, never for text from anywhere else. */
export function drawing(svg: string): Element {
  const box = document.createElement('template');
  box.innerHTML = svg;
  return box.content.firstElementChild!;
}

/** Part of the page that is updated many times a second. The page is only touched when something is different. */
export class Live {
  private shown = '';
  private hidden = false;

  constructor(readonly node: HTMLElement) {}

  text(text: string): void {
    if (text !== this.shown) this.node.textContent = this.shown = text;
  }

  hide(hidden: boolean): void {
    if (hidden !== this.hidden) this.node.hidden = this.hidden = hidden;
  }
}

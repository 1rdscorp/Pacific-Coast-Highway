/**
 * A gamepad on which everything lights up and moves as on the one in the player's hands. It is nobody's product: only the places of its parts are
 * those that all such gamepads share. The unit is about half a millimetre.
 */
import type { PadReadings } from '../../input/parts';
import { drawing, el } from '../dom';
import { inWords, padPart, type Prints } from '../partNames';

/** A stick moves so far on the drawing, and lights up from this share of its way on. */
const TRAVEL = 8;
const MOVED = 0.2;

/** The right half of the body, seen from its middle. The left one is its mirror image. */
const HALF = 'M0 54H30C40 54 44 50 58 50C90 50 105 61 113 83C127 121 140 160 140 187C140 209 126 217 111 210C93 201 84 173 65 162C54 156 40 155 28 155H0';
const FACES: [part: string, x: number, y: number][] = [['b0', 76, 121], ['b1', 96, 101], ['b2', 56, 101], ['b3', 76, 81]];
const ARMS: [part: string, turn: number][] = [['b12', 0], ['b15', 90], ['b13', 180], ['b14', 270]];

const at = (x: number, y: number, inside: string, more = ''): string => `<g transform="translate(${x} ${y})" ${more}>${inside}</g>`;
/** What is printed on a part, or drawn on it. */
function print(part: string, prints: Prints, size: number): string {
  const { print: text, icon } = padPart(part, prints);
  return icon ? `<g transform="scale(${size / 12}) translate(-12 -12)">${icon}</g>` : `<text y="${size * 0.36}" font-size="${size}">${text}</text>`;
}
const stick = (part: string): string => `<circle class="well" r="22"/><g class="cap" data-part="${part}"><circle class="part" r="15"/><circle class="dish" r="9"/></g>`;
const cross = `<path class="well" d="M-7-21H7V-7H21V7H7V21H-7V7H-21V-7H-7z"/>${
  ARMS.map(([part, turn]) => `<path class="arm" data-part="${part}" transform="rotate(${turn})" d="M-7-21H7V-7L0 0L-7-7z"/>`).join('')}`;

function picture(prints: Prints): string {
  const sony = inWords(prints);
  // on Sony's gamepads the left stick and the direction pad have changed places
  const [upper, lower] = sony ? [cross, stick('b10')] : [stick('b10'), cross];
  const outline = 'M-23 28V15C-23 5-14 2 0 2S23 5 23 15V28z';
  const trigger = (part: string, side: 1 | -1) => at(side * 76, 0,
    `<path class="part" d="${outline}"/><clipPath id="trigger-${part}"><path d="${outline}"/></clipPath>`
    + `<g clip-path="url(#trigger-${part})"><rect class="fill" x="-23" y="2" width="46" height="26"/></g><path class="edge" d="${outline}"/>`
    + at(0, 17, print(part, prints, 13)), `class="trigger" data-part="${part}"`);
  const bumper = (part: string, side: 1 | -1) => at(side * 76, 40,
    `<path class="part" d="M${side * -34}-9H${side * 22}C${side * 34}-9 ${side * 42} 0 ${side * 44} 14H${side * -34}z"/>${at(0, 1.4, print(part, prints, 11))}`,
    `data-part="${part}"`);
  // there is no room for words on the round buttons and on the small ones
  const small = (part: string, side: 1 | -1) => at(side * (sony ? 34 : 20), sony ? 74 : 90,
    `<circle class="part" r="7.5"/>${sony ? '' : print(part, prints, 8.5)}`, `data-part="${part}"`);
  const touchPad = '<rect class="part" data-part="b17" x="-24" y="64" width="48" height="30" rx="5"/>';
  return `<svg class="pad" viewBox="-146 0 292 218" aria-hidden="true">${trigger('b6', -1)}${trigger('b7', 1)}${bumper('b4', -1)}${bumper('b5', 1)}`
    + `<path class="body" d="${HALF}"/><path class="body" d="${HALF}" transform="scale(-1 1)"/>`
    + (sony ? touchPad : at(0, 71, '<circle class="part" r="9"/>', 'data-part="b16"')) + small('b8', -1) + small('b9', 1)
    + at(-76, 101, upper) + at(-37, 136, lower) + at(37, 136, stick('b11'))
    + FACES.map(([part, x, y]) => at(x, y, `<circle class="part" r="10.5"/>${sony ? '' : print(part, prints, 12)}`, `data-part="${part}"`)).join('') + '</svg>';
}

export class PadDrawing {
  readonly node = el('div', { class: 'device-picture' });
  private prints: Prints | null = null;
  private parts: { node: HTMLElement; part: string }[] = [];

  /** Draws it with the letters of this gamepad, and its parts where that has them. */
  look(prints: Prints): void {
    if (prints === this.prints) return;
    this.prints = prints;
    this.node.replaceChildren(drawing(picture(prints)));
    this.parts = [...this.node.querySelectorAll<HTMLElement>('[data-part]')].map((node) => ({ node, part: node.dataset.part! }));
  }

  /** `marked` are the parts that the player is just reading about. */
  update(pad: PadReadings | null, marked: ReadonlySet<string>): void {
    for (const { node, part } of this.parts) {
      const way = pad?.buttons[Number(part.slice(1))]?.value ?? 0;
      const axes = part === 'b10' ? [0, 1] : part === 'b11' ? [2, 3] : [];
      const [x = 0, y = 0] = axes.map((k) => pad?.axes[k] ?? 0);
      node.classList.toggle('lit', way > 0.5 || Math.hypot(x, y) > MOVED);
      node.classList.toggle('marked', marked.has(part) || axes.some((k) => marked.has(`a${k}-`) || marked.has(`a${k}+`)));
      if (axes.length) node.style.transform = `translate(${(x * TRAVEL).toFixed(1)}px, ${(y * TRAVEL).toFixed(1)}px)`;
      else if (node.classList.contains('trigger')) node.style.setProperty('--way', way.toFixed(2));
    }
  }
}

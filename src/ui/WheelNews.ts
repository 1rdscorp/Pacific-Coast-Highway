/**
 * A line in the menu of the Windows version about the player's steering wheel: whether the game has it, whether it pushes back, and a button for whatever is missing. Whoever has such a wheel would
 * otherwise sit there with a slack one, and not know why. In a browser, which has no way to its motor, there is none.
 */
import type { Input } from '../input/Input';
import type { Device } from '../input/Devices';
import { TROUBLES } from './controls/WheelPage';
import { el, Live } from './dom';

export interface News { text: string; button?: string; act?: () => void }

/** What there is to say, and what would help. `setUp` opens the screen for the controls. */
export function wheelNews(input: Input, setUp: () => void): News | null {
  const { force, wheel, devices, controls } = input;
  if (force.motor === 'no wire') return null;
  const strong = force.seen.find((s) => s.pushes);
  if (!wheel) {
    if (!strong) return { text: 'No steering wheel with feedback found.' };
    const same = (d: Device) => d.id === `${strong.maker}-${strong.model}`;
    const as = devices.list.find(same);
    if (!as) return { text: `${strong.name} found. Press any button on it.` };
    if (as.kind === 'pad') return { text: `${strong.name} counts as a gamepad.`, button: 'It is a wheel', act: () => devices.declare(as, 'wheel') };
    return { text: `${strong.name} is not set up yet.`, button: 'Set it up', act: setUp };
  }
  const { name } = wheel;
  if (force.motor === 'looking') return { text: `${name}: looking for its motor.` };
  if (force.motor === 'trying') return { text: 'Hands off: your wheel is turning a little.' };
  if (force.trouble) return { text: TROUBLES[force.trouble], ...(force.motor === 'none' ? {} : { button: 'Try again', act: () => force.tryOut() }) };
  if (force.motor === 'none') return { text: `${name}: Windows sees no motor in it. Is its base switched on?` };
  if (force.motor === 'new') return { text: `${name}: feedback is off. Let go of it first.`, button: 'Switch it on', act: () => force.tryOut() };
  const strength = Math.round(controls.dial('wheelForce') * 100);
  return strength ? { text: `${name}: feedback is on, ${strength}%.`, button: 'Feel it', act: () => force.shake() } : { text: `${name}: feedback is at 0%.`, button: 'Change that', act: setUp };
}

export class WheelNews {
  readonly root: HTMLElement;
  private readonly text = new Live(el('p', { role: 'status' }));
  private readonly word = new Live(el('span', {}, 'Switch it on'));
  private readonly button: HTMLButtonElement;
  private act: (() => void) | undefined;

  constructor(private readonly input: Input, private readonly setUp: () => void) {
    this.button = el('button', { class: 'button primary small', type: 'button', hidden: true, onclick: () => this.act?.() }, this.word.node);
    this.root = el('div', { class: 'wheel-news', hidden: true }, this.text.node, this.button);
  }

  /** Call it regularly while the menu is open. */
  show(): void {
    const news = wheelNews(this.input, this.setUp);
    this.root.hidden = !news;
    if (!news) return;
    this.text.text(news.text);
    this.act = news.act;
    this.button.hidden = !news.button;
    if (news.button) this.word.text(news.button);
  }
}

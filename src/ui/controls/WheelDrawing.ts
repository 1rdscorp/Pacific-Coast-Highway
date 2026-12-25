/** A steering wheel with two pedals that move as the player's own do. In the assistant they show what to do. */
import { drawing, el, Live } from '../dom';

const PEDAL = (name: string, x: number): string => `<g class="pedal ${name}" transform="translate(${x} 0)"><path class="arm" d="M0-26V6"/>`
  + '<rect class="plate-back" x="-15" y="0" width="30" height="58" rx="5"/><rect class="fill" x="-13.4" y="1.6" width="26.8" height="54.8" rx="3.4"/>'
  + '<path class="grip" d="M-8 14H8M-8 24H8M-8 34H8M-8 44H8"/>'
  + `<text y="76" font-size="14">${name === 'gas' ? 'Gas' : 'Brake'}</text></g>`;
/** The yellow mark on the rim shows where the top has gone. */
const PICTURE = `<svg class="wheel" viewBox="-86 -86 292 172" aria-hidden="true"><g class="turning">
  <circle class="rim-edge" r="73"/><circle class="rim" r="73"/><path class="spoke" d="M-64-6H64M0 10V64"/>
  <rect class="hub" x="-27" y="-19" width="54" height="38" rx="13"/><path class="mark" d="M0-80V-66"/></g>
  <path class="hint-left" d="M-34-44A56 56 0 0 0-54 14M-65 0l11 15 14-12"/><path class="hint-right" d="M34-44A56 56 0 0 1 54 14M65 0l-11 15-14-12"/>
  ${PEDAL('brake', 122)}${PEDAL('gas', 172)}</svg>`;

export class WheelDrawing {
  readonly node = el('div', { class: 'device-picture' }, drawing(PICTURE));
  private readonly wheel = this.node.querySelector<SVGElement>('.turning')!;
  private readonly pedals = { gas: this.node.querySelector<SVGElement>('.gas')!, brake: this.node.querySelector<SVGElement>('.brake')! };
  /** How far it is turned, in degrees and in words. */
  readonly angle = new Live(el('b', { class: 'angle' }));

  /** `turned` is in degrees, to the right. The pedals go from 0 to 1. */
  update(turned: number, gas: number, brake: number): void {
    this.wheel.style.transform = `rotate(${turned.toFixed(1)}deg)`;
    for (const [name, way] of [['gas', gas], ['brake', brake]] as const) this.pedals[name].style.setProperty('--way', way.toFixed(2));
    const whole = Math.round(turned);
    this.angle.text(whole ? `${Math.abs(whole)}° to the ${whole < 0 ? 'left' : 'right'}` : 'Straight ahead');
  }

  /** Shows what to do: an arrow for turning, or the pedal that is meant. */
  ask(what: 'left' | 'right' | 'gas' | 'brake' | null): void {
    if (what) this.node.dataset.ask = what;
    else delete this.node.dataset.ask;
  }
}

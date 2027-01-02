/**
 * What a 4x4 shows on top of a car: how steeply it stands and leans, with a small picture of it that does the same, and what the driver has switched: drive, lockers, hill descent, tires and winch.
 * The plate is as large as that of the truck (TruckGauges.ts), so all that gives way to the one gives way to the other.
 */
import type { Action } from '../config/controls';
import type { Drive, OffroadDash } from '../vehicles/Vehicle';
import { drawing, el, Live } from './dom';
import { second } from './prompts';
import { BEHIND, BESIDE, wheelsUp } from './silhouettes';
import { latch, steady } from './steady';

const DEGREES = 180 / Math.PI;
/** From its marks on the picture turns yellow, and red. It goes back a little later than it came. */
const LEVEL = { on: 1, off: 0.94 };
/** Smaller movements than this are not drawn, degrees. */
const STEP = 0.15;
const DRIVES: readonly Drive[] = ['2H', '4H', '4L'];

/** One of the two pictures, with its angle. */
class Tilt {
  readonly node: HTMLElement;
  private readonly figure = new Live(el('b'));
  private readonly picture = el('i');
  private degrees = 0;
  private drawn = NaN;
  private over = false;
  private close = false;
  private tips = false;

  constructor(name: string, says: string) {
    this.node = el('p', { class: `tilt ${name}` }, this.picture, el('span', { class: 'visually-hidden' }, says), this.figure.node);
  }

  wear(svg: string): void {
    this.picture.replaceChildren(drawing(svg));
  }

  /** `angle` as the picture turns, clockwise, and the marks, radians. `over`: with the wheels up. */
  show(angle: number, [close, tips]: readonly [close: number, tips: number], over = false): void {
    const now = angle * DEGREES;
    this.degrees = steady(Math.abs(now), this.degrees);
    this.figure.text(`${this.degrees}\u00b0`);
    this.node.classList.toggle('long', this.degrees > 99);
    this.close = latch(Math.abs(angle) / close, this.close, LEVEL);
    this.tips = latch(Math.abs(angle) / tips, this.tips, LEVEL);
    this.node.classList.toggle('close', this.close);
    this.node.classList.toggle('tips', this.tips);
    const moved = Math.abs(now - this.drawn);
    if (over === this.over && Math.min(moved, 360 - moved) < STEP) return; // on the roof, half a turn to the left is half a turn to the right
    this.drawn = now;
    this.over = over;
    this.picture.style.transform = `rotate(${now.toFixed(1)}deg)${over ? ' scaleY(-1)' : ''}`;
  }
}

export class OffroadGauges {
  readonly plate: HTMLElement;
  private readonly pitch = new Tilt('pitch', 'Nose up or down');
  private readonly roll = new Tilt('roll', 'Leaning to the side');
  private readonly drives = DRIVES.map((name) => ({ name, node: el('b', {}, name) }));
  private readonly lockers = { rear: el('b', {}, 'Rear'), front: el('b', {}, 'Front') };
  private readonly descent = new Live(el('b', { class: 'word' }));
  private readonly tires = new Live(el('b', { class: 'word' }));
  private readonly winch = new Live(el('b', { class: 'word' }));
  private shape: OffroadDash['shape'] | null = null;
  private over = false;
  private feet = 0;
  private psi = 0;

  constructor() {
    const row = (name: string, says: string, action: Action, ...reading: Node[]) => el('p', { class: name }, el('span', { class: 'name' }, says), el('span', { class: 'by' }, second(action)), el('span', { class: 'reading' }, ...reading));
    this.plate = el('div', { class: 'offroad' },
      el('div', { class: 'tilts' }, this.pitch.node, this.roll.node),
      el('div', { class: 'switches' },
        row('drive', 'Drive', 'driveMode', ...this.drives.map(({ node }) => node)),
        row('lockers', 'Lockers', 'lockers', this.lockers.rear, this.lockers.front),
        row('descent', 'Descent', 'hillDescent', this.descent.node),
        row('tires', 'Tires', 'tirePressure', this.tires.node),
        row('winch', 'Winch', 'winch', this.winch.node),
      ));
  }

  /** `asks`: the player holds the button under which these switches are on a gamepad, and wants to see which is which. */
  update(now: OffroadDash, asks = false): void {
    const { plate } = this;
    if (now.shape !== this.shape) {
      this.shape = now.shape;
      this.pitch.wear(BESIDE[now.shape]);
      this.roll.wear(BEHIND[now.shape]);
    }
    this.over = wheelsUp(now.roll, this.over);
    this.pitch.show(-now.pitch, now.marks.pitch, this.over); // its nose points to the right
    this.roll.show(now.roll, now.marks.roll);
    for (const { name, node } of this.drives) node.classList.toggle('on', name === now.drive);
    this.lockers.rear.classList.toggle('on', now.rearLocked);
    this.lockers.front.classList.toggle('on', !!now.frontLocked);
    this.lockers.front.hidden = now.frontLocked === null;
    plate.classList.toggle('locking', now.locking);
    plate.classList.toggle('shifting', now.shifting);
    plate.classList.toggle('holds', now.descent.holds);
    plate.classList.toggle('filling', now.tires.changing);
    plate.classList.toggle('pulls', now.winch.turns !== null);
    plate.classList.toggle('asks', asks);
    this.descent.text(now.descent.on ? `${Math.round(now.descent.mph)} mph` : 'Off');
    this.tires.text(`${(this.psi = steady(now.tires.psi, this.psi))} psi`);
    this.winch.text(now.winch.hooked ? `${(this.feet = steady(now.winch.feet, this.feet))} ft` : 'Off');
  }
}

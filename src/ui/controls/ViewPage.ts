/** The page about the view: its sliders, and beside them the view from the driver's seat, to try them out. */
import { fitting } from '../../cameras/CameraRig';
import type { DialName } from '../../config/controls';
import type { Input } from '../../input/Input';
import { el } from '../dom';
import { landing, LiveLine, lookingInMenu, withKeys } from '../prompts';
import { Bindings } from './Bindings';
import { dialsOn } from './dialTexts';
import { SeatPicture } from './SeatPicture';
import { dialSlider, type InUse } from './Slider';

const FAR_AWAY = 'You are flying too far away from the vehicle to look out from its seat. Resume, then press ';

export class ViewPage {
  /** There are only sliders to be set back, no keys. */
  readonly bindings: Bindings;
  readonly content: HTMLElement[];
  /** The sliders for the view from the seat of the car and of the truck. */
  private readonly seats: { car: HTMLElement; truck: HTMLElement };
  private readonly picture: SeatPicture;
  private readonly caption = new LiveLine();
  private readonly figure: HTMLElement;
  private readonly away = el('p', { class: 'away', hidden: true });
  private isOpen = false;
  /** The view from the seat can be seen, and one can look around in it. */
  seen = false;

  /** `view` is what the game draws on. `seat` makes it draw the view from the driver's seat, or what was there before, and tells whether that can be seen. */
  constructor(private readonly input: Input, view: HTMLCanvasElement, private readonly seat: (on: boolean) => boolean) {
    const { controls } = input;
    const dials = dialsOn('view');
    this.bindings = new Bindings(controls, 'key', () => [], dials);
    this.picture = new SeatPicture(view, input);
    this.figure = el('figure', {}, this.picture.node, el('figcaption', {}, this.caption.node));
    const slider = (name: DialName) => dialSlider(name, controls, (degrees) => this.inUse(degrees));
    this.seats = { car: slider('seatView'), truck: slider('truckSeatView') };
    const others = dials.filter((name) => name !== 'seatView' && name !== 'truckSeatView');
    this.content = [el('div', { class: 'device' }, this.seats.car, this.seats.truck, ...others.map((name) => dialSlider(name, controls))), this.figure, this.away];
  }

  /** What the cameras make of it: a narrow window has to show more from top to bottom, and a very wide one less. */
  private inUse(asked: number): InUse {
    const value = Math.round(fitting(asked, this.picture.shape));
    return value === asked ? { value } : { value, note: `In this window it cannot be ${value > asked ? 'less' : 'more'} than ${value}°.` };
  }

  open(on: boolean): void {
    if (on === this.isOpen) return;
    this.isOpen = on;
    this.seen = this.seat(on);
    this.figure.hidden = on && !this.seen;
    this.away.hidden = !this.figure.hidden;
    if (!this.away.hidden) this.away.replaceChildren(...withKeys(`${FAR_AWAY}{${landing()}} to get back to it.`));
  }

  /** Once per frame while the page is open, after the devices have been read. */
  update(): void {
    for (const [vehicle, slider] of Object.entries(this.seats)) slider.hidden = vehicle !== this.input.vehicle;
    this.caption.text(lookingInMenu());
    if (this.seen) this.picture.update();
  }

  /** Call right after the game has drawn a frame. */
  paint(): void {
    if (this.seen) this.picture.paint();
  }
}

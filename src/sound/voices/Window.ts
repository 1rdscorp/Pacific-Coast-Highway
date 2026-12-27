/** What comes in from outside through a window that is open a crack, besides what the walls of the cabin let through. */
import { CRACK } from '../../config/voices';
import { SMOOTH } from '../../config/sound';
import { coarse, glide, type Desk } from '../Desk';
import { gainOf } from '../hearing';

export class Window {
  /** Everything that is to be heard outside goes in here. */
  readonly outside: GainNode;
  private readonly crack: GainNode;

  constructor(private readonly desk: Desk) {
    const { context, buses } = desk;
    this.outside = new GainNode(context);
    this.crack = new GainNode(context, { gain: 0 });
    const [frequency, gain] = CRACK.shelf;
    this.outside.connect(buses.nature);
    this.outside.connect(coarse(new BiquadFilterNode(context, { type: 'highshelf', frequency, gain }))).connect(this.crack).connect(buses.road);
  }

  /** `enclosed` as in Heard. */
  set(enclosed: number): void {
    glide(this.crack.gain, enclosed * gainOf(CRACK.loss), this.desk.context.currentTime, SMOOTH.shell);
  }

  dispose(): void {
    for (const node of [this.outside, this.crack]) node.disconnect();
  }
}

/** How loud something outside is at the ear, dBA, that has `level` in the open. */
export const through = (level: number, enclosed: number): number => level + enclosed * CRACK.loss;

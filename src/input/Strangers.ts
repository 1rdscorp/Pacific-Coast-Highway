/**
 * Notices when somebody tries to drive with a gamepad, a wheel or pedals that have not been set up yet. Nothing happens then, and the player has to be told
 * why. What only lies there is left alone: it may rest anywhere, tremble, or say 0 until it is touched for the first time. And whoever drives with
 * something that works does not want to hear about it.
 */
import type { Device, Devices } from './Devices';
import { isButton, isWay, numberOf } from './parts';

/**
 * An axis has been moved when it is this far from where it has lain for more than so many seconds. One that never lies still has no hand on it. A light
 * stick also sways when somebody bumps into the desk.
 */
const MOVED = { wheel: 0.1, pad: 0.25 };
const LAIN = 1;
/** For so many seconds after it was touched last the player is told. That is long enough to read it. */
const TOLD = 8;
/** For so many seconds after anything that works has been used the player is not told. */
const BUSY = 4;

/** Where an axis lies, for how many seconds, and whether that is certain: until its first word it says 0. */
interface Axis { at: number; lain: number; known: boolean }

export class Strangers {
  /** The one that is being used in vain, or was a moment ago. */
  used: Device | null = null;
  private seconds = 0;
  /** Seconds since something that works was used. */
  private quiet = Infinity;
  /** What the axes do of every device that is not set up, by its place in the browser's list. */
  private readonly axes = new Map<number, Axis[]>();
  private pressed: { device: Device; part: string } | null = null;

  constructor(private readonly devices: Devices) {
    devices.events.on('lost', ({ index }) => {
      this.axes.delete(index);
      if (this.used?.index === index) this.used = null;
    });
    devices.events.on('down', ({ device, part }) => {
      // the press that has only just made the browser notice it does not count
      if ((isButton(part) || isWay(part)) && this.axes.has(device.index)) this.pressed = { device, part };
    });
  }

  /**
   * Once per frame, after the devices have been read. `road`: the player is on the road. `works`: something that works is being used. Returns whether a button
   * was pressed on the device that the player has been told about.
   */
  update(dt: number, road: boolean, works: boolean): boolean {
    const { pressed } = this;
    this.pressed = null;
    this.quiet = works ? 0 : this.quiet + dt;
    let used = pressed && !this.has(pressed.device, (part) => part === pressed.part) ? pressed.device : null;
    for (const device of this.devices.list) {
      if (device.ready) this.axes.delete(device.index);
      else if (this.isMoved(dt, device)) used = device;
    }
    const again = !!pressed && pressed.device.index === this.used?.index;
    this.seconds = used ? 0 : this.seconds + dt;
    if (!road || this.quiet < BUSY || this.seconds > TOLD) this.used = null;
    else if (used) this.used = used;
    return again && this.used !== null;
  }

  /** The player moves an axis of this device in vain. */
  private isMoved(dt: number, device: Device): boolean {
    let axes = this.axes.get(device.index);
    if (!axes) this.axes.set(device.index, (axes = []));
    let moved = false;
    for (const [k, value] of (this.devices.gamepad(device)?.axes ?? []).entries()) {
      const axis = (axes[k] ??= { at: value, lain: 0, known: false });
      if (!axis.known && value !== 0) Object.assign(axis, { at: value, known: true });
      if (Math.abs(value - axis.at) <= MOVED[device.kind]) axis.lain += dt;
      else {
        moved ||= axis.lain > LAIN && !this.has(device, (part) => !isButton(part) && numberOf(part) === k);
        Object.assign(axis, { at: value, lain: 0 });
      }
    }
    return moved;
  }

  /** Such a part does something. On wheels that the game knows only by name some buttons do, and mostly the steering. */
  private has({ board }: Device, such: (part: string) => boolean): boolean {
    return this.devices.parts(board).some(such);
  }
}
